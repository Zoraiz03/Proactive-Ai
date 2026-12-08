import type { IpcResult } from "./workspace";

export const JAVA_CHANNELS = {
  sync: "java:sync",
  save: "java:save",
  close: "java:close",
  restart: "java:restart",
  completion: "java:completion",
  resolveCompletion: "java:resolve-completion",
  hover: "java:hover",
  definition: "java:definition",
  status: "java:status",
  diagnostics: "java:diagnostics",
} as const;

export type JavaServiceState = "idle" | "starting" | "indexing" | "ready" | "error" | "unsupported";

export interface JavaStatus {
  state: JavaServiceState;
  message: string;
  /** JDK that runs the language server (needs a newer Java than most projects). */
  serverJdk?: string;
  /** JDK used to analyse, compile and run the project. */
  projectJdk?: string;
}

export interface JavaDocumentRequest {
  relativePath: string;
  content: string;
}

export interface JavaPositionRequest extends JavaDocumentRequest {
  /** Zero-based, as in the Language Server Protocol. */
  line: number;
  character: number;
}

export interface JavaRange {
  start: { line: number; character: number };
  end: { line: number; character: number };
}

export interface JavaTextEdit {
  range: JavaRange;
  newText: string;
}

export interface JavaCompletionItem {
  label: string;
  kind?: number;
  detail?: string;
  documentation?: string;
  sortText?: string;
  filterText?: string;
  insertText: string;
  snippet: boolean;
  range?: JavaRange;
  additionalTextEdits?: JavaTextEdit[];
  /** Opaque server item, returned unchanged to resolve documentation and imports. */
  raw: unknown;
}

export interface JavaLocation {
  relativePath: string;
  range: JavaRange;
}

export interface JavaDiagnostic {
  range: JavaRange;
  severity: number;
  message: string;
}

export interface JavaDiagnosticsEvent {
  relativePath: string;
  diagnostics: JavaDiagnostic[];
}

export interface JavaSyncResult {
  /** Why this file is outside the supported source layout, if it is. */
  notice: string | null;
}

export interface JavaBridge {
  sync: (request: JavaDocumentRequest) => Promise<IpcResult<JavaSyncResult>>;
  save: (request: JavaDocumentRequest) => Promise<IpcResult<void>>;
  close: (relativePath: string) => Promise<IpcResult<void>>;
  restart: () => Promise<IpcResult<void>>;
  completion: (request: JavaPositionRequest) => Promise<IpcResult<{ items: JavaCompletionItem[]; incomplete: boolean }>>;
  resolveCompletion: (raw: unknown) => Promise<IpcResult<JavaCompletionItem | null>>;
  hover: (request: JavaPositionRequest) => Promise<IpcResult<{ contents: string[]; range?: JavaRange } | null>>;
  definition: (request: JavaPositionRequest) => Promise<IpcResult<JavaLocation[]>>;
  onStatus: (listener: (status: JavaStatus) => void) => () => void;
  onDiagnostics: (listener: (event: JavaDiagnosticsEvent) => void) => () => void;
}
