// Mocked end-to-end matrix for the Groq provider. No network: global fetch is replaced and rejects everything that is
// not a scripted Groq/OpenAI/DeepSeek endpoint. Real code under test: the desktop request builders and API clients, the
// real Next.js route handlers (auth/Supabase faked by scripts/route-test-loader.mjs), the OpenAI-compatible adapter,
// the structured-JSON path, and the real response parsers.
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, before, after } from 'node:test';

register('./route-test-loader.mjs', import.meta.url);
// Route handlers log timing/provider failures; keep the test output readable.
console.info = () => {}; console.error = () => {};
process.env.API_KEY_ENCRYPTION_SECRET = 'mocked-routes-encryption-secret';
const ENV_KEYS = ['GROQ_API_KEY', 'OPENAI_API_KEY', 'DEEPSEEK_API_KEY', 'GEMINI_API_KEY', 'ANTHROPIC_API_KEY'] as const;
for (const name of ENV_KEYS) delete process.env[name];

// ── in-memory Supabase fake shared with the loader stubs ──────────────────────────────────────────────────────────────
const PAIRS: Record<string, string[]> = { gemini: ['gemini-2.5-flash', 'gemini-3.5-flash'], openai: ['gpt-4o-mini'], deepseek: ['deepseek-chat'], anthropic: ['claude-haiku-4-5-20251001'], groq: ['openai/gpt-oss-120b'], demo: ['demo-local'] };
const fakes = {
  userId: 'user-1', writes: [] as { table: string; op: string; row: Record<string, unknown> }[], savedKeys: new Map<string, string>(),
  settingsRow: null as Record<string, unknown> | null, historyError: false,
  client() {
    const self = this;
    return { from(table: string) {
      const q: { op: string; filters: Record<string, unknown>; row?: Record<string, unknown> } = { op: 'select', filters: {} };
      const run = () => self.run(table, q);
      const api: Record<string, unknown> = {
        select: () => api, eq: (key: string, value: unknown) => { q.filters[key] = value; return api; },
        insert: (row: Record<string, unknown>) => { q.op = 'insert'; q.row = row; return api; },
        upsert: (row: Record<string, unknown>) => { q.op = 'upsert'; q.row = row; return api; },
        delete: () => { q.op = 'delete'; return api; },
        maybeSingle: async () => run(), single: async () => run(),
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(run()).then(resolve, reject),
      };
      return api;
    } };
  },
  run(table: string, q: { op: string; filters: Record<string, unknown>; row?: Record<string, unknown> }) {
    if (q.row) this.writes.push({ table, op: q.op, row: q.row });
    if (table === 'suggestions' && q.op === 'insert') return this.historyError ? { data: null, error: { code: '23514' } } : { data: { id: `sug-${this.writes.length}` }, error: null };
    if (table === 'api_keys' && q.op === 'select') {
      const provider = q.filters.provider as string | undefined;
      if (provider) return { data: this.savedKeys.has(provider) ? { encrypted_key: this.savedKeys.get(provider) } : null, error: null };
      return { data: [...this.savedKeys.keys()].map((p) => ({ provider: p })), error: null };
    }
    if (table === 'api_keys') return { data: null, error: null };
    if (table === 'desktop_user_settings' && q.op === 'select') return { data: this.settingsRow, error: null };
    if (table === 'desktop_user_settings' && q.op === 'upsert') {
      // Mirrors the provider/model pairing check in the new migration (verified against a real Postgres separately).
      if (!PAIRS[q.row!.preferred_provider as string]?.includes(q.row!.preferred_model as string)) return { data: null, error: { code: '23514' } };
      this.settingsRow = q.row!; return { data: q.row, error: null };
    }
    return { data: null, error: null };
  },
};
(globalThis as Record<string, unknown>).__fakes = fakes;

// ── scripted provider network ─────────────────────────────────────────────────────────────────────────────────────────
interface ProviderCall { url: string; method: string; headers: Record<string, string>; body: Record<string, unknown> }
const calls: ProviderCall[] = [];
let reply: (call: ProviderCall) => Response = () => { throw new Error('no scripted reply'); };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (!/^https:\/\/api\.(groq|openai|deepseek)\.com\//.test(url)) throw new Error(`Unexpected network request in mocked test: ${url}`);
  const call: ProviderCall = { url, method: init?.method ?? 'GET', headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>)), body: typeof init?.body === 'string' ? JSON.parse(init.body) : {} };
  calls.push(call);
  return reply(call);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

// Gpt-oss style envelope: final JSON in `content`, reasoning in a separate field that must be ignored.
const groqReply = (payload: unknown, finish = 'stop') => Response.json({ id: 'chatcmpl-mock', choices: [{ index: 0, finish_reason: finish, message: { role: 'assistant', content: typeof payload === 'string' ? payload : JSON.stringify(payload), reasoning: 'Considering the request…' } }], usage: { completion_tokens: 321 } });

// ── real routes (two instances: with and without the server key) ────────────────────────────────────────────────────
const suggestNoKey = await import('../src/app/api/suggest/route.ts?nokey');
const docNoKey = await import('../src/app/api/documentation-update/route.ts?nokey');
const multiNoKey = await import('../src/app/api/multi-file-change/route.ts?nokey');
process.env.GROQ_API_KEY = 'groq-env-mock-key'; process.env.OPENAI_API_KEY = 'openai-env-mock-key'; process.env.DEEPSEEK_API_KEY = 'deepseek-env-mock-key';
const suggest = await import('../src/app/api/suggest/route.ts');
const docRoute = await import('../src/app/api/documentation-update/route.ts');
const multi = await import('../src/app/api/multi-file-change/route.ts');
const keysRoute = await import('../src/app/api/keys/[provider]/route.ts');
const providersRoute = await import('../src/app/api/desktop-settings/providers/route.ts');
const settingsRoute = await import('../src/app/api/desktop-settings/route.ts');
const { encrypt } = await import('../src/lib/server/crypto.ts');
const { ObserverApiClient } = await import('../apps/desktop/src/main/observer-client.ts');
const { MultiFileApiClient } = await import('../apps/desktop/src/main/multi-file-client.ts');
const { ProjectContextEngine } = await import('../apps/desktop/src/main/project-context.ts');
const { buildExplainContext } = await import('../apps/desktop/src/main/explain-context.ts');
const { buildFixCodeContext } = await import('../apps/desktop/src/main/fix-code-context.ts');
const { buildImproveCodeContext } = await import('../apps/desktop/src/main/improve-code-context.ts');
const { resolveImproveScope } = await import('../apps/desktop/src/main/improve-scope.ts');
const { buildLiveRequest } = await import('../apps/desktop/src/main/live-observer.ts');
const { buildAutomaticRunRequest } = await import('../apps/desktop/src/main/automatic-run.ts');
const { fixSelectionRange } = await import('../apps/desktop/src/shared/fix-code.ts');
const { isEditableObserverMode } = await import('../apps/desktop/src/shared/ai-edit.ts');
const { OBSERVER_MODES, OBSERVER_PROVIDERS, OBSERVER_PROVIDER_LABELS } = await import('../apps/desktop/src/shared/observer.ts');
const { OBSERVER_MODELS } = await import('../apps/desktop/src/shared/observer-budget.ts');
const { EXPLAIN_MODELS } = await import('../apps/desktop/src/shared/explanation-budget.ts');
const { PROVIDER_MODELS } = await import('../apps/desktop/src/shared/settings.ts');
const { parseMultiFilePlan } = await import('../apps/desktop/src/shared/multi-file-change.ts');
const { getProviderStructuredJson, getSuggestion, ProviderError, GROQ_BASE_URL } = await import('../src/lib/server/providers.ts');
const providers = await import('../src/lib/server/providers.ts');
type ObserverRequestLike = Parameters<InstanceType<typeof ObserverApiClient>['ask']>[0];

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'openai/gpt-oss-120b';
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const post = (route: { POST: (request: Request) => Promise<Response> }, path: string, body: unknown) => route.POST(new Request(`http://localhost:3000${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer desktop-token' }, body: JSON.stringify(body) }));
const bridge = (suggestRoute = suggest, docRouteImpl = docRoute) => (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input));
  const route = url.pathname === '/api/suggest' ? suggestRoute : url.pathname === '/api/documentation-update' ? docRouteImpl : null;
  if (!route) throw new Error(`Unexpected desktop request ${url.pathname}`);
  return route.POST(new Request(url, init));
}) as typeof fetch;
const client = (route = suggest) => new ObserverApiClient('http://localhost:3000', async () => 'desktop-token', bridge(route));
const reset = () => { calls.length = 0; fakes.writes.length = 0; fakes.savedKeys.clear(); fakes.historyError = false; fakes.settingsRow = null; };

// ── workspace + request builders (mirror ObserverController.prepare) ──────────────────────────────────────────────
const code = 'def add(a, b):\n    return a + b\n';
let root = '';
const engine = new ProjectContextEngine();
before(async () => { root = await mkdtemp(join(tmpdir(), 'groq-matrix-')); await writeFile(join(root, 'main.py'), code); await writeFile(join(root, 'README.md'), '# Title\n\nSome text to work with.\n'); engine.setWorkspace(root); });
after(async () => { await rm(root, { recursive: true, force: true }); });

type Mode = (typeof OBSERVER_MODES)[number];
async function prepared(mode: Mode, provider = 'groq', overrides: Record<string, unknown> = {}) {
  const doc = ['explain_document', 'improve_writing', 'summarize', 'generate_readme_section'].includes(mode);
  const content = doc ? '# Title\n\nSome text to work with.\n' : code;
  const seed = { mode, kind: doc ? 'doc' : 'code', activeRelativePath: doc ? 'README.md' : 'main.py', fileName: doc ? 'README.md' : 'main.py', language: doc ? 'markdown' : 'python', content, cursorLine: 2, cursorColumn: 5, nearbyCode: content, exclusions: [], maximumTotalCharacters: 20_000, maximumRelatedFiles: 2, maximumCharactersPerFile: 8_000, ...overrides } as never;
  const contextPackage = await engine.build(seed);
  return { provider, mode, kind: doc ? 'doc' : 'code', fileName: (seed as { fileName: string }).fileName, language: (seed as { language: string }).language, source: 'cursor', cursorLine: 2, cursorColumn: 5, contextPackage,
    ...(isEditableObserverMode(mode) ? { editBase: { targetRelativePath: (seed as { activeRelativePath: string }).activeRelativePath, originalContentHash: hash(content), contentLength: content.length, basedOnUnsavedContent: false } } : {}) } as Record<string, unknown>;
}
const editFor = (path = 'main.py', original = 'return a + b', replacement = 'return a + b  # sum') => ({ targetRelativePath: path, originalContentHash: hash(code), editType: 'replace', range: { start: { line: 2, column: 5 }, end: { line: 2, column: 5 + original.length } }, expectedOriginalText: original, replacementText: replacement, warnings: [] });

// ── the matrix: every manual mode, Live, and automatic failed-run explanations ───────────────────────────────────
interface Row { name: string; build: () => Promise<Record<string, unknown>>; payload: unknown; tokens: number; history: boolean; check: (suggestion: Record<string, unknown>) => void }
const explainSeed = (overrides = {}) => ({ mode: 'explain', kind: 'code', activeRelativePath: 'main.py', fileName: 'main.py', language: 'python', content: code, cursorLine: 2, cursorColumn: 5, explainScope: 'file', exclusions: [], maximumTotalCharacters: 20_000, maximumRelatedFiles: 0, maximumCharactersPerFile: 8_000, ...overrides }) as never;
const fixSeed = { mode: 'fix_error', kind: 'code', activeRelativePath: 'main.py', fileName: 'main.py', language: 'python', content: code, userRequest: 'Keep it simple.', cursorLine: 2, cursorColumn: 5, maximumTotalCharacters: 9000, maximumCharactersPerFile: 6000, maximumRelatedFiles: 0, exclusions: [] } as never;
const liveEdit = { relativePath: 'main.py', content: 'def is_prime(n):\n    if n < 2:\n        return False\n    for divisor in range(2, n):\n        ', previousContent: '', line: 5, column: 9, diagnostics: [] };
const livePolicy = { observerEnabled: true, includeDiagnostics: true, confirmCompleteFile: false, exclusions: [], maximumCharacters: 50000, maximumFileCharacters: 8000, maximumRelatedFiles: 4 };
const failedRun = { runId: randomUUID(), relativePath: 'main.py', language: 'python', content: 'value = 0\nprint(1 / value)\n' };
const improveBase = { explanation: 'Keep the single expression; it is already direct.', snippet: '', tradeoffs: 'No behavior change.', verification: 'Existing tests; none executed.', reason: '' };
const fixBase = { explanation: 'The function already adds.\n\n```python\nadd(2, 3)\n```', snippet: '', verification: 'Check stated inputs; not executed.', reason: '' };

const rows: Row[] = [
  { name: 'explain', tokens: 6000, history: false,
    build: async () => ({ provider: 'groq', mode: 'explain', kind: 'code', fileName: 'main.py', language: 'python', source: 'cursor', cursorLine: 2, cursorColumn: 5, storeHistory: false, contextPackage: buildExplainContext(explainSeed()), explanation: { question: 'Explain this code.', messages: [] } }),
    payload: { explanation: '## Overview\n\n`add` returns the sum.\n\n```python\nadd(2, 3)  # 5\n```', snippet: '', edit: null },
    check: (s) => { assert.match(String(s.explanation), /## Overview/); assert.equal(s.edit, undefined); assert.equal(s.snippet, ''); } },
  { name: 'fix_error', tokens: 8192, history: false,
    build: async () => ({ ...(await prepared('fix_error')), storeHistory: false, contextPackage: buildFixCodeContext(fixSeed), fixCode: { scope: 'file', range: fixSelectionRange(code, undefined), clarifications: [] } }),
    payload: { ...fixBase, fixOutcome: 'correction', edit: { ...editFor('main.py', 'a + b', 'b + a'), range: { start: { line: 2, column: 12 }, end: { line: 2, column: 17 } } } },
    check: (s) => { assert.equal(s.fixOutcome, 'correction'); assert.ok(s.edit); } },
  { name: 'improve_code', tokens: 8192, history: false,
    build: async () => { const seed = { mode: 'improve_code', kind: 'code', activeRelativePath: 'main.py', fileName: 'main.py', language: 'python', content: code, cursorLine: 2, cursorColumn: 5, maximumTotalCharacters: 9000, maximumCharactersPerFile: 6000, maximumRelatedFiles: 0, exclusions: [], userRequest: 'Keep the API.', improveFullFile: true } as never; return { ...(await prepared('improve_code')), storeHistory: false, contextPackage: buildImproveCodeContext(seed), improveCode: { ...resolveImproveScope(seed), goal: 'readability', clarifications: [] } }; },
    payload: { ...improveBase, improveOutcome: 'improvement', edit: editFor() },
    check: (s) => { assert.equal(s.improveOutcome, 'improvement'); assert.ok(s.edit); } },
  { name: 'continue_code', tokens: 8192, history: true, build: () => prepared('continue_code'),
    payload: { explanation: 'Adds a short comment.', snippet: '', reason: 'r', edit: editFor() },
    check: (s) => { assert.ok(s.edit); assert.equal((s.edit as { replacementText: string }).replacementText, 'return a + b  # sum'); } },
  { name: 'generate_tests', tokens: 8192, history: true, build: () => prepared('generate_tests'),
    payload: { explanation: 'Two unit tests.', snippet: 'def test_add():\n    assert add(1, 2) == 3\n', reason: 'r', edit: null },
    check: (s) => { assert.match(String(s.snippet), /def test_add/); assert.equal(s.edit, undefined); } },
  { name: 'add_comments', tokens: 8192, history: true, build: () => prepared('add_comments', 'groq', { selectedCode: '    return a + b', selectionRange: { start: { line: 2, column: 1 }, end: { line: 2, column: 17 } } }),
    payload: { explanation: 'Documents the sum.', snippet: '', reason: 'r', edit: editFor() },
    check: (s) => assert.ok(s.edit) },
  ...(['explain_document', 'improve_writing', 'summarize', 'generate_readme_section'] as const).map((mode): Row => ({ name: mode, tokens: 8192, history: true, build: () => prepared(mode),
    payload: { explanation: `Result for ${mode}.`, snippet: mode === 'summarize' ? '' : 'Short replacement text.', reason: 'r', edit: null },
    check: (s) => assert.match(String(s.explanation), new RegExp(mode)) })),
  { name: 'live', tokens: 8192, history: false, build: async () => buildLiveRequest(liveEdit as never, 'groq', livePolicy as never) as never,
    payload: { explanation: 'NO_SUGGESTION', snippet: '', reason: '', edit: null }, check: (s) => assert.equal(s.explanation, 'NO_SUGGESTION') },
  { name: 'automatic failed run', tokens: 8192, history: false, build: async () => buildAutomaticRunRequest({ snapshot: failedRun, line: 2, error: 'ZeroDivisionError: division by zero' }, 'groq', { enabled: true, exclusions: [], maximumCharacters: 9000 }) as never,
    payload: { explanation: 'What happened: division by zero. Next step: guard the divisor.', snippet: '', reason: 'r', edit: null },
    check: (s) => { assert.match(String(s.explanation), /division by zero/); assert.equal(s.edit, undefined); } },
];

for (const row of rows) test(`Groq reaches the ${row.name} parser through the real route and desktop client`, async () => {
  reset();
  reply = () => groqReply(row.payload);
  const request = await row.build();
  assert.ok(request, 'request was built');
  const result = await client().ask({ ...request, provider: 'groq' } as ObserverRequestLike);
  assert.equal(result.ok, true, result.ok ? '' : result.error);
  if (!result.ok) return;
  assert.equal(result.value.provider, 'groq');
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.url, GROQ_URL); assert.equal(call.method, 'POST');
  assert.equal(call.headers.Authorization, 'Bearer groq-env-mock-key');
  assert.equal(call.body.model, GROQ_MODEL);
  assert.equal(call.body.reasoning_effort, 'low');
  assert.deepEqual(call.body.response_format, { type: 'json_object' });
  // Upper bound only: a feature's own lower budget is preserved (Explain 6,000), never raised.
  assert.equal(call.body.max_completion_tokens, row.tokens);
  assert.equal('max_tokens' in call.body, false);
  row.check(result.value.suggestion as unknown as Record<string, unknown>);
  const history = fakes.writes.filter((write) => write.table === 'suggestions');
  assert.equal(history.length, row.history ? 1 : 0);
  if (row.history) assert.equal(history[0].row.provider, 'groq');
});

test('all 11 manual modes are covered by the matrix', () => {
  const covered = new Set(rows.map((row) => row.name));
  const manual = OBSERVER_MODES.filter((mode) => mode !== 'plan_multi_file');
  assert.equal(OBSERVER_MODES.length, 11);
  for (const mode of manual) assert.ok(covered.has(mode), `${mode} missing from matrix`);
});

// plan_multi_file and documentation drafts use the structured-JSON provider path
const planRequest = async () => {
  const context = await engine.build({ mode: 'plan_multi_file', kind: 'code', activeRelativePath: 'main.py', fileName: 'main.py', language: 'python', content: code, cursorLine: 2, cursorColumn: 5, nearbyCode: code, exclusions: [], maximumTotalCharacters: 20_000, maximumRelatedFiles: 2, maximumCharactersPerFile: 8_000, userRequest: 'Add a helper module.' } as never);
  return { client: 'desktop', provider: 'groq', storeHistory: true, userRequest: 'Add a helper module.', context, limits: { maximumFiles: 5, maximumChangedLines: 500, maximumGeneratedBytes: 200_000 } };
};
test('plan_multi_file: Groq structured JSON reaches the trusted plan parser and desktop plan validation', async () => {
  reset();
  const body = await planRequest();
  const plan = { summary: 'Add helper', files: [{ operation: 'create', relativePath: 'helpers.py', reason: 'New helper' }], risks: [], verificationSuggestions: ['Run tests'] };
  reply = () => groqReply(plan);
  const response = await post(multi, '/api/multi-file-change', { ...body, phase: 'plan' });
  const payload = await response.json() as { plan?: unknown; provider?: string; error?: string };
  assert.equal(response.status, 200, payload.error);
  assert.equal(payload.provider, 'groq');
  assert.ok(parseMultiFilePlan(payload.plan, body.limits as never), 'desktop plan validator accepts the Groq plan');
  const [call] = calls;
  assert.equal(call.url, GROQ_URL); assert.equal(call.body.model, GROQ_MODEL); assert.equal(call.body.reasoning_effort, 'low'); assert.equal(call.body.max_completion_tokens, 8192);
  assert.equal(call.headers.Authorization, 'Bearer groq-env-mock-key');
  assert.equal(fakes.writes.filter((write) => write.table === 'suggestions' && write.row.provider === 'groq').length, 1);
});
test('plan_multi_file: truncated or empty Groq output is rejected before a plan or change set exists', async () => {
  reset();
  const body = await planRequest();
  for (const [respond, pattern] of [[() => groqReply('{"planId":"', 'length'), /output limit/], [() => groqReply(''), /empty response/]] as const) {
    reply = respond; calls.length = 0;
    const response = await post(multi, '/api/multi-file-change', { ...body, phase: 'plan' });
    const payload = await response.json() as { error: string; plan?: unknown };
    assert.equal(response.status, 502); assert.match(payload.error, pattern); assert.equal(payload.plan, undefined);
  }
});
test('documentation draft: Groq reaches the documentation edit validators through the desktop client', async () => {
  reset();
  const documentText = '# Guide\n\nUse `/api/old` from `getUser`.\n', sectionText = documentText.trimEnd();
  const context = { userRequest: 'Correct the route.', relationshipId: 'a'.repeat(24), evidenceHash: 'b'.repeat(64), relationshipType: 'api_route', confidence: 'high', reference: '/api/old', evidence: 'API guide mentions the changed route.', codePath: 'src/users.ts', codeHash: 'c'.repeat(64), codeExcerpt: "export const route = '/api/new';", documentationPath: 'README.md', documentationHash: 'd'.repeat(64), affectedHeading: 'Guide', sectionRange: { start: { line: 1, column: 1 }, end: { line: 3, column: sectionText.split('\n').at(-1)!.length + 1 } }, sectionText, redacted: false, selectedContext: [] };
  reply = () => groqReply({ suggestionId: '123e4567-e89b-42d3-a456-426614174000', targetRelativePath: 'README.md', action: 'correct_route', affectedHeading: 'Guide', explanation: 'Corrects the documented route.', reason: 'The verified route changed.', relationshipReferences: [context.relationshipId, context.evidenceHash], originalDocumentHash: context.documentationHash, range: context.sectionRange, expectedOriginalMarkdown: context.sectionText, replacementMarkdown: '# Guide\n\nUse `/api/new` from `getUser`.', warnings: [], verificationNotes: ['No tests were run.'] });
  const result = await client().documentationDraft({ ...context, provider: 'groq', storeHistory: false } as never);
  assert.equal(result.ok, true, result.ok ? '' : result.error);
  if (result.ok) { assert.equal(result.value.provider, 'groq'); assert.match(result.value.edit.replacementMarkdown, /api\/new/); }
  assert.equal(calls[0].url, GROQ_URL); assert.equal(calls[0].body.model, GROQ_MODEL);
});

// ── failure behaviour: no edit is ever offered from an incomplete or rejected Groq response ───────────────────────
const explainRequest = () => rows[0].build();
const editRequest = () => rows[3].build();
test('rate limit (429) is reported clearly with no automatic retry and no edit', async () => {
  reset(); reply = () => new Response('{"error":{"message":"rate limited"}}', { status: 429 });
  const result = await client().ask({ ...(await editRequest()), provider: 'groq' } as ObserverRequestLike);
  assert.equal(result.ok, false); if (!result.ok) assert.match(result.error, /Groq quota or rate limit reached \(429\)/);
  assert.equal(calls.length, 1, 'no automatic retry');
  assert.equal(fakes.writes.length, 0);
});
test('rejected key (401) asks the user to fix the key; empty and truncated responses never offer an edit', async () => {
  reset(); reply = () => new Response('{"error":{"message":"Invalid API Key"}}', { status: 401 });
  let result = await client().ask({ ...(await editRequest()), provider: 'groq' } as ObserverRequestLike);
  assert.equal(result.ok, false); if (!result.ok) assert.match(result.error, /Your Groq API key was rejected/);
  reply = () => groqReply('', 'stop');
  result = await client().ask({ ...(await editRequest()), provider: 'groq' } as ObserverRequestLike);
  assert.equal(result.ok, false); if (!result.ok) assert.match(result.error, /empty response/);
  // Reasoning consumed the limit: empty content with finish_reason=length.
  reply = () => groqReply('', 'length');
  result = await client().ask({ ...(await editRequest()), provider: 'groq' } as ObserverRequestLike);
  assert.equal(result.ok, false); if (!result.ok) assert.match(result.error, /output limit/);
  // A syntactically complete edit that was cut off must still not be offered.
  reply = () => groqReply({ explanation: 'x', snippet: '', reason: 'r', edit: editFor() }, 'length');
  result = await client().ask({ ...(await editRequest()), provider: 'groq' } as ObserverRequestLike);
  assert.equal(result.ok, false); if (!result.ok) assert.match(result.error, /output limit/);
  // Malformed JSON and an out-of-range edit are rejected by the existing parsers.
  reply = () => groqReply('not json');
  result = await client().ask({ ...(await editRequest()), provider: 'groq' } as ObserverRequestLike);
  assert.equal(result.ok, false);
  reply = () => groqReply({ explanation: 'x', snippet: '', reason: 'r', edit: { ...editFor(), originalContentHash: 'f'.repeat(64) } });
  result = await client().ask({ ...(await editRequest()), provider: 'groq' } as ObserverRequestLike);
  assert.equal(result.ok, false);
});
test('missing key: no environment key and no saved key stops before any provider call', async () => {
  reset(); reply = () => { throw new Error('provider must not be called'); };
  const result = await client(suggestNoKey).ask({ ...(await explainRequest()), provider: 'groq' } as ObserverRequestLike);
  assert.equal(result.ok, false); if (!result.ok) assert.match(result.error, /No API key saved for this provider yet/);
  assert.equal(calls.length, 0);
  const plan = await post(multiNoKey, '/api/multi-file-change', { ...(await planRequest()), phase: 'plan' });
  assert.equal(plan.status, 400); assert.equal(calls.length, 0);
  const doc = await post(docNoKey, '/api/documentation-update', { provider: 'groq', storeHistory: false });
  assert.ok(doc.status >= 400); assert.equal(calls.length, 0);
});
test('key precedence follows the existing convention: a saved user key wins, otherwise the server environment key', async () => {
  reset(); reply = () => groqReply(rows[0].payload);
  fakes.savedKeys.set('groq', encrypt('groq-user-saved-key'));
  assert.equal((await client().ask({ ...(await explainRequest()), provider: 'groq' } as ObserverRequestLike)).ok, true);
  assert.equal(calls[0].headers.Authorization, 'Bearer groq-user-saved-key');
  fakes.savedKeys.clear(); calls.length = 0;
  assert.equal((await client().ask({ ...(await explainRequest()), provider: 'groq' } as ObserverRequestLike)).ok, true);
  assert.equal(calls[0].headers.Authorization, 'Bearer groq-env-mock-key');
});
test('only the configured Groq model is accepted; other providers\' models are rejected for Groq', async () => {
  reset(); reply = () => groqReply(rows[0].payload);
  const result = await client().ask({ ...(await explainRequest()), provider: 'groq', model: 'gpt-4o-mini' } as ObserverRequestLike);
  assert.equal(result.ok, false); assert.equal(calls.length, 0);
  assert.equal((await client().ask({ ...(await explainRequest()), provider: 'groq', model: GROQ_MODEL } as ObserverRequestLike)).ok, true);
  assert.equal(calls[0].body.model, GROQ_MODEL);
});
test('history enabled: Groq history rows are written, and a history outage does not discard the answer', async () => {
  reset(); reply = () => groqReply(rows[3].payload);
  fakes.historyError = true;
  const result = await client().ask({ ...(await editRequest()), provider: 'groq' } as ObserverRequestLike);
  assert.equal(result.ok, true);
  if (result.ok) assert.match(String(result.value.suggestion.historyWarning), /not saved to history/);
  assert.equal(fakes.writes.filter((write) => write.table === 'suggestions' && write.row.provider === 'groq').length, 1);
});

// ── Settings: saved provider selection, availability, key storage ────────────────────────────────────────────────
const settings = (provider: string, model: string) => ({ preferredProvider: provider, preferredModel: model, observerEnabled: true, defaultObserverAction: 'explain', showContextPreview: true, includeDiagnostics: true, includeTerminalError: false, maximumContextChars: 20000, confirmCompleteFile: true, storeSuggestionHistory: true });
const put = (route: { PUT: (request: Request) => Promise<Response> }, body: unknown, path = '/api/desktop-settings') => route.PUT(new Request(`http://localhost:3000${path}`, { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer desktop-token' }, body: JSON.stringify(body) }));
test('saved provider selection: Groq persists and reloads; wrong pairings are rejected; existing providers unchanged', async () => {
  reset();
  let response = await put(settingsRoute, { settings: settings('groq', GROQ_MODEL) });
  assert.equal(response.status, 200);
  response = await settingsRoute.GET(new Request('http://localhost:3000/api/desktop-settings', { headers: { authorization: 'Bearer desktop-token' } }));
  const saved = await response.json() as { settings: { preferredProvider: string; preferredModel: string } };
  assert.deepEqual([saved.settings.preferredProvider, saved.settings.preferredModel], ['groq', GROQ_MODEL]);
  assert.equal((await put(settingsRoute, { settings: settings('groq', 'gpt-4o-mini') })).status, 400);
  assert.equal((await put(settingsRoute, { settings: settings('openai', GROQ_MODEL) })).status, 400);
  for (const [provider, model] of [['gemini', 'gemini-3.5-flash'], ['openai', 'gpt-4o-mini'], ['deepseek', 'deepseek-chat'], ['anthropic', 'claude-haiku-4-5-20251001'], ['demo', 'demo-local']]) assert.equal((await put(settingsRoute, { settings: settings(provider, model) })).status, 200, provider);
  // The desktop side agrees on the same pairs.
  assert.deepEqual(PROVIDER_MODELS.groq, [GROQ_MODEL]);
});
test('provider availability reports Groq from GROQ_API_KEY or a saved user key, never the key itself', async () => {
  reset();
  const list = async () => ((await (await providersRoute.GET(new Request('http://localhost:3000/api/desktop-settings/providers', { headers: { authorization: 'Bearer desktop-token' } }))).json()) as { providers: { provider: string; label: string; models: string[]; available: boolean; systemProvided: boolean; userKeyConfigured: boolean }[] }).providers;
  let groq = (await list()).find((p) => p.provider === 'groq')!;
  assert.deepEqual([groq.label, groq.models, groq.available, groq.systemProvided], ['Groq', [GROQ_MODEL], true, true]);
  assert.equal(JSON.stringify(await list()).includes('mock-key'), false);
  assert.equal(OBSERVER_PROVIDER_LABELS.groq, 'Groq'); assert.ok(OBSERVER_PROVIDERS.includes('groq'));
  fakes.savedKeys.set('groq', 'x');
  groq = (await list()).find((p) => p.provider === 'groq')!; assert.equal(groq.userKeyConfigured, true);
});
test('Settings key storage: Groq key is verified against Groq\'s model list and stored encrypted', async () => {
  reset(); reply = (call) => { assert.equal(call.method, 'GET'); return Response.json({ data: [] }); };
  const response = await keysRoute.PUT(new Request('http://localhost:3000/api/keys/groq', { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer desktop-token' }, body: JSON.stringify({ apiKey: 'gsk-user-typed-secret', verify: true }) }), { params: Promise.resolve({ provider: 'groq' }) });
  assert.equal(response.status, 200);
  assert.equal(calls[0].url, 'https://api.groq.com/openai/v1/models'); assert.equal(calls[0].headers.Authorization, 'Bearer gsk-user-typed-secret');
  const stored = fakes.writes.find((write) => write.table === 'api_keys')!;
  assert.equal(stored.row.provider, 'groq'); assert.notEqual(stored.row.encrypted_key, 'gsk-user-typed-secret');
  reply = () => new Response('{}', { status: 401 });
  const rejected = await keysRoute.PUT(new Request('http://localhost:3000/api/keys/groq', { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer desktop-token' }, body: JSON.stringify({ apiKey: 'bad', verify: true }) }), { params: Promise.resolve({ provider: 'groq' }) });
  assert.equal(rejected.status, 400);
});

// ── budgets and tables ───────────────────────────────────────────────────────────────────────────────────────────
test('budget tables: Groq model, ceilings and Explain capacity are configured consistently', () => {
  assert.equal(OBSERVER_MODELS.groq.model, GROQ_MODEL); assert.equal(OBSERVER_MODELS.groq.outputTokens, 8192);
  assert.equal(EXPLAIN_MODELS.groq.model, GROQ_MODEL); assert.equal(EXPLAIN_MODELS.groq.output, 32768); assert.equal(EXPLAIN_MODELS.groq.context, 131072);
  assert.equal(GROQ_BASE_URL, 'https://api.groq.com/openai/v1');
});

// ── regression: existing providers keep their exact request shape ────────────────────────────────────────────────
test('existing providers are unchanged: OpenAI and DeepSeek endpoints, models, token parameters and no reasoning_effort', async () => {
  reset(); reply = () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(rows[0].payload) } }] });
  for (const [provider, host, model, tokenKey] of [['openai', 'https://api.openai.com/v1/chat/completions', 'gpt-4o-mini', 'max_completion_tokens'], ['deepseek', 'https://api.deepseek.com/chat/completions', 'deepseek-chat', 'max_tokens']] as const) {
    calls.length = 0;
    // DeepSeek is intentionally blocked for Manual Explain, so exercise the shared adapter with an editable mode.
    const request = provider === 'openai' ? await explainRequest() : await editRequest();
    reply = () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(provider === 'openai' ? rows[0].payload : rows[3].payload) } }] });
    const result = await client().ask({ ...request, provider } as ObserverRequestLike);
    assert.equal(result.ok, true, result.ok ? '' : result.error);
    assert.equal(calls[0].url, host); assert.equal(calls[0].body.model, model);
    assert.equal('reasoning_effort' in calls[0].body, false);
    if (provider === 'openai') assert.equal(calls[0].body.max_completion_tokens, 6000);
    else assert.equal(tokenKey in calls[0].body, false, 'DeepSeek edit modes keep their existing (unbudgeted) request');
    assert.equal(calls[0].headers.Authorization, `Bearer ${provider}-env-mock-key`);
  }
});
test('helper behavior: Groq limits never exceed the shared ceilings and incomplete completions raise ProviderError', () => {
  const explain = { fileName: 'a', kind: 'code', content: '', context: { mode: 'explain' } } as never;
  assert.equal(providers.groqCompletionLimit(explain), 6000);
  assert.equal(providers.groqCompletionLimit({ ...(explain as object), context: { mode: 'continue_code' } } as never), 8192);
  assert.throws(() => providers.assertCompleteChatCompletion('Groq', { message: { content: '{}' }, finish_reason: 'length' }), ProviderError);
  assert.throws(() => providers.assertCompleteChatCompletion('Groq', { message: { content: '  ' }, finish_reason: 'stop' }), /empty response/);
  assert.throws(() => providers.assertCompleteChatCompletion('Groq', undefined), /empty response/);
  providers.assertCompleteChatCompletion('Groq', { message: { content: '{}' }, finish_reason: 'stop' });
  assert.equal(typeof getSuggestion, 'function'); assert.equal(typeof getProviderStructuredJson, 'function'); assert.equal(typeof MultiFileApiClient, 'function');
});

// ── Live and automatic failed-run explanations capture the provider when switched on (off → Groq → on) ───────────
const { LiveObserverController } = await import('../apps/desktop/src/main/live-observer.ts');
const { AutomaticRunController } = await import('../apps/desktop/src/main/automatic-run.ts');
const { AUTOMATIC_RUN_CONFIG } = await import('../apps/desktop/src/shared/automatic-run.ts');
test('Live Observer captures the provider when enabled: off → select Groq → on sends Groq; an enabled session keeps its provider', async () => {
  let now = 0; const providersSeen: string[] = [];
  const controller = new LiveObserverController({ now: () => now, policy: async () => livePolicy as never, publish: () => {},
    ask: async (request) => { providersSeen.push(request.provider); return { ok: true, value: { provider: request.provider, suggestion: { explanation: 'NO_SUGGESTION', snippet: '', reason: '' } } } as never; } });
  const activity = () => controller.observeActivity({ relativePath: 'main.py', focused: true, blocked: false });
  controller.configure(true, 'gemini'); activity(); controller.edit(liveEdit as never); now = 2500; activity(); await controller.tick();
  assert.deepEqual(providersSeen, ['gemini']);
  controller.configure(false, 'gemini'); // user turns Live off, picks Groq in the dropdown, turns it back on
  controller.configure(true, 'groq'); activity(); controller.edit({ ...liveEdit, previousContent: liveEdit.content, content: liveEdit.content + 'if n % divisor == 0:' } as never); now = 6000; activity(); await controller.tick();
  assert.deepEqual(providersSeen, ['gemini', 'groq']);
});
test('automatic failed-run explanations capture the provider when enabled: off → select Groq → on sends Groq with history disabled', async () => {
  let now = 100_000; let current = 'value = 0\nprint(1 / value)\n'; const requests: Record<string, unknown>[] = [];
  const snapshot = () => ({ runId: randomUUID(), relativePath: 'main.py', language: 'python', content: 'value = 0\nprint(1 / value)\n' });
  const failure = (source: ReturnType<typeof snapshot>) => ({ runId: source.runId, status: 'failed', exitCode: 1, durationMs: 10, diagnostics: [{ relativePath: source.relativePath, line: 2, column: 1, message: 'ZeroDivisionError: division by zero', source: source.language }] });
  const controller = new AutomaticRunController({ now: () => now, readCurrent: async () => current, policy: async () => ({ enabled: true, exclusions: [], maximumCharacters: 9000 }),
    ask: async (request) => { requests.push(request as never); return { ok: true, value: { provider: request.provider, suggestion: { explanation: 'What happened: division by zero.', snippet: '', reason: 'Auto' } } } as never; }, publish: () => {} } as never);
  const stderr = 'ZeroDivisionError: division by zero';
  const run = async (content: string) => { current = content; const source = { ...snapshot(), content }; controller.runStarted(source as never); controller.runCompleted(failure(source) as never, stderr); const activity = () => controller.observeActivity({ relativePath: 'main.py', focused: true, dirty: false, blocked: false }); activity(); now += AUTOMATIC_RUN_CONFIG.pauseMs; activity(); await controller.tick(); };
  controller.configure(true, 'gemini'); await run('value = 0\nprint(1 / value)\n');
  now += AUTOMATIC_RUN_CONFIG.cooldownMs; // the existing per-request cooldown still applies after switching provider
  controller.configure(false, 'gemini'); controller.configure(true, 'groq'); await run('value = 0\nprint(2 / value)\n');
  assert.deepEqual(requests.map((request) => request.provider), ['gemini', 'groq']);
  assert.equal(requests[1].storeHistory, false); assert.equal(requests[1].editBase, undefined);
  assert.equal(controller.getState().provider, 'groq');
});
