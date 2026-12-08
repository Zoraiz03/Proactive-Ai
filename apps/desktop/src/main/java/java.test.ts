// Unit tests for the Java layout rules, plus integration tests that use the machine's real JDK,
// pseudo-terminal and (if `npm run fetch:jdtls` has been run) the real language server.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { detectJdks, javaMajorVersion } from "./jdk.ts";
import { fileNotice, languageServerSourceRoots, parsePackageName, planJavaRun, scanJavaProject, sourceRootFor } from "./project.ts";
import { javacArgumentFile, parseJavacDiagnostics, parseJavaStackTrace, stripAnsi } from "./build.ts";
import { JavaLanguageService } from "./language-server.ts";
import { RunSessionController } from "../run-session.ts";
import type { JavaDiagnosticsEvent, JavaStatus } from "../../shared/java";
import type { RunCompleteEvent, RunOutputEvent } from "../../shared/runner";

const jdks = await detectJdks(25);
const created: string[] = [];
after(async () => { for (const path of created) await rm(path, { recursive: true, force: true }); });

async function workspace(files: Record<string, string>): Promise<string> {
  const base = await realpath(await mkdtemp(join(tmpdir(), "java test ")));
  created.push(base);
  const root = join(base, "my java project");
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

const PEN = `package demo;

public class Pen {
    /** The ink colour. */
    public String color() {
        return "blue";
    }
}
`;
const APP = `package demo;

public class App {
    public static void main(String[] args) {
        Pen pen = new Pen();
        System.out.println("ink=" + pen.color());
    }
}
`;

test("reads package declarations and derives source roots", () => {
  assert.equal(parsePackageName("// package no;\n/* package nope; */\npackage a . b;\nclass A {}"), "a.b");
  assert.equal(parsePackageName('class A { String s = "package x;"; }'), "");
  assert.equal(sourceRootFor("src/demo/App.java", "demo"), "src");
  assert.equal(sourceRootFor("demo/App.java", "demo"), "");
  assert.equal(sourceRootFor("App.java", ""), "");
  assert.equal(sourceRootFor("src/App.java", "demo"), null);
  assert.equal(sourceRootFor("src/otherdemo/App.java", "demo"), null);
  assert.equal(javaMajorVersion("1.8.0_402"), 8);
  assert.equal(javaMajorVersion("26.0.2.1"), 26);
});

test("plans a run with the fully qualified class and only the entry's source root", async () => {
  const root = await workspace({ "src/demo/App.java": APP, "src/demo/Pen.java": PEN, "Scratch.java": "class Scratch {}", "src/demo/Wrong.java": "package other; class Wrong {}" });
  const scan = await scanJavaProject(root);
  const plan = planJavaRun(scan, "src/demo/App.java");
  assert.ok(plan.ok);
  assert.equal(plan.mainClass, "demo.App");
  assert.equal(plan.sourceRoot, "src");
  assert.deepEqual(plan.files, ["src/demo/App.java", "src/demo/Pen.java"]);
  assert.match(plan.warnings[0], /Wrong\.java/);
  assert.deepEqual(languageServerSourceRoots(scan), ["src"]);
  const wrong = planJavaRun(scan, "src/demo/Wrong.java");
  assert.ok(!wrong.ok && /not in a other\/ folder/.test(wrong.error));
});

test("reports Maven and Gradle projects as unsupported", async () => {
  for (const [file, tool] of [["pom.xml", "Maven"], ["build.gradle.kts", "Gradle"]]) {
    const root = await workspace({ [file]: "", "src/main/java/demo/App.java": APP });
    const scan = await scanJavaProject(root);
    const plan = planJavaRun(scan, "src/main/java/demo/App.java");
    assert.ok(!plan.ok && plan.error.startsWith(`${tool} project detected`));
    assert.match(fileNotice("src/main/java/demo/App.java", APP, scan.buildFiles)!, /not supported yet/);
  }
});

test("quotes javac arguments and parses compiler and runtime locations", () => {
  const file = javacArgumentFile("/tmp/a b", "src", ["src/demo/App.java"], "/tmp/out dir");
  assert.match(file, /"\/tmp\/out dir"/);
  assert.match(file, /"\/tmp\/a b\/src\/demo\/App.java"/);
  const compiler = "/tmp/a b/src/demo/App.java:5: error: incompatible types\n        int x = \"\";\n                ^\n1 error\n";
  assert.deepEqual(parseJavacDiagnostics("/tmp/a b", compiler), [{ relativePath: "src/demo/App.java", line: 5, column: 17, message: "incompatible types", source: "java" }]);
  const trace = 'Exception in thread "main" java.lang.IllegalStateException: boom\n\tat java.base/java.util.Objects.x(Objects.java:1)\n\tat demo.App$Inner.run(App.java:9)\n';
  assert.equal(parseJavaStackTrace("src", ["src/demo/App.java"], trace)[0].line, 9);
  assert.equal(stripAnsi("\u001b[31mred\u001b[0m\r\n\u001b]0;title\u0007"), "red\n");
});

// ── real compiler and pseudo-terminal ────────────────────────────────────────

const pty = (() => {
  try { return createRequire(import.meta.url)("node-pty") as typeof import("node-pty"); } catch { return null; }
})();

function runner(root: string) {
  const output: RunOutputEvent[] = [];
  let done: (event: RunCompleteEvent) => void;
  let completion = new Promise<RunCompleteEvent>((resolve) => { done = resolve; });
  let evidence = 0;
  const controller = new RunSessionController({
    output: (_id, event) => output.push(event),
    complete: (_id, event) => done(event),
    startedEvidence: () => { evidence += 1; },
    completedEvidence: () => { evidence += 1; },
  }, { spawnProgram: ({ command, args, cwd, env }) => pty!.spawn(command, args, { name: "xterm-256color", cols: 80, rows: 24, cwd, env }) });
  controller.setWorkspace(root, 1);
  let counter = 0;
  const start = async (relativePath: string) => {
    output.length = 0;
    completion = new Promise((resolve) => { done = resolve; });
    return controller.start(1, { runId: `abcdefab-0000-0000-0000-${String(++counter).padStart(12, "0")}`, relativePath });
  };
  return { controller, output, start, completion: () => completion, evidence: () => evidence, text: () => output.map((event) => event.data).join("") };
}

const needsJava = { skip: !jdks.project || !pty ? "requires a JDK and node-pty" : false, timeout: 90_000 };

test("compiles several files, runs demo.App, and never runs stale classes after a compile error", needsJava, async () => {
  const root = await workspace({ "src/demo/App.java": APP, "src/demo/Pen.java": PEN });
  const run = runner(root);

  const first = await run.start("src/demo/App.java");
  assert.ok(first.ok, JSON.stringify(first));
  assert.equal((await run.completion()).status, "succeeded");
  assert.match(run.text(), /Running demo\.App/);
  assert.match(run.text(), /ink=blue/);

  await writeFile(join(root, "src/demo/Pen.java"), PEN.replace("blue", "red"));
  await run.start("src/demo/App.java");
  await run.completion();
  assert.match(run.text(), /ink=red/);

  await writeFile(join(root, "src/demo/Pen.java"), PEN.replace('"blue"', "42"));
  await run.start("src/demo/App.java");
  const failed = await run.completion();
  assert.equal(failed.status, "failed");
  assert.match(run.text(), /Compilation failed\. Nothing was run\./);
  assert.doesNotMatch(run.text(), /ink=/);
  assert.equal(failed.diagnostics[0].relativePath, "src/demo/Pen.java");
  assert.equal(run.output.some((event) => event.stream === "terminal"), false);
  assert.equal(run.evidence(), 0);
});

test("passes terminal input to the program and stops a waiting one", needsJava, async () => {
  const root = await workspace({ "demo/Ask.java": `package demo;
public class Ask {
  public static void main(String[] args) {
    var in = new java.util.Scanner(System.in);
    System.out.print("name? ");
    System.out.println("hello " + in.nextLine());
  }
}
` });
  const run = runner(root);
  const waitFor = async (pattern: RegExp) => {
    for (let i = 0; i < 600 && !pattern.test(run.text()); i += 1) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.match(run.text(), pattern);
  };
  const started = await run.start("demo/Ask.java");
  assert.ok(started.ok);
  await waitFor(/name\? /);
  assert.ok(run.controller.input(1, { runId: started.value.runId, data: "Ada\r" }).ok);
  assert.equal((await run.completion()).status, "succeeded");
  assert.match(run.text(), /hello Ada/);

  const second = await run.start("demo/Ask.java");
  assert.ok(second.ok);
  await waitFor(/name\? /);
  assert.ok(run.controller.stop(1, { runId: second.value.runId }).ok);
  assert.equal((await run.completion()).status, "stopped");
});

// ── real language server ─────────────────────────────────────────────────────

const jdtls = join(import.meta.dirname, "../../../vendor/jdtls");

test("language server follows unsaved text for diagnostics, completion, hover and definition", {
  skip: !jdks.server || !existsSync(jdtls) ? "requires JDK 25+ and `npm run fetch:jdtls`" : false,
  timeout: 240_000,
}, async () => {
  const root = await workspace({ "src/demo/App.java": APP, "src/demo/Pen.java": PEN });
  const dataRoot = await mkdtemp(join(tmpdir(), "jdtls data "));
  created.push(dataRoot);
  const statuses: JavaStatus[] = [];
  const latest = new Map<string, JavaDiagnosticsEvent["diagnostics"]>();
  const service = new JavaLanguageService({
    jdtlsHome: jdtls, dataRoot, minimumServerJava: 25,
    onStatus: (status) => statuses.push(status),
    onDiagnostics: (event) => latest.set(event.relativePath, event.diagnostics),
    log: (message) => console.error(message),
  });
  const until = async (what: string, predicate: () => boolean) => {
    for (let i = 0; i < 1_200 && !predicate(); i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.ok(predicate(), `${what}: ${JSON.stringify({ status: statuses.at(-1), diagnostics: [...latest] })}`);
  };
  const errors = () => (latest.get("src/demo/App.java") ?? []).filter((item) => item.severity === 1);
  try {
    service.setWorkspace(root);
    assert.equal(service.processId, null, "nothing starts until a Java file is opened");
    await service.sync("src/demo/App.java", APP);
    await until("ready", () => statuses.at(-1)?.state === "ready");
    const pid = service.processId!;

    // Unsaved text with a type error, then fixed.
    const broken = APP.replace("Pen pen = new Pen();", "Pen pen = new Pen();\n        int size = pen.color();");
    await service.sync("src/demo/App.java", broken);
    await until("type error", () => errors().some((item) => /cannot convert from String to int/.test(item.message)));
    await service.sync("src/demo/App.java", APP);
    await until("error cleared", () => latest.has("src/demo/App.java") && errors().length === 0);

    const typing = APP.replace('System.out.println("ink=" + pen.color());', "pen.");
    const line = typing.split("\n").findIndex((text) => text.trim() === "pen.");
    const completion = await service.completion({ relativePath: "src/demo/App.java", content: typing, line, character: typing.split("\n")[line].length });
    assert.ok(completion.items.some((item) => item.label.startsWith("color()")), completion.items.map((item) => item.label).join(", "));

    const at = { relativePath: "src/demo/App.java", content: APP, line: 5, character: APP.split("\n")[5].indexOf("color") + 1 };
    assert.match((await service.hover(at))!.contents.join("\n"), /String demo\.Pen\.color\(\)/);
    const definition = await service.definition(at);
    assert.equal(definition[0].relativePath, "src/demo/Pen.java");
    assert.equal(definition[0].range.start.line, 4);

    // Nothing is written into the user's project.
    assert.deepEqual((await readdir(root)).sort(), ["src"]);

    // A crashed server is reported, stays down while typing, and comes back on Restart.
    process.kill(pid, "SIGKILL");
    await until("crash reported", () => statuses.at(-1)?.state === "error");
    assert.match(statuses.at(-1)!.message, /stopped unexpectedly.*Restart/);
    await service.sync("src/demo/App.java", APP);
    assert.equal(service.processId, null);
    await service.restart();
    await until("ready after restart", () => statuses.at(-1)?.state === "ready");
    const restarted = service.processId!;
    assert.notEqual(restarted, pid);

    service.clearWorkspace();
    const alive = () => { try { process.kill(restarted, 0); return true; } catch { return false; } };
    await until("process exits", () => !alive());

    // Closing the window and then quitting must not orphan a server that is still shutting down.
    service.setWorkspace(root);
    await service.sync("src/demo/App.java", APP);
    const closing = service.processId!;
    service.clearWorkspace();
    service.dispose();
    await until("killed on exit", () => { try { process.kill(closing, 0); return false; } catch { return true; } });
  } finally {
    service.dispose();
  }
});

test("explains a missing server or a JDK that is too old to run it", { skip: !jdks.project ? "requires a JDK" : false }, async () => {
  const root = await workspace({ "demo/Pen.java": PEN });
  const startupError = async (jdtlsHome: string, server: boolean) => {
    const statuses: JavaStatus[] = [];
    const service = new JavaLanguageService({
      jdtlsHome, dataRoot: root, minimumServerJava: 25, onStatus: (status) => statuses.push(status), onDiagnostics: () => {},
      detect: async () => ({ project: { ...jdks.project!, major: 17 }, server: server ? jdks.project : null }),
    });
    service.setWorkspace(root);
    await service.sync("demo/Pen.java", PEN);
    assert.equal(service.processId, null);
    assert.equal(statuses.at(-1)?.state, "error");
    return statuses.at(-1)!.message;
  };
  assert.match(await startupError(join(root, "missing"), true), /npm run fetch:jdtls/);
  const fake = await workspace({ "plugins/org.eclipse.equinox.launcher_1.0.jar": "" });
  assert.match(await startupError(fake, false), /needs JDK 25 or newer to run the language server \(found JDK 17\)/);
});
