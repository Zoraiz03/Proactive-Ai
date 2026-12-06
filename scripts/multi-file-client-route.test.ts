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
const logged: string[] = [];
console.info = () => {}; console.error = (...args: unknown[]) => { logged.push(args.map(String).join(' ')); };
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

// The approved original from the live failure: exactly 644 characters and NO trailing newline.
const SCRIPT_644 = (() => { const head = 'function previewDuration() {\n  return 0;\n}\ndocument.querySelector("#preview").addEventListener("click", previewDuration);\n// '; return head + 'x'.repeat(644 - head.length); })();
assert.equal(SCRIPT_644.length, 644); assert.equal(SCRIPT_644.endsWith('\n'), false);
const files: Record<string, string> = {
 'comments.js': 'function deliveryFee(subtotal) {\n  if (subtotal >= 50) {\n    return 0;\n  }\n  return 5;\n}\n',
 'index.html': '<!doctype html>\n<html><body>\n  <button id="preview">Preview</button>\n  <script src="script.js"></script>\n</body></html>\n',
 'script.js': SCRIPT_644,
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
 providerReply = () => ({ summary: 'Reset button', explanation: 'Adds the button and its handler.', warnings: [], verificationSuggestions: ['Click Reset'], changes: bases.map((base) => ({ operation: base.operation, relativePath: base.relativePath, proposedContent: `${(base as { originalContent: string }).originalContent}\n// reset\n`, explanation: 'Implements Reset' })) });
 const generated = await client.generate({ ...common, plan: planned.value.plan, fileBases: bases });
 assert.equal(generated.ok, true, generated.ok ? '' : generated.error); if (!generated.ok) return;
 assert.equal(providerCalls.length, 2, 'generate reaches provider dispatch exactly once more');
 assert.deepEqual(sentBodies[1].context, approvedPackage, 'outgoing generate context is exactly the approved package');
 assert.equal(sentBodies[1].phase, 'generate'); assert.deepEqual(sentBodies[1].plan, planned.value.plan); assert.deepEqual(sentBodies[1].fileBases, bases);
 assert.equal(generated.value.changeSet.changes.length, 2);
 for (const change of generated.value.changeSet.changes) { const base = bases.find((item) => item.relativePath === change.relativePath) as { originalContent: string; originalContentHash: string }; assert.equal((change as { originalContent: string }).originalContent, base.originalContent, 'trusted original comes from the approved base'); assert.equal((change as { originalContentHash: string }).originalContentHash, base.originalContentHash); }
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

// ── provider contract: updates omit the original and its hash; the approved base supplies both ─────────────────────
const { checkTrustedChangeSet, createTrustedChangeSet } = await import('../src/lib/server/multi-file-change.ts');
const { createHash: sha } = await import('node:crypto');
const PROPOSED_MARKER = 'PROPOSED_CODE_MARKER_9f3a', RAW_MARKER = 'RAW_PROVIDER_TEXT_MARKER_71c2';
type Base = { operation: string; relativePath: string; originalContent: string; originalContentHash: string };
const twoFilePlan = () => ({ planId: randomUUID(), summary: 'Reset button', files: [{ operation: 'update' as const, relativePath: 'index.html', reason: 'Add Reset button' }, { operation: 'update' as const, relativePath: 'script.js', reason: 'Add click handler' }], risks: [], verificationSuggestions: ['Click Reset'] });
async function setup() {
 const plan = twoFilePlan(); const bases = await new MultiFileChangeService(dataDir).prepare(root, plan, limits);
 const context = await prepared('script.js', { attach: ['index.html', 'script.js'] });
 const base = (path: string) => bases.find((item) => item.relativePath === path) as unknown as Base;
 // A provider update as now requested: path, operation, complete proposed content and explanation only.
 const update = (path: string, over: Record<string, unknown> = {}) => ({ operation: 'update', relativePath: path, proposedContent: `${base(path).originalContent}// ${PROPOSED_MARKER}\n`, explanation: 'Implements Reset', ...over });
 const response = (changes: unknown[], over: Record<string, unknown> = {}) => ({ summary: 'Reset', explanation: `Adds Reset. ${RAW_MARKER}`, warnings: [], verificationSuggestions: ['Click Reset'], changes, ...over });
 const generate = async (body: unknown, runLimits = limits, runBases: unknown[] = bases) => { providerReply = () => body; logged.length = 0; return client.generate({ provider: 'gemini', storeHistory: true, userRequest, context, limits: runLimits, plan, fileBases: runBases as never }); };
 return { plan, bases, base, update, response, generate };
}
const assertNoLeak = (texts: string[], bases: { originalContent?: string; originalContentHash?: string }[]) => {
 for (const text of texts) {
  for (const secret of [PROPOSED_MARKER, RAW_MARKER, 'previewDuration', '<button id="preview">', 'Preview</button>', ...bases.flatMap((base) => [base.originalContentHash ?? ''])].filter(Boolean)) assert.equal(text.includes(secret), false, `diagnostic leaks ${secret.slice(0, 12)}…`);
  assert.equal(/[0-9a-f]{64}/.test(text), false, 'no hash-like value');
 }
};
const failure = (result: { ok: boolean; error?: string }) => { assert.equal(result.ok, false); return (result as { error: string }).error; };

test('two files with a 644-character, no-trailing-newline original: a proposal without originalContent or hash reaches review with the exact approved original', async () => {
 const { bases, base, update, response, generate } = await setup();
 assert.equal(base('script.js').originalContent.length, 644); assert.equal(base('script.js').originalContent.endsWith('\n'), false);
 const result = await generate(response([update('index.html'), update('script.js')]));
 assert.equal(result.ok, true, result.ok ? '' : result.error); if (!result.ok) return;
 const byPath = new Map(result.value.changeSet.changes.map((change) => [change.relativePath, change as unknown as Base & { proposedContent: string }]));
 for (const path of ['index.html', 'script.js']) { const change = byPath.get(path)!; assert.equal(change.originalContent, base(path).originalContent); assert.equal(change.originalContentHash, base(path).originalContentHash); assert.equal(change.originalContentHash, sha('sha256').update(change.originalContent).digest('hex')); }
 assert.equal(byPath.get('script.js')!.originalContent.length, 644); assert.equal(byPath.get('script.js')!.proposedContent, `${base('script.js').originalContent}// ${PROPOSED_MARKER}\n`);
 assert.ok(bases.length === 2);
});
test('response order does not matter: updates are matched by exact path and listed in plan order', async () => {
 const { plan, base, update, response, generate } = await setup();
 const result = await generate(response([update('script.js'), update('index.html')]));
 assert.equal(result.ok, true, result.ok ? '' : result.error); if (!result.ok) return;
 assert.deepEqual(result.value.changeSet.changes.map((change) => change.relativePath), plan.files.map((file) => file.relativePath));
 assert.equal((result.value.changeSet.changes[1] as unknown as Base).originalContent, base('script.js').originalContent);
});
test('the live failure: a provider that echoes a 645-character original (extra newline) no longer rejects; the echo is ignored, never trusted', async () => {
 const { base, update, response, generate } = await setup();
 const echoed = update('script.js', { originalContent: `${base('script.js').originalContent}\n`, originalContentHash: 'a'.repeat(64) });
 const result = await generate(response([update('index.html'), echoed]));
 assert.equal(result.ok, true, result.ok ? '' : result.error); if (!result.ok) return;
 const change = result.value.changeSet.changes.find((item) => item.relativePath === 'script.js') as unknown as Base;
 assert.equal(change.originalContent.length, 644, 'the approved original, not the provider copy'); assert.equal(change.originalContentHash, base('script.js').originalContentHash);
});
test('original and proposed text stay exact: CRLF, trailing spaces and a missing final newline round-trip byte for byte', async () => {
 const { base, update, response, generate } = await setup();
 const proposed = 'line one  \r\n\tline two\r\n  last line without newline';
 const result = await generate(response([update('index.html'), update('script.js', { proposedContent: proposed })]));
 assert.equal(result.ok, true, result.ok ? '' : result.error); if (!result.ok) return;
 const change = result.value.changeSet.changes.find((item) => item.relativePath === 'script.js') as unknown as Base & { proposedContent: string };
 assert.equal(change.proposedContent, proposed); assert.equal(change.originalContent, base('script.js').originalContent);
});
test('new-file behaviour is unchanged: a create still needs expectedAbsent and non-empty content', async () => {
 const plan = { planId: randomUUID(), summary: 'Add and update', files: [{ operation: 'update' as const, relativePath: 'index.html', reason: 'r' }, { operation: 'create' as const, relativePath: 'reset.js', reason: 'new' }], risks: [], verificationSuggestions: [] };
 const bases = await new MultiFileChangeService(dataDir).prepare(root, plan, limits); const context = await prepared('script.js', { attach: ['index.html'] });
 const html = (bases[0] as unknown as Base).originalContent;
 const ok = { summary: 's', explanation: 'e', warnings: [], verificationSuggestions: [], changes: [{ operation: 'create', relativePath: 'reset.js', expectedAbsent: true, proposedContent: 'export {};\n', explanation: 'new file' }, { operation: 'update', relativePath: 'index.html', proposedContent: `${html}<!-- r -->\n`, explanation: 'u' }] };
 providerReply = () => ok; const good = await client.generate({ provider: 'gemini', storeHistory: true, userRequest, context, limits, plan, fileBases: bases });
 assert.equal(good.ok, true, good.ok ? '' : good.error);
 for (const bad of [{ ...ok, changes: [{ ...ok.changes[0], expectedAbsent: undefined }, ok.changes[1]] }, { ...ok, changes: [{ ...ok.changes[0], proposedContent: '' }, ok.changes[1]] }]) { providerReply = () => bad; assert.equal((await client.generate({ provider: 'gemini', storeHistory: true, userRequest, context, limits, plan, fileBases: bases })).ok, false); }
});
test('rejections stay specific: unplanned path, wrong operation, duplicate, count, no-op, missing proposal', async () => {
 const { bases, base, update, response, generate } = await setup();
 assert.match(failure(await generate(response([update('index.html'), update('script.js', { relativePath: 'other.js' })]))), /Change 2: path is not in the approved plan\./);
 assert.match(failure(await generate(response([update('index.html'), { operation: 'create', relativePath: 'script.js', expectedAbsent: true, proposedContent: 'x', explanation: 'x' }]))), /Change 2: operation differs from the approved plan \(expected update, received create\)\./);
 assert.match(failure(await generate(response([update('index.html'), update('index.html')]))), /Change 2: duplicates an earlier change's path\./);
 assert.match(failure(await generate(response([update('index.html')]))), /The response has 1 change but the approved plan has 2 files\./);
 assert.match(failure(await generate(response([update('index.html'), update('script.js', { proposedContent: base('script.js').originalContent })]))), /Change 2: proposedContent is identical to the approved original/);
 const { proposedContent: _omit, ...noProposal } = update('script.js') as Record<string, unknown>;
 assert.match(failure(await generate(response([update('index.html'), noProposal]))), /Change 2: schema error at changes\[1\]\.proposedContent — expected string\./);
 assertNoLeak(logged, bases);
});
test('an inconsistent approved base still fails, naming the change and nothing else', async () => {
 const { bases, update, response, generate } = await setup();
 const tampered = bases.map((item) => item.relativePath === 'script.js' ? { ...item, originalContentHash: 'c'.repeat(64) } : item);
 const message = failure(await generate(response([update('index.html'), update('script.js')]), limits, tampered));
 assert.match(message, /Change 2: the approved file base is inconsistent \(its hash does not match its content\)\./); assertNoLeak([message, ...logged], bases);
 const wrongOperation = bases.map((item) => item.relativePath === 'script.js' ? { operation: 'create', relativePath: 'script.js', expectedAbsent: true } : item);
 assert.equal((await generate(response([update('index.html'), update('script.js')]), limits, wrongOperation)).ok, false);
});
test('schema errors still name the field without values', async () => {
 const { bases, update, response, generate } = await setup();
 const { explanation: _e, ...noExplanation } = update('script.js') as Record<string, unknown>;
 let message = failure(await generate(response([update('index.html'), noExplanation])));
 assert.match(message, /^Observer returned an invalid, inconsistent, or oversized change set\. Change 2: schema error at changes\[1\]\.explanation — expected string\./); assertNoLeak([message, ...logged], bases);
 message = failure(await generate(response([update('index.html', { language: 'html' }), update('script.js')])));
 assert.match(message, /Change 1: schema error at changes\[0\] — unexpected field \(unexpected field: language\)/);
 message = failure(await generate(response([update('index.html'), update('script.js')], { warnings: 'none' })));
 assert.match(message, /schema error at warnings — expected array\./); assert.match(logged.join('\n'), /change set rejected: schema /); assertNoLeak([message, ...logged], bases);
});
test('size limits still apply: bytes and changed lines report the measured value and the limit', async () => {
 const { bases, base, update, response, generate } = await setup();
 let message = failure(await generate(response([update('index.html'), update('script.js', { proposedContent: `${base('script.js').originalContent}${'// filler line of generated code\n'.repeat(400)}` })]), { ...limits, maximumGeneratedBytes: 10_000 }));
 assert.match(message, /Generated content is \d+ bytes; the limit is 10000\./);
 message = failure(await generate(response([update('index.html'), update('script.js', { proposedContent: `${base('script.js').originalContent}${'x();\n'.repeat(60)}` })]), { ...limits, maximumChangedLines: 25 }));
 assert.match(message, /The change touches \d+ lines; the limit is 25\./); assertNoLeak([message, ...logged], bases);
});
test('createTrustedChangeSet accepts exactly what checkTrustedChangeSet accepts', async () => {
 const { plan, bases, update, response } = await setup();
 for (const candidate of [response([update('index.html'), update('script.js')]), response([update('index.html')]), response([update('index.html'), update('script.js', { originalContent: 'ignored', originalContentHash: 'ignored' })])]) {
  assert.equal(Boolean(createTrustedChangeSet(candidate, plan as never, bases as never, limits)), checkTrustedChangeSet(candidate, plan as never, bases as never, limits).ok);
 }
});
