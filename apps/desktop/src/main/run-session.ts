import { createHash } from "node:crypto";
import { guardedRunArgs } from "./fix-code-run.ts";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, extname, join } from "node:path";
import { detectJdks, JDK_INSTALL_HINT, type JdkSelection } from "./java/jdk.ts";
import { planJavaRun, scanJavaProject, type JavaRunPlan } from "./java/project.ts";
import { compileFailureText, runtimeFailureText, type JavaFailureEvidence } from "./java/failure-evidence.ts";
import { javacArgumentFile, parseJavacDiagnostics, parseJavaStackTrace, stripAnsi } from "./java/build.ts";
import type { PseudoTerminal } from "./terminal-session.ts";
import type {
  RunCompleteEvent,
  RunLanguage,
  RunOutputEvent,
  RunStartRequest,
  RunStarted,
} from "../shared/runner";
import type { IpcResult } from "../shared/workspace";
import { createTerminalEnvironment } from "./terminal-environment.ts";
import { parseTerminalDimensions } from "./terminal-session.ts";
import { parseRunDiagnostics } from "./run-diagnostics.ts";
import { readWorkspaceTextFile, resolveWorkspacePath } from "./workspace-files.ts";
import type { AutomaticRunSnapshot } from "./automatic-run.ts";

const MAX_REQUEST_PATH = 4_096;
const MAX_OUTPUT_CHUNK = 64 * 1024;
const MAX_CAPTURE = 2 * 1024 * 1024;

export type SpawnProgram = (options: { command: string; args: string[]; cwd: string; env: Record<string, string> }) => PseudoTerminal;

export interface RunSessionOptions {
  spawnProgram?: SpawnProgram;
  detectJava?: () => Promise<JdkSelection>;
}

interface JavaRun {
  sourceRoot: string;
  files: string[];
  buildDirectory: string;
  phase: "compiling" | "running";
  terminal?: PseudoTerminal;
}

interface RunCommand {
  language: Exclude<RunLanguage, "java">;
  command: string;
  args: string[];
}

interface ActiveRun {
  sourceHash: string;
  rootPath: string;
  verifiedHash: string;
  runId: string;
  webContentsId: number;
  relativePath: string;
  language: RunLanguage;
  startedAt: number;
  process: { kill: () => unknown };
  java?: JavaRun;
  stdout: string;
  stderr: string;
  stopped: boolean;
}

interface RunSink {
  output: (webContentsId: number, event: RunOutputEvent) => void;
  complete: (webContentsId: number, event: RunCompleteEvent) => void;
  startedEvidence?: (webContentsId: number, snapshot: AutomaticRunSnapshot) => void;
  completedEvidence?: (webContentsId: number, event: RunCompleteEvent, stderr: string, java?: JavaFailureEvidence) => void;
}

export function commandForRunFile(
  platform: NodeJS.Platform,
  absolutePath: string
): RunCommand | { error: string } {
  const extension = extname(absolutePath).toLowerCase();
  if (extension === ".py") {
    return {
      language: "python",
      command: platform === "win32" ? "python" : "python3",
      args: [absolutePath],
    };
  }
  if (extension === ".js" || extension === ".mjs") {
    return { language: "javascript", command: "node", args: [absolutePath] };
  }
  if (extension === ".ts") return { error: "TypeScript runner not configured." };
  return { error: "This file type is not supported by Run Current File." };
}

function appendBounded(current: string, addition: string): string {
  const combined = current + addition;
  return combined.length <= MAX_CAPTURE ? combined : combined.slice(-MAX_CAPTURE);
}

function publicStartError(error: unknown): string {
  if (error instanceof Error && error.message === "TypeScript runner not configured.") {
    return error.message;
  }
  if (error instanceof Error && error.message === "This file type is not supported by Run Current File.") {
    return error.message;
  }
  return "The file could not be started. Check that its runtime is installed and available on PATH.";
}

export class RunSessionController {
  private workspace: { rootPath: string; webContentsId: number } | null = null;
  private active: ActiveRun | null = null;
  private readonly sink: RunSink;

  private readonly options: RunSessionOptions;
  private preparing = false;
  private programSize: { cols: number; rows: number } | null = null;

  constructor(sink: RunSink, options: RunSessionOptions = {}) {
    this.sink = sink;
    this.options = options;
  }

  setWorkspace(rootPath: string, webContentsId: number): void {
    this.stopActive(false);
    this.workspace = { rootPath, webContentsId };
  }

  clearWorkspace(webContentsId?: number): void {
    if (webContentsId !== undefined && this.workspace?.webContentsId !== webContentsId) return;
    this.stopActive(true);
    this.workspace = null;
  }

  async start(webContentsId: number, request: unknown): Promise<IpcResult<RunStarted>> {
    if (!this.workspace || this.workspace.webContentsId !== webContentsId) {
      return { ok: false, error: "Open a workspace before running a file." };
    }
    if (this.active || this.preparing) return { ok: false, error: "A file is already running." };
    if (
      typeof request !== "object" || request === null ||
      typeof (request as RunStartRequest).runId !== "string" ||
      !/^[a-f0-9-]{16,64}$/i.test((request as RunStartRequest).runId) ||
      typeof (request as RunStartRequest).relativePath !== "string" ||
      (request as RunStartRequest).relativePath.length > MAX_REQUEST_PATH
    ) return { ok: false, error: "The run request was rejected." };

    const workspace = this.workspace;
    const rootPath = workspace.rootPath;
    const relativePath = (request as RunStartRequest).relativePath;
    if (extname(relativePath).toLowerCase() === ".java") {
      return this.startJava(webContentsId, request as RunStartRequest);
    }
    try {
      const sourceFile = await readWorkspaceTextFile(rootPath, relativePath);
      const sourceHash = createHash('sha256').update(sourceFile.content).digest('hex');
      const expected = (request as RunStartRequest).expectedContentHash;
      if (expected !== undefined && (!/^[a-f0-9]{64}$/.test(expected) || expected !== sourceHash)) return {ok:false,error:'The saved file differs from the version selected for verification. Review it and try again.'};
      if (!this.workspace || this.workspace.rootPath !== rootPath || this.workspace.webContentsId !== webContentsId) return {ok:false,error:'Workspace changed before running.'};
      const resolved = await resolveWorkspacePath(rootPath, relativePath);
      if(expected && this.workspace !== workspace) return {ok:false,error:"Workspace changed before verification."};
      const command = commandForRunFile(process.platform, resolved.realPath);
      if ("error" in command) throw new Error(command.error);
      const environment: NodeJS.ProcessEnv = {
        ...createTerminalEnvironment(process.env),
        NODE_ENV: process.env.NODE_ENV ?? "development",
      };
      environment.NO_COLOR = "1";
      environment.FORCE_COLOR = "0";
      environment.PYTHONIOENCODING = "utf-8";
      const child = spawn(command.command, expected ? guardedRunArgs(command.language,resolved.realPath,expected) : command.args, {
        cwd: rootPath,
        env: environment,
        shell: false,
        windowsHide: true,
        stdio: expected ? ["pipe", "pipe", "pipe", "pipe"] : "pipe",
      }) as ChildProcessWithoutNullStreams;
      const active: ActiveRun = {
        sourceHash, rootPath, verifiedHash: "",
        runId: (request as RunStartRequest).runId, webContentsId, relativePath: resolved.relativePath,
        language: command.language, startedAt: Date.now(), process: child,
        stdout: "", stderr: "", stopped: false,
      };
      this.active = active;
      if(expected) child.stdio[3]?.on("data", (chunk: Buffer) => { active.verifiedHash = (active.verifiedHash + chunk.toString("ascii")).slice(0, 128); });
      // Evidence stays in main; never broadcast source content to the renderer.
      this.sink.startedEvidence?.(webContentsId, { runId: active.runId, relativePath: active.relativePath, language: active.language, content: sourceFile.content });
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (data: string) => this.handleOutput(active, "stdout", data));
      child.stderr.on("data", (data: string) => this.handleOutput(active, "stderr", data));
      child.once("error", (error) => {
        this.handleOutput(active, "stderr", `${error.message}\n`);
      });
      child.once("close", (exitCode) => { void this.finish(active, exitCode); });
      return {
        ok: true,
        value: { sourceHash, runId: active.runId, language: active.language, relativePath: active.relativePath },
      };
    } catch (error) {
      return { ok: false, error: publicStartError(error) };
    }
  }

  stop(webContentsId: number, request: unknown): IpcResult<void> {
    const runId = typeof request === "object" && request !== null && "runId" in request
      ? request.runId : null;
    if (typeof runId !== "string" || runId.length > 100) {
      return { ok: false, error: "The stop request was rejected." };
    }
    if (!this.active || this.active.webContentsId !== webContentsId || this.active.runId !== runId) {
      return { ok: false, error: "The running file is no longer available." };
    }
    this.active.stopped = true;
    try {
      this.active.process.kill();
      return { ok: true, value: undefined };
    } catch {
      return { ok: false, error: "The running file could not be stopped." };
    }
  }

  input(webContentsId: number, request: unknown): IpcResult<void> {
    const { runId, data } = (request ?? {}) as { runId?: unknown; data?: unknown };
    const active = this.active;
    if (!active?.java?.terminal || active.webContentsId !== webContentsId || active.runId !== runId || typeof data !== "string" || data.length > MAX_OUTPUT_CHUNK) {
      return { ok: false, error: "The program is not accepting input." };
    }
    try {
      active.java.terminal.write(data);
      return { ok: true, value: undefined };
    } catch {
      return { ok: false, error: "The program could not receive input." };
    }
  }

  resize(webContentsId: number, request: unknown): IpcResult<void> {
    const { runId, cols, rows } = (request ?? {}) as { runId?: unknown; cols?: unknown; rows?: unknown };
    const active = this.active;
    const size = parseTerminalDimensions({ cols, rows });
    if (!active?.java?.terminal || active.webContentsId !== webContentsId || active.runId !== runId || !size) {
      return { ok: false, error: "The program terminal is not available." };
    }
    this.programSize = size;
    try { active.java.terminal.resize(size.cols, size.rows); } catch { /* It may have just exited. */ }
    return { ok: true, value: undefined };
  }

  private async startJava(webContentsId: number, request: RunStartRequest): Promise<IpcResult<RunStarted>> {
    if (request.expectedContentHash !== undefined) return { ok: false, error: "Verification runs are not available for Java yet. Use Run." };
    if (!this.options.spawnProgram) return { ok: false, error: "Java programs cannot be started in this build." };
    const workspace = this.workspace!;
    const rootPath = workspace.rootPath;
    this.preparing = true;
    let buildDirectory: string | null = null;
    try {
      const source = await readWorkspaceTextFile(rootPath, request.relativePath);
      const sourceHash = createHash("sha256").update(source.content).digest("hex");
      const jdk = (await (this.options.detectJava ?? (() => detectJdks(25)))()).project;
      if (!jdk) return { ok: false, error: `No JDK was found. ${JDK_INSTALL_HINT}` };
      const plan = planJavaRun(await scanJavaProject(rootPath), source.relativePath);
      if (!plan.ok) return { ok: false, error: plan.error };
      buildDirectory = await mkdtemp(join(tmpdir(), "proactive-java-"));
      const classes = join(buildDirectory, "classes");
      const argumentFile = join(buildDirectory, "javac.args");
      await writeFile(argumentFile, javacArgumentFile(rootPath, plan.sourceRoot, plan.files, classes), "utf8");
      if (this.workspace !== workspace) return { ok: false, error: "Workspace changed before running." };

      const environment = { ...createTerminalEnvironment(process.env), JAVA_HOME: jdk.home };
      // English diagnostics so locations can be read back from the compiler output.
      const compiler = spawn(jdk.javac, ["-J-Duser.language=en", `@${argumentFile}`], { cwd: rootPath, env: environment as unknown as NodeJS.ProcessEnv, shell: false, windowsHide: true, stdio: "pipe" });
      const active: ActiveRun = {
        sourceHash, rootPath, verifiedHash: "", runId: request.runId, webContentsId, relativePath: source.relativePath,
        language: "java", startedAt: Date.now(), process: compiler, stdout: "", stderr: "", stopped: false,
        java: { sourceRoot: plan.sourceRoot, files: plan.files, buildDirectory, phase: "compiling" },
      };
      this.active = active;
      buildDirectory = null; // finish() and stopActive() own it from here.
      // Main keeps this only while Auto-explain is on for the session; it is how a failed Java run can be explained.
      this.sink.startedEvidence?.(webContentsId, { runId: active.runId, relativePath: active.relativePath, language: "java", content: source.content });
      this.handleOutput(active, "stdout", `Compiling ${plan.files.length} Java file${plan.files.length === 1 ? "" : "s"} from ${plan.sourceRoot || "the workspace root"} with JDK ${jdk.version}…\n${plan.warnings.map((warning) => `${warning}\n`).join("")}`);
      compiler.stdout.setEncoding("utf8");
      compiler.stderr.setEncoding("utf8");
      compiler.stdout.on("data", (data: string) => this.handleOutput(active, "stderr", data));
      compiler.stderr.on("data", (data: string) => this.handleOutput(active, "stderr", data));
      compiler.once("error", (error) => this.handleOutput(active, "stderr", `${error.message}\n`));
      compiler.once("close", (exitCode) => {
        if (this.active !== active) return;
        if (active.stopped || exitCode !== 0) {
          if (!active.stopped) this.handleOutput(active, "stderr", "Compilation failed. Nothing was run.\n");
          void this.finish(active, exitCode ?? 1);
          return;
        }
        this.launchJava(active, jdk.java, [classes, join(rootPath, plan.sourceRoot)], plan, environment);
      });
      return { ok: true, value: { sourceHash, runId: active.runId, language: "java", relativePath: active.relativePath } };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? `Java could not be started: ${error.message}` : "Java could not be started." };
    } finally {
      this.preparing = false;
      if (buildDirectory) void rm(buildDirectory, { recursive: true, force: true });
    }
  }

  private launchJava(active: ActiveRun, java: string, classPath: string[], plan: Extract<JavaRunPlan, { ok: true }>, environment: Record<string, string>): void {
    try {
      const terminal = this.options.spawnProgram!({ command: java, args: ["-cp", classPath.join(delimiter), plan.mainClass], cwd: active.rootPath, env: environment });
      active.java!.phase = "running";
      active.java!.terminal = terminal;
      active.process = terminal;
      this.handleOutput(active, "stdout", `Running ${plan.mainClass} — type input in the Run tab.\n`);
      this.handleOutput(active, "terminal", "");
      terminal.onData((data) => this.handleOutput(active, "terminal", data));
      terminal.onExit(({ exitCode, signal }) => { void this.finish(active, signal ? 128 + signal : exitCode); });
      if (this.programSize) terminal.resize(this.programSize.cols, this.programSize.rows);
    } catch (error) {
      this.handleOutput(active, "stderr", `Java could not be started: ${error instanceof Error ? error.message : "unknown error"}\n`);
      void this.finish(active, 1);
    }
  }

  private async javaEvidence(active: ActiveRun): Promise<JavaFailureEvidence | undefined> {
    const java = active.java!;
    const found = java.phase === "compiling"
      ? compileFailureText(active.rootPath, active.stderr)
      : runtimeFailureText(java.sourceRoot, java.files, active.stdout);
    if (!found) return undefined;
    try { return { ...found, content: (await readWorkspaceTextFile(active.rootPath, found.relativePath)).content }; }
    catch { return undefined; }
  }

  private discardBuild(active: ActiveRun): void {
    if (!active.java) return;
    // Windows may hold class files briefly after the process exits.
    void rm(active.java.buildDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }

  rendererClosed(webContentsId: number): void {
    if (this.active?.webContentsId === webContentsId) this.stopActive(false);
    if (this.workspace?.webContentsId === webContentsId) this.workspace = null;
  }

  dispose(): void {
    this.stopActive(false);
    this.workspace = null;
  }

  private handleOutput(active: ActiveRun, stream: "stdout" | "stderr" | "terminal", data: string): void {
    if (this.active !== active) return;
    const safeData = data.slice(0, MAX_OUTPUT_CHUNK);
    const capture = stream === "terminal" ? "stdout" : stream;
    active[capture] = appendBounded(active[capture], stream === "terminal" ? stripAnsi(safeData) : safeData);
    this.sink.output(active.webContentsId, { runId: active.runId, stream, data: safeData });
  }

  private async finish(active: ActiveRun, exitCode: number | null): Promise<void> {
    if (this.active !== active) return;
    let sourceUnchanged = false;
    try { const latest=await readWorkspaceTextFile(active.rootPath,active.relativePath); sourceUnchanged=createHash('sha256').update(latest.content).digest('hex')===active.sourceHash; } catch { /* Unavailable source is not verified. */ }
    // Only a failed run has anything to explain: one diagnostic or one exception, never the terminal transcript.
    let javaEvidence: JavaFailureEvidence | undefined;
    if (active.java && !active.stopped && exitCode !== 0) javaEvidence = await this.javaEvidence(active);
    if(this.active!==active)return;
    this.active = null;
    const status = active.stopped ? "stopped" : exitCode === 0 ? "succeeded" : "failed";
    const completion: RunCompleteEvent = {
      sourceHash:active.sourceHash, sourceUnchanged, snapshotVerified:active.verifiedHash===active.sourceHash,
      runId: active.runId,
      status,
      exitCode,
      durationMs: Math.max(0, Date.now() - active.startedAt),
      diagnostics: !active.java
        ? parseRunDiagnostics(this.workspace?.rootPath ?? "", active.language, active.stderr)
        : active.java.phase === "compiling"
          ? parseJavacDiagnostics(active.rootPath, active.stderr)
          : parseJavaStackTrace(active.java.sourceRoot, active.java.files, active.stdout),
    };
    this.discardBuild(active);
    // The compiler's own output is evidence for a failed build. A running program's output also holds what the
    // user typed, so only the extracted exception is passed on.
    this.sink.completedEvidence?.(active.webContentsId, completion, active.java?.phase === "running" ? "" : active.stderr, javaEvidence);
    this.sink.complete(active.webContentsId, completion);
  }

  private stopActive(notify: boolean): void {
    const active = this.active;
    if (!active) return;
    this.active = null;
    active.stopped = true;
    try { active.process.kill(); } catch { /* It may already have exited. */ }
    this.discardBuild(active);
    if (notify) {
      this.sink.complete(active.webContentsId, {
        runId: active.runId,
        status: "stopped",
        exitCode: null,
        durationMs: Math.max(0, Date.now() - active.startedAt),
        diagnostics: [],
      });
    }
  }
}
