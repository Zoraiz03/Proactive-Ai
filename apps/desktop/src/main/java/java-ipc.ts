import { join } from "node:path";
import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from "electron";
import { JAVA_CHANNELS, type JavaDocumentRequest, type JavaPositionRequest } from "../../shared/java";
import type { IpcResult } from "../../shared/workspace";
import { resolveWorkspacePath } from "../workspace-files";
import { JavaLanguageService } from "./language-server";
import tooling from "../../../java-tooling.json";

const MAX_CONTENT = 2 * 1024 * 1024;

export function jdtlsHome(packaged: boolean, resourcesPath: string, mainDirectory: string, env: NodeJS.ProcessEnv): string {
  // A packaged app only ever uses the server shipped with it; the override is for development.
  if (packaged) return join(resourcesPath, "jdtls");
  return env.PROACTIVE_JDTLS_HOME || join(mainDirectory, "../../vendor/jdtls");
}

export function registerJavaIpc(getMainWindow: () => BrowserWindow | null, options: { userData: string; jdtlsHome: string }) {
  let owner: { rootPath: string; webContentsId: number } | null = null;
  const send = (channel: string, value: unknown) => {
    const window = getMainWindow();
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed() && window.webContents.id === owner?.webContentsId) window.webContents.send(channel, value);
  };
  const service = new JavaLanguageService({
    jdtlsHome: options.jdtlsHome,
    dataRoot: join(options.userData, "java"),
    minimumServerJava: tooling.jdtls.minimumRuntimeJava,
    onStatus: (status) => send(JAVA_CHANNELS.status, status),
    onDiagnostics: (event) => send(JAVA_CHANNELS.diagnostics, event),
    log: (message) => console.error(`[java] ${message}`),
  });

  const handle = <T>(channel: string, action: (request: unknown) => Promise<T>) => {
    ipcMain.handle(channel, async (event: IpcMainInvokeEvent, request: unknown): Promise<IpcResult<T>> => {
      const window = getMainWindow();
      if (!window || window.isDestroyed() || BrowserWindow.fromWebContents(event.sender) !== window || owner?.webContentsId !== event.sender.id) {
        return { ok: false, error: "Java request was rejected." };
      }
      try {
        return { ok: true, value: await action(request) };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "The Java request failed." };
      }
    });
  };

  const javaPath = async (value: unknown): Promise<string> => {
    if (!owner || typeof value !== "string" || !value.endsWith(".java") || value.length > 4_096) throw new Error("Not a Java file in this workspace.");
    return (await resolveWorkspacePath(owner.rootPath, value)).relativePath;
  };
  // Path checks are asynchronous; without a queue an older edit could overtake a newer one.
  let queue: Promise<unknown> = Promise.resolve();
  const documentRequest = (value: unknown): Promise<JavaDocumentRequest> => {
    const next = queue.then(() => readDocumentRequest(value));
    queue = next.catch(() => {});
    return next;
  };
  const readDocumentRequest = async (value: unknown): Promise<JavaDocumentRequest> => {
    const request = value as Partial<JavaDocumentRequest> | null;
    if (typeof request?.content !== "string" || request.content.length > MAX_CONTENT) throw new Error("The Java document was rejected.");
    return { relativePath: await javaPath(request.relativePath), content: request.content };
  };
  const positionRequest = async (value: unknown): Promise<JavaPositionRequest> => {
    const { line, character } = value as Partial<JavaPositionRequest>;
    if (!Number.isInteger(line) || !Number.isInteger(character) || line! < 0 || character! < 0) throw new Error("Invalid editor position.");
    return { ...await documentRequest(value), line: line!, character: character! };
  };

  handle(JAVA_CHANNELS.sync, async (value) => { const request = await documentRequest(value); return service.sync(request.relativePath, request.content); });
  handle(JAVA_CHANNELS.save, async (value) => { const request = await documentRequest(value); await service.save(request.relativePath, request.content); });
  // A closed tab may belong to a file that was just deleted, so the path is not resolved on disk.
  handle(JAVA_CHANNELS.close, async (value) => { if (typeof value === "string") service.close(value); });
  handle(JAVA_CHANNELS.restart, () => service.restart());
  handle(JAVA_CHANNELS.completion, async (value) => service.completion(await positionRequest(value)));
  handle(JAVA_CHANNELS.resolveCompletion, (value) => service.resolveCompletion(value));
  handle(JAVA_CHANNELS.hover, async (value) => service.hover(await positionRequest(value)));
  handle(JAVA_CHANNELS.definition, async (value) => service.definition(await positionRequest(value)));

  return {
    setWorkspace(rootPath: string, webContentsId: number) {
      owner = { rootPath, webContentsId };
      service.setWorkspace(rootPath);
    },
    clearWorkspace() {
      service.clearWorkspace();
      owner = null;
    },
    filesChanged(paths: string[], rootPath: string) {
      if (owner?.rootPath === rootPath) void service.filesChanged(paths).catch(() => {});
    },
    /** The window is gone: stop the server at once, without waiting for a protocol shutdown. */
    windowClosed() {
      service.dispose();
      owner = null;
    },
    cleanup() {
      service.dispose();
      owner = null;
      for (const channel of Object.values(JAVA_CHANNELS)) ipcMain.removeHandler(channel);
    },
  };
}
