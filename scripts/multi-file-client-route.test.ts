// Regression: the desktop MultiFileApiClient must send the APPROVED context package as `context` in both phases.
// Real: ProjectContextEngine, the client, the /api/multi-file-change route validation and prompts, the Gemini adapter
// path and the client's response validators. Mocked: the network (Gemini) and Supabase (scripts/route-test-loader.mjs).
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, before, after } from 'node:test';

register('./route-test-loader.mjs', import.meta.url);
console.info = () => {}; console.error = () => {};
process.env.API_KEY_ENCRYPTION_SECRET = 'mocked-routes-encryption-secret'; process.env.GEMINI_API_KEY = 'gemini-env-mock-key';
(globalThis as Record<string, unknown>).__fakes = { userId: 'user-1', client() { const q: Record<string, unknown> = { select: () => q, eq: () => q, insert: () => q, maybeSingle: async () => ({ data: null, error: null }), single: async () => ({ data: { id: 'sug-1' }, error: null }), then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(resolve) }; return { from: () => q }; } };

const providerCalls: { url: string; body: Record<string, unknown> }[] = [];
let providerReply: () => unknown = () => ({});
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
 const url = String(input);
 if (!url.startsWith('https://generativelanguage.googleapis.com/')) throw new Error(`Unexpected network request in mocked test: ${url}`);
 providerCalls.push({ url, body: JSON.parse(String(init?.body)) });
 return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(providerReply()) }] } }] });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const route = await import('../src/app/api/multi-file-change/route.ts');
const { MultiFileApiClient } = await import('../apps/desktop/src/main/multi-file-client.ts');
const { MultiFileChangeService } = await import('../apps/desktop/src/main/multi-file-service.ts');
const { ProjectContextEngine } = await import('../apps/desktop/src/main/project-context.ts');
const { createContextTrayItem } = await import('../apps/desktop/src/shared/context-tray.ts');
const { validateObserverRequest } = await import('../apps/desktop/src/shared/observer.ts');

const files: Record<string, string> = {
 'comments.js': 'function deliveryFee(subtotal) {\n  if (subtotal >= 50) {\n    return 0;\n  }\n  return 5;\n}\n',
 'index.html': '<!doctype html>\n<html><body>\n  <button id="preview">Preview</button>\n  <script src="script.js"></script>\n</body></html>\n',
 'script.js': 'function previewDuration() {\n  return 0;\n}\ndocument.querySelector("#preview").addEventListener("click", previewDuration);\n',
};
const userRequest = 'Add a Reset button to index.html and wire it up in script.js so it clears the preview output and restores the default duration value when clicked.';
const limits = { maximumFiles: 5, maximumChangedLines: 500, maximumGeneratedBytes: 200_000 };
let root = '', dataDir = '';
const engine = new ProjectContextEngine();
before(async () => { root = await mkdtemp(join(tmpdir(), 'mf-route-')); dataDir = await mkdtemp(join(tmpdir(), 'mf-data-')); for (const [name, text] of Object.entries(files)) await writeFile(join(root, name), text); engine.setWorkspace(root); });
after(async () => { await rm(root, { recursive: true, force: true }); await rm(dataDir, { recursive: true, force: true }); });

// Captures the exact body the desktop client sends, then hands it to the REAL route.
const sentBodies: Record<string, unknown>[] = [];
const bridge = (async (input: RequestInfo | URL, init?: RequestInit) => { sentBodies.push(JSON.parse(String(init?.body))); return route.POST(new Request(String(input), init)); }) as typeof fetch;
const client = new MultiFileApiClient('http://localhost:3000', async () => 'desktop-token', bridge);

// The prepared request, as ObserverController.prepare returns it (the shape the renderer hands to the plan/generate IPC).
async function prepared(active: string, opts: { selected?: { text: string; range: { start: { line: number; column: number }; end: { line: number; column: number } } }; attach?: string[] } = {}) {
 const trayItems = [];
 for (const name of opts.attach ?? []) trayItems.push(await createContextTrayItem({ type: 'file_excerpt', title: name, content: files[name], relativePath: name, reason: 'Explicitly attached for the multi-file change.' }));
 const seed = { mode: 'plan_multi_file', kind: 'code', activeRelativePath: active, fileName: active, language: 'javascript', content: files[active], activeContentDirty: false, cursorLine: 1, cursorColumn: 1, nearbyCode: files[active], exclusions: [], maximumTotalCharacters: 20_000, maximumRelatedFiles: 4, maximumCharactersPerFile: 8_000, userRequest,
  ...(opts.selected ? { selectedCode: opts.selected.text, selectionRange: opts.selected.range, selectedLineStart: opts.selected.range.start.line, selectedLineEnd: opts.selected.range.end.line } : {}), ...(trayItems.length ? { trayItems } : {}) };
 const contextPackage = await engine.build(seed as never);
 const request = { traceId: randomUUID(), provider: 'gemini', mode: 'plan_multi_file', kind: 'code', fileName: active, language: 'javascript', source: opts.selected ? 'selection' : 'cursor', cursorLine: 1, cursorColumn: 1, storeHistory: true, contextPackage };
 const valid = validateObserverRequest(request); assert.ok(valid, 'the desktop IPC validator accepts the prepared request');
 return valid!;
}

const CASES = [
 { name: 'comments.js active with deliveryFee selected (original selection)', active: 'comments.js', opts: { selected: { text: 'deliveryFee', range: { start: { line: 1, column: 10 }, end: { line: 1, column: 21 } } } } },
 { name: 'script.js active with index.html and script.js explicitly in Context', active: 'script.js', opts: { attach: ['index.html', 'script.js'] } },
];
for (const testCase of CASES) test(`plan then generate reach dispatch once each with the approved package: ${testCase.name}`, async () => {
 providerCalls.length = 0; sentBodies.length = 0;
 const context = await prepared(testCase.active, testCase.opts);
 const approvedPackage = context.contextPackage!;
 const common = { provider: 'gemini' as const, storeHistory: true, userRequest, context, limits };

 // PLAN
 providerReply = () => ({ summary: 'Add a Reset button and wire it up', files: [{ operation: 'update', relativePath: 'index.html', reason: 'Add the Reset button' }, { operation: 'update', relativePath: 'script.js', reason: 'Handle the Reset click' }], risks: [], verificationSuggestions: ['Open index.html and click Reset'] });
 const planned = await client.plan(common);
 assert.equal(planned.ok, true, planned.ok ? '' : planned.error); if (!planned.ok) return;
 assert.equal(providerCalls.length, 1, 'plan reaches provider dispatch exactly once');
 assert.deepEqual(sentBodies[0].context, approvedPackage, 'outgoing plan context is exactly the approved package');
 assert.equal(sentBodies[0].phase, 'plan'); assert.equal(sentBodies[0].userRequest, userRequest); assert.deepEqual(sentBodies[0].limits, limits); assert.equal(sentBodies[0].client, 'desktop');
 assert.match(String((providerCalls[0].body as { contents: { parts: { text: string }[] }[] }).contents[0].parts[0].text), /Plan Multi-File Change/);

 // GENERATE (approval of the unchanged plan yields the bases)
 const bases = await new MultiFileChangeService(dataDir).prepare(root, planned.value.plan, limits);
 providerReply = () => ({ summary: 'Reset button', explanation: 'Adds the button and its handler.', warnings: [], verificationSuggestions: ['Click Reset'], changes: bases.map((base) => ({ ...base, proposedContent: base.operation === 'update' ? `${base.originalContent}<!-- reset -->\n` : 'x\n', explanation: 'Implements Reset' })) });
 const generated = await client.generate({ ...common, plan: planned.value.plan, fileBases: bases });
 assert.equal(generated.ok, true, generated.ok ? '' : generated.error); if (!generated.ok) return;
 assert.equal(providerCalls.length, 2, 'generate reaches provider dispatch exactly once more');
 assert.deepEqual(sentBodies[1].context, approvedPackage, 'outgoing generate context is exactly the approved package');
 assert.equal(sentBodies[1].phase, 'generate'); assert.deepEqual(sentBodies[1].plan, planned.value.plan); assert.deepEqual(sentBodies[1].fileBases, bases);
 assert.equal(generated.value.changeSet.changes.length, 2);
});

test('negative control: the old shape (whole request as `context`) is rejected by the route before any provider call', async () => {
 providerCalls.length = 0;
 const context = await prepared('script.js', { attach: ['index.html', 'script.js'] });
 const response = await route.POST(new Request('http://localhost:3000/api/multi-file-change', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer desktop-token' }, body: JSON.stringify({ client: 'desktop', provider: 'gemini', storeHistory: true, userRequest, context, limits, phase: 'plan' }) }));
 assert.equal(response.status, 400); assert.match(((await response.json()) as { error: string }).error, /Invalid input/); assert.equal(providerCalls.length, 0);
});
test('a prepared request without its context package is refused locally and nothing is sent', async () => {
 providerCalls.length = 0; sentBodies.length = 0;
 const { contextPackage: _removed, ...bare } = await prepared('script.js');
 const result = await client.plan({ provider: 'gemini', storeHistory: true, userRequest, context: bare as never, limits });
 assert.equal(result.ok, false); assert.equal(sentBodies.length, 0); assert.equal(providerCalls.length, 0);
});

