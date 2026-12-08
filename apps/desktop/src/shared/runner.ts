import type { IpcResult } from "./workspace";

export const RUNNER_CHANNELS = {
  start: "runner:start",
  stop: "runner:stop",
  input: "runner:input",
  resize: "runner:resize",
  output: "runner:output",
  complete: "runner:complete",
} as const;

export type RunLanguage = "python" | "javascript" | "java";
export type RunStatus = "running" | "succeeded" | "failed" | "stopped";

export interface RunStartRequest {
  expectedContentHash?: string;
  runId: string;
  relativePath: string;
}

export interface RunStopRequest {
  runId: string;
}

export interface RunInputRequest {
  runId: string;
  data: string;
}

export interface RunResizeRequest {
  runId: string;
  cols: number;
  rows: number;
}

export interface RunOutputEvent {
  runId: string;
  /** "terminal" is raw pseudo-terminal data from an interactive program (empty when it starts). */
  stream: "stdout" | "stderr" | "terminal";
  data: string;
}

export interface RunDiagnostic {
  relativePath: string;
  line: number;
  column: number;
  message: string;
  source: RunLanguage;
}

export interface RunCompleteEvent {
  sourceHash?: string;
  sourceUnchanged?: boolean;
  snapshotVerified?: boolean;
  runId: string;
  status: Exclude<RunStatus, "running">;
  exitCode: number | null;
  durationMs: number;
  diagnostics: RunDiagnostic[];
}

export interface RunStarted {
  sourceHash?: string;
  runId: string;
  language: RunLanguage;
  relativePath: string;
}

export interface RunnerBridge {
  start: (request: RunStartRequest) => Promise<IpcResult<RunStarted>>;
  stop: (request: RunStopRequest) => Promise<IpcResult<void>>;
  input: (request: RunInputRequest) => Promise<IpcResult<void>>;
  resize: (request: RunResizeRequest) => Promise<IpcResult<void>>;
  onOutput: (listener: (event: RunOutputEvent) => void) => () => void;
  onComplete: (listener: (event: RunCompleteEvent) => void) => () => void;
}
