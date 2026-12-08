// Project-aware context: definitions of called functions and HTML script targets, from discovery to the approved
// request. Real code under test: the context engine (including ripgrep), the Context Preview removal helper, the
// desktop approval gate, the Explain and Fix sessions, the desktop API client and the real /api/suggest route.
// The provider is a scripted Groq endpoint; any other network request fails the test. All files are temporary.
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, beforeEach, afterEach } from 'node:test';

register('./route-test-loader.mjs', import.meta.url);
console.info = () => {}; console.error = () => {};
process.env.API_KEY_ENCRYPTION_SECRET = 'mocked-routes-encryption-secret';
process.env.GROQ_API_KEY = 'groq-env-mock-key';
(globalThis as Record<string, unknown>).__fakes = {
  userId: 'user-1',
  client: () => ({ from: () => { const api: Record<string, unknown> = { select: () => api, eq: () => api, insert: () => api, maybeSingle: async () => ({ data: null, error: null }), single: async () => ({ data: null, error: null }), then: (done: (value: unknown) => unknown) => done({ data: null, error: null }) }; return api; } }),
};

const prompts: string[] = [];
let answer: Record<string, unknown> = { explanation: 'Mocked explanation.', snippet: '', reason: 'Mock.', edit: null };
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input) !== 'https://api.groq.com/openai/v1/chat/completions') throw new Error(`Unexpected network request: ${String(input)}`);
  prompts.push(JSON.stringify(JSON.parse(String(init!.body)).messages));
  return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answer) } }] });
}) as typeof fetch;

const suggest = await import('../src/app/api/suggest/route.ts');
const { ObserverContextController } = await import('../apps/desktop/src/main/observer-ipc.ts');
const { ObserverApiClient } = await import('../apps/desktop/src/main/observer-client.ts');
const { ExplanationSession } = await import('../apps/desktop/src/main/explanation-session.ts');
const { FixCodeSession } = await import('../apps/desktop/src/main/fix-code-session.ts');
const { ProjectContextEngine } = await import('../apps/desktop/src/main/project-context.ts');
const { DISCOVERY_LIMITS, scriptSources } = await import('../apps/desktop/src/main/context-discovery.ts');
const { removeOptionalContextItem, validateProjectContextPackage } = await import('../apps/desktop/src/shared/project-context.ts');
const { createContextTrayItem } = await import('../apps/desktop/src/shared/context-tray.ts');
type Seed = import('../apps/desktop/src/shared/project-context.ts').ProjectContextSeed;
type Package = import('../apps/desktop/src/shared/project-context.ts').ProjectContextPackage;

const bodies: { contextPackage: Package; editBase?: { targetRelativePath: string } }[] = [];
const client = new ObserverApiClient('http://localhost:3000', async () => 'desktop-token', (async (input: RequestInfo | URL, init?: RequestInit) => {
  bodies.push(JSON.parse(String(init!.body)));
  return suggest.POST(new Request(new URL(String(input)), init));
}) as typeof fetch);
const policy = async () => ({ enabled: true, exclusions: [] as string[], maximumCharacters: 20_000, maximumFileCharacters: 8_000, explainMaximumCodeCharacters: 8_000, confirmCompleteFile: true, includeDiagnostics: true, includeTerminalError: true });

const APP = 'const prices = [100, 250];\nconst total = calculateTotal(prices);\nconsole.log(total);\n';
// The definition sits far below the first 8,000 characters, so a file-prefix excerpt could never reach it.
const filler = Array.from({ length: 220 }, (_, i) => `// unrelated helper notes line ${i + 1} ........................`).join('\n');
const UTILS = `${filler}\n\nfunction calculateTotal(values) {\n  let sum = "";\n  for (const value of values) sum += value;\n  return sum;\n}\n`;
const DEFINITION_LINE = 222;
const INDEX = '<!doctype html>\n<script src="utils.js"></script>\n<script type="module" src=\'app.js\'></script>\n';

let root = '';
const put = async (path: string, content: string) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), content); };
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'related-context-'));
  await put('index.html', INDEX); await put('app.js', APP); await put('utils.js', UTILS);
  bodies.length = 0; prompts.length = 0; answer = { explanation: 'Mocked explanation.', snippet: '', reason: 'Mock.', edit: null };
});
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

const selection = (content: string, text: string) => {
  const offset = content.indexOf(text); assert.ok(offset >= 0);
  const at = (index: number) => ({ line: content.slice(0, index).split('\n').length, column: index - content.lastIndexOf('\n', index - 1) });
  return { selectedCode: text, selectionRange: { start: at(offset), end: at(offset + text.length) } };
};
const seed = (overrides: Partial<Seed> = {}): Seed => {
  const path = overrides.activeRelativePath ?? 'app.js';
  return { mode: 'explain', kind: 'code', activeRelativePath: path, fileName: path.split('/').at(-1)!, language: path.endsWith('.html') ? 'html' : path.endsWith('.ts') ? 'typescript' : 'javascript', content: APP, cursorLine: 2, cursorColumn: 15, exclusions: [], maximumTotalCharacters: 20_000, maximumRelatedFiles: 4, maximumCharactersPerFile: 8_000, ...overrides };
};
const selected = (overrides: Partial<Seed> = {}) => seed({ ...selection(overrides.content ?? APP, 'calculateTotal(prices)'), explainScope: 'selection', ...overrides });
const build = (value: Seed) => { const engine = new ProjectContextEngine(); engine.setWorkspace(root); return engine.build(value); };
const related = (context: Package) => context.items.filter((item) => item.type === 'related_file');
const paths = (context: Package) => related(context).map((item) => item.source.relativePath);

async function prepared(value: Seed) {
  const controller = new ObserverContextController();
  controller.setWorkspace(root, 7);
  return { controller, request: await controller.prepare(7, { provider: 'groq', storeHistory: false, seed: value }) };
}

test('selected call with no import: the matched definition reaches the approved Explain request', async () => {
  const { controller, request } = await prepared(selected());
  const context = request.contextPackage!;
  const [item] = related(context);
  assert.equal(related(context).length, 1);
  assert.equal(item.source.relativePath, 'utils.js');
  assert.match(item.content, /function calculateTotal\(values\) \{\n  let sum = "";/);
  const lines = UTILS.split('\n');
  assert.equal(lines[DEFINITION_LINE - 1], 'function calculateTotal(values) {');
  assert.equal(item.content, lines.slice(item.source.lineStart! - 1, item.source.lineEnd).join('\n'));
  assert.ok(item.source.lineStart! >= DEFINITION_LINE - DISCOVERY_LIMITS.linesBefore && item.source.lineEnd! >= DEFINITION_LINE + 4);
  assert.equal(item.reason, 'Possible definition of calculateTotal, called in the selection.');
  assert.equal(item.optional, true);
  assert.ok(validateProjectContextPackage(context));
  assert.equal(controller.authorize(7, context), true);
  const session = new ExplanationSession({ policy, confirm: async () => true, ask: (r, signal) => client.ask(r, signal) });
  const result = await session.start('e1', request);
  assert.equal(result.ok, true, result.ok ? '' : result.error);
  assert.deepEqual(paths(bodies[0].contextPackage), ['utils.js']);
  assert.match(prompts[0], /let sum = /);
  // Follow-ups reuse the approved snapshot, definition included.
  const followUp = await session.send('e1', 'Why is the total a string?');
  assert.equal(followUp.ok, true, followUp.ok ? '' : followUp.error);
  assert.deepEqual(paths(bodies[1].contextPackage), ['utils.js']);
});

test('removing the discovered item keeps it out of the approved request', async () => {
  const { controller, request } = await prepared(selected());
  const context = request.contextPackage!;
  const trimmed = removeOptionalContextItem(context, related(context)[0].id);
  assert.equal(controller.authorize(7, trimmed), true);
  const session = new ExplanationSession({ policy, confirm: async () => true, ask: (r, signal) => client.ask(r, signal) });
  const result = await session.start('e1', { ...request, contextPackage: trimmed });
  assert.equal(result.ok, true, result.ok ? '' : result.error);
  assert.deepEqual(paths(bodies[0].contextPackage), []);
  assert.doesNotMatch(JSON.stringify(bodies[0]) + prompts[0], /let sum/);
  // An item that was not in the preview cannot be added back or altered.
  const altered = { ...context, items: context.items.map((item) => item.type === 'related_file' ? { ...item, content: 'tampered' } : item) };
  assert.equal(controller.authorize(7, altered), false);
});

test('Fix Code gets the definition as read-only evidence and cannot edit that file', async () => {
  const { controller, request } = await prepared(selected({ mode: 'fix_error', explainScope: undefined }));
  const context = request.contextPackage!;
  assert.deepEqual(paths(context), ['utils.js']);
  assert.equal(request.editBase!.targetRelativePath, 'app.js');
  const content = controller.authorizeFix(7, request);
  assert.equal(content, APP);
  answer = { explanation: 'Change the accumulator.', snippet: '', reason: 'Mock.', verification: 'Run it.', fixOutcome: 'correction', edit: { targetRelativePath: 'utils.js', originalContentHash: request.editBase!.originalContentHash, editType: 'replace', range: { start: { line: 2, column: 15 }, end: { line: 2, column: 37 } }, expectedOriginalText: 'calculateTotal(prices)', replacementText: '0', warnings: [] } };
  const session = new FixCodeSession({ policy, confirm: async () => true, ask: (r, signal) => client.ask(r, signal) });
  const result = await session.start('f1', request, APP);
  assert.deepEqual(paths(bodies[0].contextPackage), ['utils.js']);
  assert.equal(bodies[0].editBase!.targetRelativePath, 'app.js');
  assert.equal(result.ok, false, 'an edit aimed at the evidence file must be refused');
  const trimmed = removeOptionalContextItem(context, related(context)[0].id);
  assert.equal(controller.authorizeFix(7, { ...request, contextPackage: trimmed }), APP);
});

test('without a selection, only the diagnostic or cursor line supplies names', async () => {
  const content = 'unrelatedCall();\nconst total = calculateTotal(prices);\n';
  await put('other.js', 'function unrelatedCall() {}\n');
  assert.deepEqual(paths(await build(seed({ content, mode: 'continue_code', cursorLine: 2 }))), ['utils.js']);
  const fix = await build(seed({ content, mode: 'fix_error', cursorLine: 1, fixDiagnostics: [{ line: 2, column: 15, message: 'wrong total' }] }));
  assert.deepEqual(paths(fix), ['utils.js']);
  assert.match(related(fix)[0].reason, /called on line 2/);
});

test('Plan Multi-File Change uses the same discovery', async () => {
  const context = await build(selected({ mode: 'plan_multi_file', explainScope: undefined, userRequest: 'Make totals numeric' }));
  assert.ok(related(context).some((item) => item.source.relativePath === 'utils.js' && item.content.includes('function calculateTotal')));
});

test('local definitions, method calls and built-ins pull in nothing', async () => {
  for (const content of [
    'function calculateTotal(prices) { return 0; }\nconst total = calculateTotal(prices);\n',
    'const total = cart.calculateTotal(prices);\n',
    'function run(calculateTotal) { return calculateTotal(prices); }\n',
    'const total = new calculateTotal(prices);\n',
  ]) {
    const call = content.includes('cart.') ? 'cart.calculateTotal(prices)' : 'calculateTotal(prices)';
    const context = await build(seed({ content, ...selection(content, call), explainScope: 'selection' }));
    assert.deepEqual(paths(context), [], content);
  }
  const builtIn = 'const n = parseInt(value);\n';
  await put('shadow.js', 'function parseInt() {}\n');
  assert.deepEqual(paths(await build(seed({ content: builtIn, ...selection(builtIn, 'parseInt(value)'), explainScope: 'selection' }))), []);
});

test('arrow, function-expression, exported, async and typed definitions are recognised', async () => {
  const forms = [
    'export const calculateTotal = (values: number[]): number => 0;\n',
    'const calculateTotal = async function (values) { return 0; };\n',
    'export async function calculateTotal<T>(values: T[]) { return 0; }\n',
    'export default function calculateTotal(values) { return 0; }\n',
    'let calculateTotal: (values: number[]) => number = (values) => 0;\n',
  ];
  await rm(join(root, 'utils.js'));
  for (const form of forms) {
    await put('lib/maths.ts', form);
    assert.deepEqual(paths(await build(selected())), ['lib/maths.ts'], form);
  }
  await put('lib/maths.ts', '// function calculateTotal( in a comment\nconst text = "const calculateTotal = ";\nconst calculateTotal = 5;\n');
  assert.deepEqual(paths(await build(selected())), []);
});

test('several definitions: imported file first, then proximity and path, capped and repeatable', async () => {
  const body = 'export function calculateTotal() {}\n';
  await rm(join(root, 'utils.js'));
  for (const path of ['src/far/deep/z.js', 'src/near/b.js', 'src/near/a.js', 'src/b.js', 'vendorish/c.js']) await put(path, body);
  await put('src/near/app.js', 'calculateTotal(prices);\n');
  const at = (content: string) => seed({ activeRelativePath: 'src/near/app.js', content, ...selection(content, 'calculateTotal(prices)'), explainScope: 'selection' });
  const plain = 'calculateTotal(prices);\n';
  const first = await build(at(plain));
  assert.deepEqual(paths(first), ['src/near/a.js', 'src/near/b.js']);
  assert.equal(related(first).length, DISCOVERY_LIMITS.definitionsPerName);
  assert.ok(first.omitted.some((item) => /per-name match limit/.test(item.reason)));
  for (let i = 0; i < 3; i++) assert.deepEqual(await build(at(plain)), first);
  const imported = await build(at('import { calculateTotal } from "../far/deep/z";\ncalculateTotal(prices);\n'));
  assert.deepEqual(paths(imported), ['src/far/deep/z.js']);
  const external = await build(at('import { calculateTotal } from "some-package";\ncalculateTotal(prices);\n'));
  assert.deepEqual(paths(external), []);
});

test('an import prefix and a distant definition are both kept without repeating lines', async () => {
  await put('utils.js', `export const VERSION = 1;\n${UTILS}`);
  const content = 'import { calculateTotal } from "./utils";\ncalculateTotal(prices);\n';
  const context = await build(selected({ content, mode: 'continue_code' }));
  const items = related(context);
  assert.equal(items.length, 2);
  assert.ok(items.some((item) => item.content.includes('function calculateTotal')));
  const prefix = items.find((item) => item.content.includes('VERSION'))!;
  const excerptItem = items.find((item) => item !== prefix)!;
  assert.ok(prefix.source.lineEnd! < excerptItem.source.lineStart!);
});

test('a short imported file that defines the call is sent once, whole', async () => {
  const short = 'export const VERSION = 1;\n\n\n\n\n\nexport function calculateTotal(v) { return v; }\n';
  await put('utils.js', short);
  const content = 'import { calculateTotal } from "./utils";\ncalculateTotal(prices);\n';
  const context = await build(selected({ content, mode: 'continue_code' }));
  assert.equal(related(context).length, 1);
  assert.equal(related(context)[0].content, short);
  assert.match(related(context)[0].reason, /Possible definition of calculateTotal.*Whole file included/);
  assert.ok(validateProjectContextPackage(context));
});

test('index.html: both loaded scripts appear with reasons; the Explain request is accepted', async () => {
  const { request } = await prepared(seed({ activeRelativePath: 'index.html', content: INDEX, explainScope: 'file', cursorLine: 1 }));
  const context = request.contextPackage!;
  assert.deepEqual(paths(context), ['utils.js', 'app.js']);
  assert.ok(related(context).every((item) => item.reason.startsWith('Loaded by index.html via <script src>.')));
  assert.ok(related(context)[0].truncated, 'a long script stays bounded');
  assert.ok(related(context).every((item) => item.content.length <= 8_000));
  assert.ok(context.totalCharacters <= context.limits.maximumTotalCharacters);
  const session = new ExplanationSession({ policy, confirm: async () => true, ask: (r, signal) => client.ask(r, signal) });
  const result = await session.start('h1', request);
  assert.equal(result.ok, true, result.ok ? '' : result.error);
});

test('nested HTML resolves from its folder; duplicate, external, inline, missing and unsupported targets are skipped', async () => {
  const html = [
    '<script src="./page.js"></script>', '<script src="page.js?v=2"></script>', '<script src="../shared/utils.js"></script>',
    '<script src="https://cdn.example.test/x.js"></script>', '<script src="//cdn.example.test/y.js"></script>', '<script src="data:text/javascript,alert(1)"></script>',
    '<script>const s = \'<script src="inline.js">\';</script>', '<!-- <script src="commented.js"></script> -->', '<script data-src="lazy.js"></script>',
    '<script type="text/template" src="tpl.js"></script>', '<script src="missing.js"></script>', '<script src="style.css"></script>', '<script src="/root.js"></script>', '<script src="../../outside.js"></script>',
  ].join('\n');
  await put('pages/index.html', html); await put('pages/page.js', 'const page = 1;\n'); await put('shared/utils.js', 'const shared = 1;\n');
  for (const name of ['inline.js', 'commented.js', 'lazy.js', 'tpl.js', 'root.js']) { await put(`pages/${name}`, 'x();\n'); }
  const context = await build(seed({ activeRelativePath: 'pages/index.html', content: html, explainScope: 'file' }));
  assert.deepEqual(paths(context), ['pages/page.js', 'shared/utils.js']);
  assert.equal(related(context)[0].reason, 'Loaded by pages/index.html via <script src>.');
  assert.deepEqual(context.omitted.map((item) => item.source), ['pages/missing.js', 'pages/style.css', '/root.js', '../../outside.js']);
  assert.deepEqual(scriptSources('<SCRIPT SRC=a.js></SCRIPT><script defer src="b.js">'), ['a.js', 'b.js']);
  assert.deepEqual(paths(await build(seed({ activeRelativePath: 'pages/index.html', content: `<base href="/x/">\n${html}`, explainScope: 'file' }))), []);
});

test('related-file count and total budget are respected; explicit attachments keep priority', async () => {
  const names = ['a', 'b', 'c', 'd', 'e'];
  const html = names.map((name) => `<script src="${name}.js"></script>`).join('\n');
  for (const name of names) await put(`${name}.js`, `// ${name}\n${'const filler = 1;\n'.repeat(300)}`);
  await put('index.html', html);
  const base = { activeRelativePath: 'index.html', content: html, explainScope: 'file' as const };
  const capped = await build(seed({ ...base, maximumRelatedFiles: 2 }));
  assert.deepEqual(paths(capped), ['a.js', 'b.js']);
  const tight = await build(seed({ ...base, maximumTotalCharacters: 8_000 }));
  assert.deepEqual(paths(tight), ['a.js']);
  assert.ok(tight.totalCharacters <= 8_000 - 1_500);
  assert.ok(tight.omitted.some((item) => /context budget/.test(item.reason)));
  assert.deepEqual(paths(await build(seed({ ...base, maximumRelatedFiles: 0 }))), []);

  await put('package.json', `{"filler":"${'x'.repeat(960)}"}\n`);
  await put('notes.js', 'export const attached = true;\n');
  const tray = await createContextTrayItem({ type: 'file_excerpt', title: 'Chosen', content: 'export const attached = true;\n', relativePath: 'notes.js', sourceContent: 'export const attached = true;\n', reason: 'User attached it.' });
  await put('utils.js', 'function calculateTotal(values) {\n  return values;\n}\n');
  const planned = await build(selected({ mode: 'generate_tests', explainScope: undefined, trayItems: [tray], maximumTotalCharacters: 1_000 }));
  assert.ok(planned.totalCharacters <= 1_000);
  const order = planned.items.map((item) => item.source.relativePath);
  assert.ok(order.indexOf('notes.js') >= 0 && order.indexOf('notes.js') < order.indexOf('utils.js'), 'attachment ranks above the definition');
  assert.equal(order.includes('package.json'), false, 'configuration is dropped before the definition');
  assert.ok(validateProjectContextPackage(planned));
});

test('secret, ignored, excluded, generated, binary and outside files never enter the package', async (t) => {
  await rm(join(root, 'utils.js'));
  const body = 'function calculateTotal() { return "PRIVATE-MARKER"; }\n';
  await put('node_modules/pkg/index.js', body); await put('dist/bundle.js', body); await put('ignored/a.js', body); await put('excluded/a.js', body);
  await put('lib.min.js', body); await put('credentials.js', body); await put('.gitignore', 'ignored/\n');
  await put('blob.js', `${body}\u0000\u0000`);
  const outside = await mkdtemp(join(tmpdir(), 'related-outside-'));
  t.after(() => rm(outside, { recursive: true, force: true }));
  await writeFile(join(outside, 'o.js'), body);
  const html = ['node_modules/pkg/index.js', 'dist/bundle.js', 'ignored/a.js', 'excluded/a.js', 'lib.min.js', 'blob.js', 'link.js', 'sneaky.js', 'dir/o.js'].map((src) => `<script src="${src}"></script>`).join('\n');
  try {
    await symlink(join(outside, 'o.js'), join(root, 'link.js'));
    await symlink(join(root, 'excluded/a.js'), join(root, 'sneaky.js'));
    await symlink(outside, join(root, 'dir'), 'dir');
  } catch { t.diagnostic('symlinks unavailable on this platform'); }
  const exclusions = ['excluded/*', 'credentials.js'];
  const call = await build(selected({ exclusions }));
  const page = await build(seed({ activeRelativePath: 'index.html', content: html, explainScope: 'file', exclusions }));
  for (const context of [call, page]) {
    assert.deepEqual(paths(context), []);
    assert.doesNotMatch(JSON.stringify(context.items), /PRIVATE-MARKER/);
  }
});

test('a definition containing a credential is withheld from Explain and Fix', async () => {
  await put('utils.js', 'function calculateTotal() {\n  const api_key = "fixture-secret-value-12345";\n}\n');
  for (const mode of ['explain', 'fix_error'] as const) {
    const context = await build(selected({ mode, explainScope: mode === 'explain' ? 'selection' : undefined }));
    assert.deepEqual(paths(context), []);
    assert.doesNotMatch(JSON.stringify(context), /fixture-secret-value/);
    assert.ok(context.omitted.some((item) => /secrets/.test(item.reason)));
  }
});

test('with nothing to find, Explain and Fix behave as before', async () => {
  await rm(join(root, 'utils.js'));
  const explain = await prepared(selected());
  assert.deepEqual(explain.request.contextPackage!.items.map((item) => item.type), ['user_instruction', 'selected_code']);
  assert.equal(explain.request.contextPackage!.limits.maximumRelatedFiles, 0);
  const session = new ExplanationSession({ policy, confirm: async () => true, ask: (r, signal) => client.ask(r, signal) });
  assert.equal((await session.start('n1', explain.request)).ok, true);
  const fix = await prepared(selected({ mode: 'fix_error', explainScope: undefined }));
  assert.equal(related(fix.request.contextPackage!).length, 0);
  assert.equal(fix.controller.authorizeFix(7, fix.request), APP);
});

test('Improve Code stays active-file only', async () => {
  assert.equal(related(await build(selected({ mode: 'improve_code', explainScope: undefined }))).length, 0);
});
