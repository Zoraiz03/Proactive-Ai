import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { AutomaticRunController, buildAutomaticRunRequest, type AutomaticRunSnapshot, type AutomaticRunPolicy } from "./automatic-run.ts";
import { AUTOMATIC_RUN_CONFIG, type AutomaticRunState } from "../shared/automatic-run.ts";
import type { ObserverAskResult, ObserverRequest } from "../shared/observer.ts";
import type { RunCompleteEvent } from "../shared/runner.ts";
import type { IpcResult } from "../shared/workspace.ts";
import { ObserverApiClient } from "./observer-client.ts";
import { RunSessionController } from "./run-session.ts";
import type { JavaFailureEvidence } from "./java/failure-evidence.ts";

const snapshot = (): AutomaticRunSnapshot => ({ runId: randomUUID(), relativePath: "main.py", language: "python", content: "value = 0\nprint(1 / value)\n" });
const failure = (source: AutomaticRunSnapshot): RunCompleteEvent => ({ runId: source.runId, status: "failed", exitCode: 1, durationMs: 10, diagnostics: [{ relativePath: source.relativePath, line: 2, column: 1, message: "ZeroDivisionError: division by zero", source: source.language }] });
const stderr = "Traceback (most recent call last):\n  File \"/Users/example/project/main.py\", line 2\nZeroDivisionError: division by zero";
const policy: AutomaticRunPolicy = { enabled: true, exclusions: [], maximumCharacters: 9_000 };
const answer: IpcResult<ObserverAskResult> = { ok: true, value: { provider: "demo", suggestion: { explanation: "What happened: division failed. Likely cause: zero divisor. Next step: check value before dividing.", snippet: "", reason: "Auto" } } };

function fixture() {
  let now = 100_000;
  let content = snapshot().content;
  let ask: (request: ObserverRequest, signal: AbortSignal) => Promise<IpcResult<ObserverAskResult>> = async () => answer;
  let getPolicy = async () => policy;
  let activePath = "main.py";
  const calls: ObserverRequest[] = [];
  const signals: AbortSignal[] = [];
  const states: AutomaticRunState[] = [];
  const controller = new AutomaticRunController({
    now: () => now, readCurrent: async () => content,
    policy: () => getPolicy(),
    ask: async (request, signal) => { calls.push(request); signals.push(signal); return ask(request, signal); },
    publish: (state) => states.push(state),
  });
  const activity = (overrides = {}) => controller.observeActivity({ relativePath: activePath, focused: true, dirty: false, blocked: false, ...overrides });
  const queue = (source = snapshot()) => { controller.runStarted(source); controller.runCompleted(failure(source), stderr); activity({ relativePath: source.relativePath }); return source; };
  const advance = (ms: number = AUTOMATIC_RUN_CONFIG.pauseMs) => { now += ms; activity(); };
  return { controller, calls, signals, states, queue, activity, advance, setContent: (value: string) => { content = value; }, setActivePath: (value: string) => { activePath = value; }, setAsk: (value: typeof ask) => { ask = value; }, setPolicy: (value: typeof getPolicy) => { getPolicy = value; } };
}

test("disabled mode never sends; enabling does not replay an old failure", async () => {
  const f = fixture(); f.queue(); f.advance(); await f.controller.tick();
  assert.equal(f.calls.length, 0);
  f.controller.configure(true, "demo"); await f.controller.tick(); assert.equal(f.calls.length, 0);
});

test("a failed controlled run automatically explains after a pause without a click", async () => {
  const f = fixture(); f.controller.configure(true, "demo"); f.queue();
  await f.controller.tick(); assert.equal(f.calls.length, 0);
  f.advance(); await f.controller.tick();
  assert.equal(f.calls.length, 1); assert.equal(f.controller.getState().status, "ready");
  assert.equal(f.calls[0].mode, "explain"); assert.equal(f.calls[0].storeHistory, false);
  assert.equal(f.calls[0].editBase, undefined); assert.equal(f.calls[0].automaticRun?.trigger, "failed_run");
  assert.match(f.controller.getState().reason!, /main.py:2/);
});

test("successful, stopped, missing-runtime and unlocated failures do not send", async () => {
  for (const override of [{ status: "succeeded", exitCode: 0 }, { status: "stopped", exitCode: null }, { exitCode: null }, { diagnostics: [] }] as Partial<RunCompleteEvent>[]) {
    const f = fixture(); f.controller.configure(true, "demo"); const s = snapshot();
    f.controller.runStarted(s); f.controller.runCompleted({ ...failure(s), ...override }, stderr); f.advance(); await f.controller.tick(); assert.equal(f.calls.length, 0);
  }
});

test("dirty buffers, changed files and switched tabs invalidate pending explanations", async () => {
  for (const action of [(f: ReturnType<typeof fixture>) => f.activity({ dirty: true }), (f: ReturnType<typeof fixture>) => f.activity({ relativePath: "other.py" }), (f: ReturnType<typeof fixture>) => f.setContent("print('fixed')"), (f: ReturnType<typeof fixture>) => f.controller.invalidateFiles()]) {
    const f = fixture(); f.controller.configure(true, "demo"); f.queue(); action(f); f.advance(); await f.controller.tick(); assert.equal(f.calls.length, 0);
  }
});

test("no request while backgrounded or manual Observer/dialog is busy", async () => {
  for (const options of [{ focused: false }, { blocked: true }]) {
    const f = fixture(); f.controller.configure(true, "demo"); f.queue(); f.advance(); f.activity(options); await f.controller.tick(); assert.equal(f.calls.length, 0);
    f.advance(); await f.controller.tick(); assert.equal(f.calls.length, 1);
  }
});

test("activity is rechecked after asynchronous privacy checks", async () => {
  const f = fixture(); f.controller.configure(true, "demo"); f.queue(); f.advance();
  let release!: (value: AutomaticRunPolicy) => void;
  f.setPolicy(() => new Promise((resolve) => { release = resolve; }));
  const pending = f.controller.tick(); f.activity({ focused: false }); release(policy); await pending;
  assert.equal(f.calls.length, 0);
});

test("dismiss immediately suppresses unchanged failure even after cooldown", async () => {
  const f = fixture(); f.controller.configure(true, "demo"); f.queue(); f.controller.dismiss();
  f.advance(AUTOMATIC_RUN_CONFIG.cooldownMs + 1); f.queue(); f.advance(); await f.controller.tick(); assert.equal(f.calls.length, 0);
});

test("shown failures are deduplicated; changed code permits a new explanation", async () => {
  const f = fixture(); f.controller.configure(true, "demo"); f.queue(); f.advance(); await f.controller.tick();
  f.advance(AUTOMATIC_RUN_CONFIG.cooldownMs + 1); f.queue(); f.advance(); await f.controller.tick(); assert.equal(f.calls.length, 1);
  const changed = { ...snapshot(), content: "value = 0\nprint(2 / value)\n" }; f.setContent(changed.content);
  f.queue(changed); f.advance(); await f.controller.tick(); assert.equal(f.calls.length, 2);
});

test("cooldown and hourly cap count attempts, including errors, and survive toggles", async () => {
  const f = fixture(); f.controller.configure(true, "demo"); f.setAsk(async () => ({ ok: false, error: "network" }));
  for (let i = 0; i < AUTOMATIC_RUN_CONFIG.maximumRequestsPerHour + 2; i++) {
    const s = { ...snapshot(), content: `value = 0\nprint(${i} / value)\n` }; f.setContent(s.content);
    f.controller.configure(true, "demo"); f.queue(s); f.advance(); await f.controller.tick(); f.advance(AUTOMATIC_RUN_CONFIG.cooldownMs + 1);
  }
  assert.equal(f.calls.length, AUTOMATIC_RUN_CONFIG.maximumRequestsPerHour);
  const g = fixture(); g.controller.configure(true, "demo"); g.queue(); g.advance(); await g.controller.tick();
  const s = { ...snapshot(), content: "value = 0\nprint(9 / value)\n" }; g.setContent(s.content); g.queue(s); g.advance(); await g.controller.tick(); assert.equal(g.calls.length, 1);
});

test("disable, edit, dismiss and reset abort requests and reject late responses", async () => {
  for (const invalidate of [(f: ReturnType<typeof fixture>) => f.controller.configure(false, "demo"), (f: ReturnType<typeof fixture>) => f.activity({ dirty: true }), (f: ReturnType<typeof fixture>) => f.controller.dismiss(), (f: ReturnType<typeof fixture>) => f.controller.reset()]) {
    const f = fixture(); let release!: (value: IpcResult<ObserverAskResult>) => void;
    f.setAsk(() => new Promise((resolve) => { release = resolve; })); f.controller.configure(true, "demo"); f.queue(); f.advance();
    const pending = f.controller.tick(); await new Promise((resolve) => setImmediate(resolve));
    assert.equal(f.calls.length, 1); invalidate(f); assert.equal(f.signals[0].aborted, true); release(answer); await pending;
    assert.notEqual(f.controller.getState().status, "ready"); assert.equal(f.controller.getState().explanation, undefined);
  }
});

test("disk changes during a request reject its result even without a watcher event", async () => {
  const f = fixture(); f.setAsk(async () => { f.setContent("print('changed')"); return answer; });
  f.controller.configure(true, "demo"); f.queue(); f.advance(); await f.controller.tick(); assert.notEqual(f.controller.getState().status, "ready");
});

test("errors are not automatically retried", async () => {
  const f = fixture(); f.setAsk(async () => { throw new Error("network down"); }); f.controller.configure(true, "demo"); f.queue(); f.advance(); await f.controller.tick();
  f.advance(AUTOMATIC_RUN_CONFIG.cooldownMs + 1); f.queue(); f.advance(); await f.controller.tick(); assert.equal(f.calls.length, 1);
});

test("missing, expired, disabled and excluded context stays local", async () => {
  const f = fixture(); f.controller.configure(true, "demo"); f.queue(); f.advance(AUTOMATIC_RUN_CONFIG.maximumAgeMs + 1); await f.controller.tick(); assert.equal(f.calls.length, 0);
  for (const p of [{ ...policy, enabled: false }, { ...policy, exclusions: ["main.py"] }, { ...policy, maximumCharacters: 10 }]) {
    const g = fixture(); g.setPolicy(async () => p); g.controller.configure(true, "demo"); g.queue(); g.advance(); await g.controller.tick(); assert.equal(g.calls.length, 0);
  }
});

test("context builder uses bounded error and correct line range, not unrelated files", () => {
  const s = { ...snapshot(), content: Array.from({ length: 100 }, (_, i) => `value${i} = ${i}`).join("\n") };
  const request = buildAutomaticRunRequest({ snapshot: s, line: 50, error: stderr }, "demo", policy)!;
  assert.ok(request); assert.equal(request.contextPackage?.items.length, 3);
  const code = request.contextPackage!.items.find((item) => item.type === "nearby_code")!;
  assert.equal(code.source.lineStart, 38); assert.equal(code.source.lineEnd, 62);
  assert.doesNotMatch(JSON.stringify(request), /\/Users\/example/);
  assert.equal(request.contextPackage?.limits.maximumRelatedFiles, 0);
});

test("secret, oversized, unsupported, generated and traversal context is refused", () => {
  for (const s of [
    { ...snapshot(), content: 'api_key = "test-super-secret-123456"\nprint(1)' },
    { ...snapshot(), content: "x".repeat(7000) + "\nprint(1)" },
    { ...snapshot(), relativePath: "main.c" },
    { ...snapshot(), relativePath: "../main.py" },
    { ...snapshot(), relativePath: "node_modules/main.py" },
  ]) assert.equal(buildAutomaticRunRequest({ snapshot: s, line: 2, error: stderr }, "demo", policy), null);
  assert.equal(buildAutomaticRunRequest({ snapshot: snapshot(), line: 2, error: 'password = "test-secret-value-123456"' }, "demo", policy), null);
});

test("potential secrets before the retained stderr tail are still detected", async () => {
  const f = fixture(); f.controller.configure(true, "demo"); const s = snapshot(); f.controller.runStarted(s);
  f.controller.runCompleted(failure(s), 'password = "test-secret-value-123456"\n' + "x".repeat(3000) + stderr);
  f.advance(); await f.controller.tick(); assert.equal(f.calls.length, 0);
});

test("Observer API cancellation reaches fetch and pre-aborted requests do not send", async () => {
  let calls = 0; let aborted = false;
  const client = new ObserverApiClient("http://localhost:3000", async () => "test-token", async (_url, init) => {
    calls++; return new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => { aborted = true; reject(new DOMException("cancelled", "AbortError")); }, { once: true }));
  });
  const request = buildAutomaticRunRequest({ snapshot: snapshot(), line: 2, error: stderr }, "demo", policy)!;
  const first = new AbortController(); first.abort(); await client.ask(request, first.signal); assert.equal(calls, 0);
  const second = new AbortController(); const pending = client.ask(request, second.signal); await new Promise((resolve) => setImmediate(resolve)); second.abort(); await pending;
  assert.equal(aborted, true); assert.equal(calls, 1);
});

test("real Node runner emits main-only source evidence and a failed completion", async () => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), "proactive-auto-run-")));
  let captured: AutomaticRunSnapshot | undefined;
  let evidence: RunCompleteEvent | undefined;
  let errorText = "";
  let done!: () => void;
  const complete = new Promise<void>((resolve) => { done = resolve; });
  const runner = new RunSessionController({ output: () => undefined, complete: () => done(), startedEvidence: (_id, value) => { captured = value; }, completedEvidence: (_id, event, error) => { evidence = event; errorText = error; } });
  try {
    await writeFile(join(directory, "fail.js"), 'throw new Error("test failure");\n');
    runner.setWorkspace(directory, 1);
    const result = await runner.start(1, { runId: randomUUID(), relativePath: "fail.js" }); assert.equal(result.ok, true);
    await complete;
    assert.equal(captured?.relativePath, "fail.js"); assert.match(captured!.content, /test failure/);
    assert.equal(evidence?.status, "failed"); assert.match(errorText, /test failure/);
    assert.equal(evidence?.diagnostics[0].relativePath, "fail.js");
  } finally { runner.dispose(); await rm(directory, { recursive: true, force: true }); }
});

test("real Python failure has a usable source location", async (t) => {
  const python = process.platform === "win32" ? "python" : "python3";
  if (spawnSync(python, ["--version"]).status !== 0) { t.skip("Python runtime is not installed on this test host"); return; }
  const directory = await realpath(await mkdtemp(join(tmpdir(), "proactive-auto-python-")));
  let evidence: RunCompleteEvent | undefined;
  let done!: () => void;
  const complete = new Promise<void>((resolve) => { done = resolve; });
  const runner = new RunSessionController({ output: () => undefined, complete: () => done(), completedEvidence: (_id, event) => { evidence = event; } });
  try {
    await writeFile(join(directory, "fail.py"), "divisor = 0\nprint(10 / divisor)\n");
    runner.setWorkspace(directory, 1);
    const started = await runner.start(1, { runId: randomUUID(), relativePath: "fail.py" }); assert.equal(started.ok, true);
    await complete;
    assert.equal(evidence?.status, "failed");
    assert.equal(evidence?.diagnostics[0].relativePath, "fail.py");
    assert.equal(evidence?.diagnostics[0].line, 2);
  } finally { runner.dispose(); await rm(directory, { recursive: true, force: true }); }
});

// ── Java ─────────────────────────────────────────────────────────────────────

const APP_JAVA = "package demo;\npublic class App {\n  public static void main(String[] a) { new Helper().go(); }\n}\n";
const HELPER_JAVA = "package demo;\npublic class Helper {\n  void go() {\n    int count = 0;\n    String label = count;\n  }\n}\n";
const javaRun = (): AutomaticRunSnapshot => ({ runId: randomUUID(), relativePath: "src/demo/App.java", language: "java", content: APP_JAVA });
const javaFail = (source: AutomaticRunSnapshot, status: RunCompleteEvent["status"] = "failed", exitCode: number | null = 1): RunCompleteEvent =>
  ({ runId: source.runId, status, exitCode, durationMs: 5, diagnostics: [] });
const compileEvidence: JavaFailureEvidence = {
  kind: "compile", relativePath: "src/demo/Helper.java", line: 5, message: "incompatible types: int cannot be converted to String", content: HELPER_JAVA,
  text: "javac compilation error. The program was not run.\nsrc/demo/Helper.java:5: error: incompatible types: int cannot be converted to String\n    String label = count;\n                   ^",
};
const runtimeEvidence: JavaFailureEvidence = {
  kind: "runtime", relativePath: "src/demo/Helper.java", line: 4, message: "java.lang.ArithmeticException: / by zero", content: HELPER_JAVA,
  text: "Java uncaught exception. The program compiled and ran, then failed.\nException in thread \"main\" java.lang.ArithmeticException: / by zero\n\tat demo.Helper.go(Helper.java:4)\n\tat demo.App.main(App.java:3)",
};

test("a Java compile error in another file sends one request about that file, gated on the file that was run", async () => {
  const f = fixture(); f.controller.configure(true, "demo"); f.setActivePath("src/demo/App.java"); f.setContent(HELPER_JAVA);
  const run = javaRun();
  f.controller.runStarted(run);
  f.controller.runCompleted(javaFail(run), "javac output", compileEvidence);
  // The same run reporting again (for example a process exit after the diagnostic) cannot queue a second request.
  f.controller.runCompleted(javaFail(run), "", undefined);
  f.advance(); await f.controller.tick();
  assert.equal(f.calls.length, 1);
  const request = f.calls[0];
  assert.equal(request.language, "java");
  assert.equal(request.contextPackage!.activeFile.relativePath, "src/demo/Helper.java");
  const error = request.contextPackage!.items.find((item) => item.type === "controlled_run_error")!;
  assert.match(error.content, /^javac compilation error\. The program was not run\.\nsrc\/demo\/Helper\.java:5: error: incompatible types/);
  assert.doesNotMatch(error.content, /local path|runtime exception/i);
  assert.equal(error.source.relativePath, "src/demo/Helper.java");
  assert.equal(error.source.lineStart, 5);
  assert.match(request.contextPackage!.items.find((item) => item.type === "nearby_code")!.content, /String label = count;/);
  assert.equal(f.states.at(-1)!.status, "ready");
  assert.match(f.states.at(-1)!.reason!, /^Compiling your latest Java run failed at src\/demo\/Helper\.java:5/);
  for (let i = 0; i < 3; i += 1) { f.advance(70_000); await f.controller.tick(); }
  assert.equal(f.calls.length, 1, "still one request for this run");
});

test("switching to another file before the pause cancels a Java explanation", async () => {
  const f = fixture(); f.controller.configure(true, "demo"); f.setActivePath("src/demo/App.java"); f.setContent(HELPER_JAVA);
  const run = javaRun(); f.controller.runStarted(run); f.controller.runCompleted(javaFail(run), "", compileEvidence);
  f.setActivePath("src/demo/Helper.java"); f.activity();
  f.advance(); await f.controller.tick();
  assert.equal(f.calls.length, 0);
});

test("a Java exception sends one request with its stack, and nothing typed or printed by the program", async () => {
  const f = fixture(); f.controller.configure(true, "demo"); f.setActivePath("src/demo/App.java"); f.setContent(HELPER_JAVA);
  const run = javaRun(); f.controller.runStarted(run); f.controller.runCompleted(javaFail(run), "", runtimeEvidence);
  f.advance(); await f.controller.tick();
  assert.equal(f.calls.length, 1);
  const error = f.calls[0].contextPackage!.items.find((item) => item.type === "controlled_run_error")!;
  assert.match(error.content, /ArithmeticException: \/ by zero\n\tat demo\.Helper\.go\(Helper\.java:4\)/);
  assert.match(f.states.at(-1)!.reason!, /^Your latest java run failed at src\/demo\/Helper\.java:4/);
});

test("with Auto-explain off a Java failure sends nothing, and enabling later does not replay it", async () => {
  const f = fixture(); f.setActivePath("src/demo/App.java"); f.setContent(HELPER_JAVA);
  const run = javaRun(); f.controller.runStarted(run); f.controller.runCompleted(javaFail(run), "", compileEvidence);
  f.advance(); await f.controller.tick();
  f.controller.configure(true, "demo"); f.advance(); await f.controller.tick();
  assert.equal(f.calls.length, 0);
  // A run that began before the switch was turned on is not explained either: it affects future runs only.
  const early = javaRun(); f.controller.configure(false, "demo"); f.controller.runStarted(early);
  f.controller.configure(true, "demo"); f.controller.runCompleted(javaFail(early), "", compileEvidence);
  f.advance(); await f.controller.tick();
  assert.equal(f.calls.length, 0);
});

test("successful, stopped and evidence-free Java runs send nothing", async () => {
  const f = fixture(); f.controller.configure(true, "demo"); f.setActivePath("src/demo/App.java"); f.setContent(HELPER_JAVA);
  for (const event of [javaFail(javaRun(), "succeeded", 0), javaFail(javaRun(), "stopped", null)]) {
    const run = { ...javaRun(), runId: event.runId }; f.controller.runStarted(run); f.controller.runCompleted(event, "", undefined);
    f.advance(); await f.controller.tick();
  }
  // A nonzero exit with nothing to point at follows the existing policy and says why.
  const bare = javaRun(); f.controller.runStarted(bare); f.controller.runCompleted(javaFail(bare, "failed", 3), "", undefined);
  f.advance(); await f.controller.tick();
  assert.equal(f.calls.length, 0);
  assert.match(f.states.at(-1)!.message, /No reliable source location/);
});

test("a session authorised before Java was included needs fresh consent for Java", async () => {
  const f = fixture(); f.controller.configure(true, "demo", ["python", "javascript"]); f.setActivePath("src/demo/App.java"); f.setContent(HELPER_JAVA);
  const run = javaRun(); f.controller.runStarted(run); f.controller.runCompleted(javaFail(run), "", compileEvidence);
  f.advance(); await f.controller.tick();
  assert.equal(f.calls.length, 0);
  assert.match(f.states.at(-1)!.message, /turned on before Java runs were included/);
  f.setContent("value = 0\nprint(1 / value)\n"); f.setActivePath("main.py");
  f.controller.runStarted(snapshot()); // Python keeps working under the old wording.
  assert.equal(f.states.at(-1)!.status, "armed");
});

test("Java secrets and excluded files fail closed", () => {
  const candidate = { snapshot: { runId: randomUUID(), relativePath: "src/demo/Helper.java", language: "java" as const, content: HELPER_JAVA }, line: 5, error: compileEvidence.text };
  assert.ok(buildAutomaticRunRequest(candidate, "demo", policy));
  const masked = buildAutomaticRunRequest({ ...candidate, error: `${compileEvidence.text}\nat /Users/someone/project/App.java:3 (file:///C:/work/App.java)` }, "demo", policy)!
    .contextPackage!.items.find((item) => item.type === "controlled_run_error")!.content;
  assert.match(masked, /src\/demo\/Helper\.java:5: error/, "a workspace-relative path keeps its file name");
  assert.doesNotMatch(masked, /someone|C:\/work/);
  assert.match(masked, /\[local path\]/);
  assert.equal(buildAutomaticRunRequest(candidate, "demo", { ...policy, exclusions: ["src/demo/*"] }), null);
  assert.equal(buildAutomaticRunRequest({ ...candidate, snapshot: { ...candidate.snapshot, content: HELPER_JAVA + 'String key = "sk-live-abcdefghijklmnop123456";\n' } }, "demo", policy), null);
});
