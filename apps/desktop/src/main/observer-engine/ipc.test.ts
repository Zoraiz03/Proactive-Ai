import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserWindow, IpcMainInvokeEvent, IpcMain } from 'electron';
import { registerMemoryIpc } from './ipc.ts';
import { ENGINE_CHANNELS, type MemoryStatusEvent, type MemoryStatus } from '../../shared/observer-engine.ts';
import type { IpcResult } from '../../shared/workspace';
import { recentProjectId } from '../recent-projects.ts';
import { LocalSettingsStore } from '../settings-store.ts';
import { createMemoryBridge } from '../../preload/memory-bridge.ts';
import { observeMemory, type MemoryView } from '../../renderer/src/engine/memory-view.ts';
import { journalHash } from '../../shared/edit-journal.ts';
import type { ContextManifest } from '../../shared/observer-engine.ts';
import { validManifest } from '../../shared/feedback-memory.ts';

test('local manifest preview requires consent and returns metadata only through typed preload', async()=>fixture(async f=>{
  const seed={workspaceId:f.id,path:'main.ts',content:'export const count = 1;',cursorLine:1,cursorColumn:8,maximumCharacters:1000,diagnostics:[]};
  const bridge=createMemoryBridge({send:()=>{},invoke:f.invoke,preview:(channel,request)=>f.invoke(channel,request) as unknown as Promise<IpcResult<ContextManifest>>,subscribe:()=>()=>{}});
  assert.equal((await bridge.memoryContext(seed)).ok,false);
  await bridge.openMemory({workspaceId:f.id});
  const result=await bridge.memoryContext(seed); assert.ok(result.ok);
  if(result.ok) { assert.ok(validManifest(result.value)); assert.ok(result.value.totalChars<=1000); assert.equal(result.value.blocks[0].id,'A'); }
  assert.equal(JSON.stringify(result).includes(seed.content),false);
  for(const request of [{...seed,workspaceId:'other'},{...seed,path:'../outside'},{...seed,hidden:'unknown'},{...seed,maximumCharacters:24001},{...seed,diagnostics:[{line:1,message:'ok',hidden:'unknown'}]}]) assert.equal((await f.invoke(ENGINE_CHANNELS.memoryContext,request)).ok,false);
  const child={...f.event,senderFrame:{}} as IpcMainInvokeEvent;
  assert.equal((await f.invoke(ENGINE_CHANNELS.memoryContext,seed,child)).ok,false);
  await f.controller.clearWorkspace(); assert.equal((await bridge.memoryContext(seed)).ok,false);
}));

test('edit IPC orders bootstrap and batches, rejects stale sessions and unauthorized workspace messages', async () => fixture(async f => {
  await f.invoke(ENGINE_CHANNELS.memoryOpen, { workspaceId: f.id });
  const text = 'export const count = 1;';
  const begin = await f.invoke(ENGINE_CHANNELS.memoryBuffer, { workspaceId: f.id, sessionId: 'editor-1', path: 'main.ts', content: text });
  assert.ok(begin.ok);
  const batch = { path: 'main.ts', clientSeq: 1, expectedBaseHash: journalHash(text), deltas: [
    { path: 'main.ts', offset: text.length, removedLen: 0, inserted: '\n// typed', origin: 'typing', ts: Date.now() },
  ] };
  f.handlers.get(ENGINE_CHANNELS.memoryEdits)!(f.event, { workspaceId: 'other', sessionId: 'editor-1', batch });
  await f.controller.fileSaved('main.ts');
  let status = await f.invoke(ENGINE_CHANNELS.memoryStatus, { workspaceId: f.id });
  assert.ok(status.ok && status.value.journalRows === 0);
  f.handlers.get(ENGINE_CHANNELS.memoryEdits)!(f.event, { workspaceId: f.id, sessionId: 'editor-1', batch });
  // A save is an explicit queue barrier; disk drift rebaselines but retains the edit trail.
  await f.controller.fileSaved('main.ts');
  status = await f.invoke(ENGINE_CHANNELS.memoryStatus, { workspaceId: f.id });
  assert.ok(status.ok && status.value.journalRows === 1);
  f.handlers.get(ENGINE_CHANNELS.memoryEdits)!(f.event, { workspaceId: f.id, sessionId: 'editor-1', batch });
  await f.controller.fileSaved('main.ts');
  assert.ok(f.events.some(event => !event.result.ok && event.result.error.includes('resynchronization')));
  assert.equal((await f.invoke(ENGINE_CHANNELS.memoryBuffer, { workspaceId: f.id, sessionId: 'x', path: '../outside', content: text })).ok, false);
}));

const TEXT = 'export const count = 1;';
const batchFor = (seq: number, text = TEXT) => ({ path: 'main.ts', clientSeq: seq, expectedBaseHash: journalHash(text), deltas: [
  { path: 'main.ts', offset: text.length, removedLen: 0, inserted: '\n// typed', origin: 'typing', ts: Date.now() },
] });
const counts = async (f: { invoke: (channel: string, request: unknown) => Promise<IpcResult<MemoryStatus>>; id: string }) => {
  const status = await f.invoke(ENGINE_CHANNELS.memoryStatus, { workspaceId: f.id }); assert.ok(status.ok); return status.value;
};

test('a workspace opens with indexing off, and no background path can start capture', async () => fixture(async f => {
  let asked = 0; f.setConsent(async () => { asked++; return true; });
  const off = await counts(f);
  assert.ok(off.open && off.paused, 'stored records can be read, but recording is off');
  assert.equal(off.indexedFiles, 0);
  // Everything an editor, the file watcher and a save can send while it is off.
  assert.equal((await f.invoke(ENGINE_CHANNELS.memoryBuffer, { workspaceId: f.id, sessionId: 'editor-1', path: 'main.ts', content: TEXT })).ok, false);
  f.handlers.get(ENGINE_CHANNELS.memoryEdits)!(f.event, { workspaceId: f.id, sessionId: 'editor-1', batch: batchFor(1) });
  await f.controller.filesChanged(['main.ts'], f.root);
  await f.controller.fileSaved('main.ts');
  const preview = await f.invoke(ENGINE_CHANNELS.memoryContext, { workspaceId: f.id, path: 'main.ts', content: TEXT, cursorLine: 1, cursorColumn: 1 });
  assert.ok(!preview.ok && /Settings → Privacy/.test(preview.error), 'a preview explains how to turn it on');
  const after = await counts(f);
  assert.deepEqual([after.indexedFiles, after.chunks, after.symbols, after.journalRows], [0, 0, 0, 0]);
  assert.equal(asked, 0, 'nothing asks the user on its own');
}));

test('turning it on needs a confirmed action; turning it off stops capture but keeps records; a new session starts off', async () => fixture(async f => {
  let asked = 0, answer = false; f.setConsent(async () => { asked++; return answer; });
  const refused = await f.invoke(ENGINE_CHANNELS.memoryOpen, { workspaceId: f.id });
  assert.ok(refused.ok && refused.value.paused && refused.value.indexedFiles === 0, 'a dismissed confirmation is not consent');
  assert.equal(asked, 1);

  answer = true;
  const on = await f.invoke(ENGINE_CHANNELS.memoryOpen, { workspaceId: f.id });
  assert.ok(on.ok && !on.value.paused && on.value.indexedFiles === 1);
  assert.equal(asked, 2);
  assert.equal((await f.invoke(ENGINE_CHANNELS.memoryOpen, { workspaceId: f.id })).ok, true);
  assert.equal(asked, 2, 'already on: no second question');

  await f.invoke(ENGINE_CHANNELS.memoryBuffer, { workspaceId: f.id, sessionId: 'editor-1', path: 'main.ts', content: TEXT });
  f.handlers.get(ENGINE_CHANNELS.memoryEdits)!(f.event, { workspaceId: f.id, sessionId: 'editor-1', batch: batchFor(1) });
  await f.controller.fileSaved('main.ts');
  assert.equal((await counts(f)).journalRows, 1, 'an edit made while on is recorded');

  const off = await f.invoke(ENGINE_CHANNELS.memoryPause, { workspaceId: f.id, paused: true });
  assert.ok(off.ok && off.value.paused);
  await f.invoke(ENGINE_CHANNELS.memoryBuffer, { workspaceId: f.id, sessionId: 'editor-2', path: 'main.ts', content: TEXT });
  f.handlers.get(ENGINE_CHANNELS.memoryEdits)!(f.event, { workspaceId: f.id, sessionId: 'editor-1', batch: batchFor(2, TEXT + '\n// typed') });
  await f.controller.fileSaved('main.ts');
  const kept = await counts(f);
  assert.equal(kept.journalRows, 1, 'nothing more is recorded after turning it off');
  assert.equal(kept.indexedFiles, 1, 'turning it off does not delete what is stored');

  answer = true; asked = 0;
  assert.ok((await f.invoke(ENGINE_CHANNELS.memoryOpen, { workspaceId: f.id })).ok);
  assert.equal(asked, 1, 'turning it on again asks again');
  await f.invoke(ENGINE_CHANNELS.memoryPause, { workspaceId: f.id, paused: true });

  // The pause was saved, but reopening starts off and a fresh opt-in must work despite it.
  await f.controller.setWorkspace(f.root, 7);
  const reopened = await counts(f);
  assert.ok(reopened.paused && reopened.indexedFiles === 1 && reopened.journalRows === 1, 'records are still there, recording is off');
  asked = 0;
  const again = await f.invoke(ENGINE_CHANNELS.memoryOpen, { workspaceId: f.id });
  assert.equal(asked, 1);
  assert.ok(again.ok && !again.value.paused, 'a deliberate opt-in clears a pause saved by an earlier session');

  await f.controller.clearWorkspace();
  await f.controller.setWorkspace(f.root, 7);
  assert.ok((await counts(f)).paused, 'closing resets consent');
}));

test('deleting stored records is separate from stopping, and cancelling it is not an error', async () => fixture(async f => {
  f.setConsent(async () => true);
  await f.invoke(ENGINE_CHANNELS.memoryOpen, { workspaceId: f.id });
  await f.invoke(ENGINE_CHANNELS.memoryPause, { workspaceId: f.id, paused: true });
  f.setConsent(async () => false);
  const cancelled = await f.invoke(ENGINE_CHANNELS.memoryPurge, { workspaceId: f.id, scope: 'all' });
  assert.ok(cancelled.ok && cancelled.value.indexedFiles === 1);
  f.setConsent(async () => true);
  const deleted = await f.invoke(ENGINE_CHANNELS.memoryPurge, { workspaceId: f.id, scope: 'all' });
  assert.ok(deleted.ok && deleted.value.indexedFiles === 0 && deleted.value.chunks === 0 && deleted.value.paused);
}));

async function fixture(run: (f: {
  root: string; data: string; id: string; event: IpcMainInvokeEvent;
  handlers: Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<IpcResult<MemoryStatus>>>;
  controller: ReturnType<typeof registerMemoryIpc>; events: MemoryStatusEvent[];
  invoke: (channel: string, request: unknown, event?: IpcMainInvokeEvent) => Promise<IpcResult<MemoryStatus>>;
  listeners: Set<(event: MemoryStatusEvent) => void>;
  setConsent: (fn: () => Promise<boolean>) => void; signOut: () => void;
}) => Promise<void>) {
  const base = await mkdtemp(join(tmpdir(), 'memory-ipc-'));
  const data = join(base, 'data'); await mkdir(join(base, 'project')); const root = await realpath(join(base, 'project'));
  const handlers = new Map(); const events: MemoryStatusEvent[] = [];
  const listeners = new Set<(event: MemoryStatusEvent) => void>();
  const frame = {}; const sender = { id: 7, mainFrame: frame, send: (_channel: string, event: MemoryStatusEvent) => { events.push(event); for (const listener of listeners) listener(event); } };
  const window = { isDestroyed: () => false, webContents: sender } as unknown as BrowserWindow;
  const event = { sender, senderFrame: frame } as unknown as IpcMainInvokeEvent;
  let signedIn = true, consent = async () => true;
  const ipc = { on: (channel: string, fn: unknown) => handlers.set(channel, fn), removeListener: (channel: string) => handlers.delete(channel), handle: (channel: string, fn: unknown) => handlers.set(channel, fn), removeHandler: (channel: string) => handlers.delete(channel) } as unknown as IpcMain;
  const controller = registerMemoryIpc({ ipc, getWindow: () => signedIn ? window : null, userData: data, confirm: () => consent() });
  const invoke = (channel: string, request: unknown, source = event) => handlers.get(channel)(source, request) as Promise<IpcResult<MemoryStatus>>;
  try {
    await writeFile(join(root, 'main.ts'), 'export const count = 1;');
    await writeFile(join(root, '.env'), 'TOP_SECRET_FIXTURE');
    await controller.setWorkspace(root, 7);
    await run({ root, data, id: recentProjectId(root), event, handlers, controller, events, listeners, invoke,
      setConsent: fn => { consent = fn; }, signOut: () => { signedIn = false; } });
  } finally { await controller.cleanup(); await rm(base, { recursive: true, force: true }); }
}

test('IPC to preload to read-only model delivers real SQLite counts without content or credentials', async () => fixture(async f => {
  const bridge = createMemoryBridge({ preview: async () => ({ok:false,error:'unused'}), send: () => {}, invoke: f.invoke, subscribe: (_channel, listener) => { f.listeners.add(listener); return () => { f.listeners.delete(listener); }; } });
  const states: MemoryView[] = [];
  const stop = observeMemory(bridge, f.id, state => states.push(state));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(states.at(-1)?.status?.indexedFiles, 0); // viewing does not grant consent
  const opened = await bridge.openMemory({ workspaceId: f.id });
  assert.ok(opened.ok);
  if (opened.ok) { assert.equal(opened.value.indexedFiles, 1); assert.equal(opened.value.chunks, 1); assert.equal(opened.value.symbols, 1); }
  assert.equal(states.at(-1)?.status?.indexedFiles, 1);
  assert.ok(f.events.some(e => e.result.ok && e.result.value.scanning));
  assert.equal(JSON.stringify(states).includes('export const'), false);
  assert.equal(JSON.stringify(states).includes('TOP_SECRET_FIXTURE'), false);
  assert.equal(JSON.stringify(states).includes(f.root), false);
  stop(); assert.equal(f.listeners.size, 0);
}));

test('memory rejects unknown fields, arbitrary paths, wrong workspace, sender, subframes and signed-out requests', async () => fixture(async f => {
  for (const value of [null, [], {}, { workspaceId: f.id, root: f.root }, { workspaceId: 'other' }]) {
    assert.equal((await f.invoke(ENGINE_CHANNELS.memoryOpen, value)).ok, false);
  }
  const request = { workspaceId: f.id };
  assert.equal((await f.invoke(ENGINE_CHANNELS.memoryOpen, request, { ...f.event, senderFrame: {} } as IpcMainInvokeEvent)).ok, false);
  assert.equal((await f.invoke(ENGINE_CHANNELS.memoryOpen, request, { ...f.event, sender: { id: 8 } } as IpcMainInvokeEvent)).ok, false);
  assert.equal((await f.handlers.get(ENGINE_CHANNELS.memoryStatus)!(f.event, request, 'extra')).ok, false);
  f.signOut(); assert.equal((await f.invoke(ENGINE_CHANNELS.memoryStatus, request)).ok, false);
}));

test('consent cancellation performs no indexing and stale consent cannot index another workspace', async () => fixture(async f => {
  f.setConsent(async () => false);
  const cancelled = await f.invoke(ENGINE_CHANNELS.memoryOpen, { workspaceId: f.id });
  assert.ok(cancelled.ok && cancelled.value.indexedFiles === 0);
  let resolveConsent!: (value: boolean) => void;
  f.setConsent(() => new Promise(resolve => { resolveConsent = resolve; }));
  const opening = f.invoke(ENGINE_CHANNELS.memoryOpen, { workspaceId: f.id });
  const other = join(f.data, 'other-project'); await mkdir(other); const otherReal = await realpath(other);
  // Outside the DB directory but under userData is safe for this empty fixture.
  await f.controller.setWorkspace(otherReal, 7); resolveConsent(true);
  assert.equal((await opening).ok, false);
  const current = await f.invoke(ENGINE_CHANNELS.memoryStatus, { workspaceId: recentProjectId(otherReal) });
  assert.ok(current.ok && current.value.indexedFiles === 0);
}));

test('pause/resume/purge are validated and local exclusion changes remove indexed content', async () => fixture(async f => {
  const request = { workspaceId: f.id };
  await f.invoke(ENGINE_CHANNELS.memoryOpen, request);
  assert.equal((await f.invoke(ENGINE_CHANNELS.memoryPause, { ...request, paused: 'yes' })).ok, false);
  const paused = await f.invoke(ENGINE_CHANNELS.memoryPause, { ...request, paused: true });
  assert.ok(paused.ok && paused.value.paused);
  const resumed = await f.invoke(ENGINE_CHANNELS.memoryPause, { ...request, paused: false });
  assert.ok(resumed.ok && !resumed.value.paused);
  for (const scope of [{ path: '../escape' }, { path: 'main.ts', extra: true }, 'everything']) assert.equal((await f.invoke(ENGINE_CHANNELS.memoryPurge, { ...request, scope })).ok, false);
  const store = new LocalSettingsStore(f.data); await store.set({ ...await store.get(), aiContextExclusions: ['main.ts'] });
  await f.controller.refreshPolicy();
  const status = await f.invoke(ENGINE_CHANNELS.memoryStatus, request);
  assert.ok(status.ok && status.value.indexedFiles === 0 && status.value.chunks === 0 && status.value.symbols === 0);
  assert.ok((await f.invoke(ENGINE_CHANNELS.memoryPurge, { ...request, scope: 'all' })).ok);
  await f.controller.clearWorkspace(); assert.equal((await f.invoke(ENGINE_CHANNELS.memoryStatus, request)).ok, false);
}));

test('read-only model ignores stale initial responses and unsubscribes on project change', async () => {
  let initial!: (result: IpcResult<MemoryStatus>) => void;
  let listener!: (event: MemoryStatusEvent) => void;
  let removed = false;
  const bridge = createMemoryBridge({ preview: async () => ({ok:false,error:'unused'}), send: () => {}, invoke: async () => new Promise(resolve => { initial = resolve; }), subscribe: (_channel, callback) => { listener = callback; return () => { removed = true; }; } });
  const views: MemoryView[] = [];
  const stop = observeMemory(bridge, 'project', view => views.push(view));
  listener({ workspaceId: 'other', result: { ok: false, error: 'wrong project' } });
  listener({ workspaceId: 'project', result: { ok: false, error: 'newest status' } });
  initial({ ok: false, error: 'stale status' }); await new Promise(resolve => setImmediate(resolve));
  assert.equal(views.at(-1)?.error, 'newest status');
  stop(); listener({ workspaceId: 'project', result: { ok: false, error: 'late status' } });
  assert.equal(views.at(-1)?.error, 'newest status'); assert.ok(removed);
});
