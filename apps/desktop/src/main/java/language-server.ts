// Owns one Eclipse JDT Language Server process for the open workspace.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir } from "node:fs/promises";
import { join, relative, resolve, sep, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type {
  JavaCompletionItem, JavaDiagnosticsEvent, JavaLocation, JavaPositionRequest,
  JavaRange, JavaStatus, JavaSyncResult, JavaTextEdit,
} from "../../shared/java";
import { createTerminalEnvironment } from "../terminal-environment.ts";
import { JsonRpcConnection } from "./json-rpc.ts";
import { detectJdks, JDK_INSTALL_HINT, type JdkInfo, type JdkSelection } from "./jdk.ts";
import { fileNotice, languageServerSourceRoots, scanJavaProject, unsupportedBuildMessage, buildToolFor, type BuildFile } from "./project.ts";

export interface JavaServiceOptions {
  jdtlsHome: string;
  /** Writable folder for per-workspace indexes; never inside the user's project. */
  dataRoot: string;
  minimumServerJava: number;
  onStatus: (status: JavaStatus) => void;
  onDiagnostics: (event: JavaDiagnosticsEvent) => void;
  detect?: () => Promise<JdkSelection>;
  log?: (message: string) => void;
}

interface OpenDocument { version: number; content: string }

interface Session {
  rootPath: string;
  child: ChildProcessWithoutNullStreams;
  connection: JsonRpcConnection;
  ready: Promise<void>;
  documents: Map<string, OpenDocument>;
  buildFiles: BuildFile[];
  sourceRoots: string[];
  projectJdk: JdkInfo;
  stderr: string;
  disposed: boolean;
}

const INITIALIZE_TIMEOUT_MS = 120_000;

function platformConfiguration(home: string): string {
  const arm = process.arch === "arm64" ? "_arm" : "";
  const name = process.platform === "win32" ? "config_win" : `config_${process.platform === "darwin" ? "mac" : "linux"}${arm}`;
  return join(home, name);
}

async function launcherJar(home: string): Promise<string | null> {
  const names = await readdir(join(home, "plugins")).catch(() => [] as string[]);
  const jar = names.find((name) => /^org\.eclipse\.equinox\.launcher_.*\.jar$/.test(name));
  return jar ? join(home, "plugins", jar) : null;
}

export class JavaLanguageService {
  private readonly options: JavaServiceOptions;
  private rootPath: string | null = null;
  private session: Session | null = null;
  private starting: Promise<Session | null> | null = null;
  private generation = 0;
  private knownBuildFiles: BuildFile[] = [];
  /** Every server process that has not exited yet, including ones still shutting down. */
  private readonly processes = new Set<ChildProcessWithoutNullStreams>();
  private status: JavaStatus = { state: "idle", message: "" };

  constructor(options: JavaServiceOptions) {
    this.options = options;
  }

  get currentStatus(): JavaStatus { return this.status; }
  get processId(): number | null { return this.session?.child.pid ?? null; }

  setWorkspace(rootPath: string): void {
    this.stop();
    this.rootPath = rootPath;
  }

  clearWorkspace(): void {
    this.stop();
    this.rootPath = null;
  }

  async restart(): Promise<void> {
    this.stop();
    await this.ensureStarted();
  }

  /** Opens or updates a document. The server starts on the first Java document. */
  async sync(relativePath: string, content: string): Promise<JavaSyncResult> {
    const session = await this.ensureStarted();
    const buildFiles = session?.buildFiles ?? this.knownBuildFiles;
    const result = { notice: fileNotice(relativePath, content, buildFiles) };
    if (!session) return result;
    await session.ready;
    if (session.disposed || buildToolFor(relativePath, session.buildFiles)) return result;
    const uri = this.uri(session, relativePath);
    const open = session.documents.get(relativePath);
    if (!open) {
      session.documents.set(relativePath, { version: 1, content });
      session.connection.notify("textDocument/didOpen", { textDocument: { uri, languageId: "java", version: 1, text: content } });
    } else if (open.content !== content) {
      open.version += 1;
      open.content = content;
      session.connection.notify("textDocument/didChange", { textDocument: { uri, version: open.version }, contentChanges: [{ text: content }] });
    }
    return result;
  }

  async save(relativePath: string, content: string): Promise<void> {
    await this.sync(relativePath, content);
    const session = this.session;
    if (!session || !session.documents.has(relativePath)) return;
    session.connection.notify("textDocument/didSave", { textDocument: { uri: this.uri(session, relativePath) }, text: content });
    await this.refreshSourceRoots(session);
  }

  close(relativePath: string): void {
    const session = this.session;
    if (!session || !session.documents.delete(relativePath)) return;
    session.connection.notify("textDocument/didClose", { textDocument: { uri: this.uri(session, relativePath) } });
  }

  /** Files created, changed or removed on disk, including by the Explorer or the Terminal. */
  async filesChanged(paths: readonly string[]): Promise<void> {
    const session = this.session;
    if (!session) return;
    await session.ready.catch(() => {});
    if (session.disposed) return;
    const changes = paths.map((path) => ({
      uri: this.uri(session, path),
      type: existsSync(join(session.rootPath, path)) ? 2 : 3,
    }));
    if (changes.length) session.connection.notify("workspace/didChangeWatchedFiles", { changes });
    await this.refreshSourceRoots(session);
  }

  async completion(request: JavaPositionRequest): Promise<{ items: JavaCompletionItem[]; incomplete: boolean }> {
    const result = await this.positionRequest("textDocument/completion", request) as { items?: unknown[]; isIncomplete?: boolean } | unknown[] | null;
    const list = Array.isArray(result) ? result : result?.items ?? [];
    return { items: list.slice(0, 300).map(toCompletionItem), incomplete: !Array.isArray(result) && Boolean(result?.isIncomplete) };
  }

  async resolveCompletion(raw: unknown): Promise<JavaCompletionItem | null> {
    const session = this.session;
    if (!session || typeof raw !== "object" || raw === null) return null;
    return toCompletionItem(await session.connection.request("completionItem/resolve", raw));
  }

  async hover(request: JavaPositionRequest): Promise<{ contents: string[]; range?: JavaRange } | null> {
    const result = await this.positionRequest("textDocument/hover", request) as { contents?: unknown; range?: JavaRange } | null;
    if (!result?.contents) return null;
    const contents = (Array.isArray(result.contents) ? result.contents : [result.contents])
      .map((part: unknown) => {
        if (typeof part === "string") return part;
        const marked = part as { language?: string; value?: string };
        return marked.language ? `\`\`\`${marked.language}\n${marked.value ?? ""}\n\`\`\`` : marked.value ?? "";
      })
      .filter(Boolean);
    return contents.length ? { contents, range: result.range } : null;
  }

  async definition(request: JavaPositionRequest): Promise<JavaLocation[]> {
    const result = await this.positionRequest("textDocument/definition", request) as unknown;
    const session = this.session;
    if (!session || !result) return [];
    const locations: JavaLocation[] = [];
    for (const location of (Array.isArray(result) ? result : [result]) as { uri?: string; range?: JavaRange }[]) {
      const relativePath = location.uri ? this.relativePath(session, location.uri) : null;
      if (relativePath && location.range) locations.push({ relativePath, range: location.range });
    }
    return locations;
  }

  stop(): void {
    this.generation += 1;
    this.starting = null;
    this.knownBuildFiles = [];
    const session = this.session;
    this.session = null;
    if (session) this.terminate(session);
    this.publish({ state: "idle", message: "" });
  }

  private async positionRequest(method: string, request: JavaPositionRequest): Promise<unknown> {
    await this.sync(request.relativePath, request.content);
    const session = this.session;
    if (!session || !session.documents.has(request.relativePath)) return null;
    return session.connection.request(method, {
      textDocument: { uri: this.uri(session, request.relativePath) },
      position: { line: request.line, character: request.character },
    });
  }

  private ensureStarted(): Promise<Session | null> {
    if (this.session) return Promise.resolve(this.session);
    if (!this.rootPath) return Promise.resolve(null);
    // A failed start stays failed until Restart, so typing does not respawn a broken server.
    if (this.starting) return this.starting;
    const generation = this.generation;
    this.starting = this.start(this.rootPath, generation).catch((error: unknown) => {
      if (generation === this.generation) this.publish({ state: "error", message: error instanceof Error ? error.message : "The Java language server could not start." });
      return null;
    });
    return this.starting;
  }

  private async start(rootPath: string, generation: number): Promise<Session | null> {
    this.publish({ state: "starting", message: "Starting Java language server…" });
    const scan = await scanJavaProject(rootPath);
    if (generation !== this.generation) return null;
    this.knownBuildFiles = scan.buildFiles;
    const rootBuild = scan.buildFiles.find((build) => build.directory === "");
    if (rootBuild) {
      if (generation === this.generation) this.publish({ state: "unsupported", message: unsupportedBuildMessage(rootBuild) });
      return null;
    }
    const jar = await launcherJar(this.options.jdtlsHome);
    if (!jar) throw new Error("The Java language server is not installed. In apps/desktop run: npm run fetch:jdtls");
    const jdks = await (this.options.detect ?? (() => detectJdks(this.options.minimumServerJava)))();
    if (!jdks.project) throw new Error(`No JDK was found. ${JDK_INSTALL_HINT}`);
    if (!jdks.server) throw new Error(`Java code intelligence needs JDK ${this.options.minimumServerJava} or newer to run the language server (found JDK ${jdks.project.major}). ${JDK_INSTALL_HINT}`);
    const key = createHash("sha256").update(rootPath).digest("hex").slice(0, 24);
    const data = join(this.options.dataRoot, "workspaces", key);
    const configuration = join(this.options.dataRoot, "configuration", createHash("sha256").update(jar).digest("hex").slice(0, 12));
    await Promise.all([mkdir(data, { recursive: true }), mkdir(configuration, { recursive: true })]);
    if (generation !== this.generation) return null;

    const child = spawn(jdks.server.java, [
      "-Declipse.application=org.eclipse.jdt.ls.core.id1",
      "-Dosgi.bundles.defaultStartLevel=4",
      "-Declipse.product=org.eclipse.jdt.ls.core.product",
      // The installed server is read-only (it may live inside a signed app); writable state goes elsewhere.
      "-Dosgi.checkConfiguration=true",
      `-Dosgi.sharedConfiguration.area=${platformConfiguration(this.options.jdtlsHome)}`,
      "-Dosgi.sharedConfiguration.area.readOnly=true",
      "-Dosgi.configuration.cascaded=true",
      "-Xms256m", "-Xmx1G",
      "--add-modules=ALL-SYSTEM",
      "--add-opens", "java.base/java.util=ALL-UNNAMED",
      "--add-opens", "java.base/java.lang=ALL-UNNAMED",
      "-jar", jar,
      "-configuration", configuration,
      "-data", data,
    ], { cwd: data, env: createTerminalEnvironment(process.env) as unknown as NodeJS.ProcessEnv, stdio: "pipe", windowsHide: true });

    this.processes.add(child);
    child.once("exit", () => this.processes.delete(child));
    const sourceRoots = languageServerSourceRoots(scan);
    const session: Session = {
      rootPath, child, documents: new Map(), buildFiles: scan.buildFiles, sourceRoots,
      projectJdk: jdks.project, stderr: "", disposed: false,
      connection: undefined as unknown as JsonRpcConnection, ready: Promise.resolve(),
    };
    const jdkLabels = { serverJdk: `JDK ${jdks.server.version}`, projectJdk: `JDK ${jdks.project.version}` };
    session.connection = new JsonRpcConnection(child.stdout, child.stdin,
      (method, params) => this.notification(session, method, params, jdkLabels),
      (method, params) => method === "workspace/configuration"
        ? ((params as { items?: { section?: string }[] }).items ?? []).map((item) => section(this.settings(session), item.section))
        : method === "workspace/applyEdit" ? { applied: false } : null);
    child.stderr.on("data", (chunk: Buffer) => { session.stderr = (session.stderr + chunk.toString()).slice(-4_000); });
    const failed = (reason: string) => {
      session.connection.close();
      if (session.disposed) return;
      session.disposed = true;
      this.options.log?.(`${reason}\n${session.stderr}`);
      if (this.session === session) {
        this.session = null;
        this.starting = Promise.resolve(null);
        this.publish({ state: "error", message: `${reason} Use Restart to try again.`, ...jdkLabels });
      }
    };
    child.on("error", (error) => failed(`The Java language server could not start: ${error.message}.`));
    child.on("exit", (code, signal) => failed(`The Java language server stopped unexpectedly (${signal ?? `exit ${code}`}).`));
    this.session = session;
    this.publish({ state: "starting", message: "Starting Java language server…", ...jdkLabels });

    const rootUri = pathToFileURL(rootPath).href;
    session.ready = session.connection.request("initialize", {
      processId: process.pid,
      rootUri,
      workspaceFolders: [{ uri: rootUri, name: "workspace" }],
      capabilities: {
        workspace: { configuration: true, workspaceFolders: true, didChangeWatchedFiles: { dynamicRegistration: true } },
        window: { workDoneProgress: true },
        textDocument: {
          synchronization: { didSave: true },
          completion: { completionItem: { snippetSupport: true, documentationFormat: ["markdown", "plaintext"], resolveSupport: { properties: ["documentation", "detail", "additionalTextEdits"] } } },
          hover: { contentFormat: ["markdown", "plaintext"] },
          definition: { linkSupport: false },
          publishDiagnostics: {},
        },
      },
      initializationOptions: {
        workspaceFolders: [rootUri],
        settings: this.settings(session),
        extendedClientCapabilities: { progressReportProvider: true, classFileContentsSupport: false },
      },
    }, INITIALIZE_TIMEOUT_MS).then(() => {
      session.connection.notify("initialized", {});
      session.connection.notify("workspace/didChangeConfiguration", { settings: this.settings(session) });
    });
    session.ready.catch((error: unknown) => {
      failed(error instanceof Error ? error.message : "The Java language server did not initialise.");
      child.kill();
    });
    return session;
  }

  private settings(session: Session) {
    const { major, home } = session.projectJdk;
    return {
      java: {
        import: { maven: { enabled: false }, gradle: { enabled: false }, generatesMetadataFilesAtProjectRoot: false },
        configuration: { updateBuildConfiguration: "disabled", runtimes: [{ name: major <= 8 ? `JavaSE-1.${major}` : `JavaSE-${major}`, path: home, default: true }] },
        project: { sourcePaths: session.sourceRoots, referencedLibraries: [] },
        autobuild: { enabled: true },
        // Postfix templates ("pen.cast", "pen.var") would rank above the object's own members.
        completion: { postfix: { enabled: false } },
      },
    };
  }

  private async refreshSourceRoots(session: Session): Promise<void> {
    const scan = await scanJavaProject(session.rootPath);
    if (session.disposed) return;
    session.buildFiles = scan.buildFiles;
    const roots = languageServerSourceRoots(scan);
    if (JSON.stringify(roots) === JSON.stringify(session.sourceRoots)) return;
    session.sourceRoots = roots;
    session.connection.notify("workspace/didChangeConfiguration", { settings: this.settings(session) });
  }

  private notification(session: Session, method: string, params: unknown, labels: Pick<JavaStatus, "serverJdk" | "projectJdk">): void {
    if (this.session !== session) return;
    if (method === "textDocument/publishDiagnostics") {
      const event = params as { uri: string; diagnostics: { range: JavaRange; severity?: number; message: string }[] };
      const relativePath = this.relativePath(session, event.uri);
      if (relativePath?.endsWith(".java")) {
        this.options.onDiagnostics({
          relativePath,
          diagnostics: event.diagnostics.slice(0, 200).map(({ range, severity, message }) => ({ range, severity: severity ?? 1, message })),
        });
      }
      return;
    }
    if (method === "language/status") {
      const { type, message } = params as { type: string; message: string };
      if (type === "ServiceReady") this.publish({ state: "ready", message: "Java ready", ...labels });
      else if (type === "Error") this.publish({ state: "error", message, ...labels });
      else if (type === "Starting" && this.status.state !== "ready") this.publish({ state: "indexing", message: `Indexing Java project… ${/^\d+%/.exec(message)?.[0] ?? ""}`.trim(), ...labels });
    }
  }

  private terminate(session: Session): void {
    session.disposed = true;
    const { child, connection } = session;
    if (child.exitCode !== null || child.signalCode !== null) return;
    const force = setTimeout(() => child.kill("SIGKILL"), 5_000);
    force.unref?.();
    child.once("exit", () => clearTimeout(force));
    void connection.request("shutdown", null, 3_000)
      .then(() => connection.notify("exit", null), () => {})
      .finally(() => { connection.close(); setTimeout(() => child.kill(), 1_000).unref?.(); });
  }

  /** Immediate stop for application exit, when there is no time for a protocol shutdown. */
  dispose(): void {
    this.generation += 1;
    const session = this.session;
    this.session = null;
    this.rootPath = null;
    if (session) {
      session.disposed = true;
      session.connection.close();
    }
    // Closing the window starts a graceful stop just before the app exits; do not leave that one behind.
    for (const child of this.processes) child.kill("SIGKILL");
  }

  private publish(status: JavaStatus): void {
    this.status = status;
    this.options.onStatus(status);
  }

  private uri(session: Session, relativePath: string): string {
    return pathToFileURL(resolve(session.rootPath, relativePath)).href;
  }

  private relativePath(session: Session, uri: string): string | null {
    if (!uri.startsWith("file:")) return null;
    try {
      const path = relative(session.rootPath, fileURLToPath(uri));
      return !path || path.startsWith("..") || isAbsolute(path) ? null : path.split(sep).join("/");
    } catch {
      return null;
    }
  }
}

function section(settings: Record<string, unknown>, name: string | undefined): unknown {
  return (name ?? "").split(".").filter(Boolean).reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key] ?? null, settings);
}

function toCompletionItem(value: unknown): JavaCompletionItem {
  const item = value as {
    label: string; kind?: number; detail?: string; documentation?: string | { value: string }; sortText?: string; filterText?: string;
    insertText?: string; insertTextFormat?: number; textEdit?: { newText: string; range?: JavaRange; replace?: JavaRange };
    additionalTextEdits?: JavaTextEdit[];
  };
  return {
    label: item.label,
    kind: item.kind,
    detail: item.detail,
    documentation: typeof item.documentation === "string" ? item.documentation : item.documentation?.value,
    sortText: item.sortText,
    filterText: item.filterText,
    insertText: item.textEdit?.newText ?? item.insertText ?? item.label,
    snippet: item.insertTextFormat === 2,
    range: item.textEdit?.range ?? item.textEdit?.replace,
    additionalTextEdits: item.additionalTextEdits,
    raw: value,
  };
}
