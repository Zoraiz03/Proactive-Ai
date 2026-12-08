import { OBSERVER_CONTEXT_CHARACTERS } from "./observer-budget.ts";
import type { ObserverKind, ObserverMode } from "./observer";
import type { ContextTrayItem, ContextTrayStaleState } from "./context-tray";

export const PROJECT_CONTEXT_VERSION = 1 as const;

export type ProjectContextItemType =
  | "user_instruction"
  | "selected_code"
  | "diagnostic"
  | "current_symbol"
  | "nearby_code"
  | "related_file"
  | "project_rule"
  | "attached_markdown"
  | "terminal_error"
  | "file_excerpt"
  | "complete_file"
  | "controlled_run_error"
  | "task_failure"
  | "selected_output"
  | "selected_markdown"
  | "markdown_section"
  | "web_research"
  | "explain_input";

export type ProjectContextProvenance =
  | "user"
  | "editor_selection"
  | "editor_cursor"
  | "diagnostics"
  | "run_output"
  | "local_import"
  | "nearby_test"
  | "project_configuration"
  | "project_instruction"
  | "user_attached"
  | "documentation_relationship";

export interface ProjectContextItem {
  id: string;
  type: ProjectContextItemType;
  priority: number;
  content: string;
  source: {
    provenance: ProjectContextProvenance;
    relativePath?: string;
    lineStart?: number;
    lineEnd?: number;
    sourceUrl?: string;
    hostname?: string;
  };
  reason: string;
  estimatedCharacters: number;
  estimatedTokens: number;
  optional: boolean;
  completeFile: boolean;
  truncated: boolean;
  redacted: boolean;
  title?: string;
  contentHash?: string;
  createdAt?: number;
  attachmentProvenance?: "automatic" | "user_attached";
  staleState?: ContextTrayStaleState;
  relevanceScore?: number;
}

export interface OmittedProjectContextItem {
  type: ProjectContextItemType;
  source?: string;
  reason: string;
}

export interface ProjectContextPackage {
  version: typeof PROJECT_CONTEXT_VERSION;
  intent: { mode: ObserverMode; instruction: string };
  activeFile: { relativePath: string; fileName: string; language: string; kind: ObserverKind };
  cursor: { line: number; column: number };
  items: ProjectContextItem[];
  omitted: OmittedProjectContextItem[];
  totalCharacters: number;
  estimatedTokens: number;
  limits: { maximumTotalCharacters: number; maximumRelatedFiles: number; maximumCharactersPerFile: number };
  containsCompleteFile: boolean;
}

/**
 * Explain-only variant for typed or pasted text. It deliberately has no active file, file name, language or cursor:
 * the only content is the user's own text, exactly as previewed.
 */
export interface StandaloneExplainContext {
  version: typeof PROJECT_CONTEXT_VERSION;
  standalone: true;
  intent: { mode: "explain"; instruction: string };
  activeFile?: undefined;
  cursor?: undefined;
  items: ProjectContextItem[];
  omitted: OmittedProjectContextItem[];
  totalCharacters: number;
  estimatedTokens: number;
  limits: { maximumTotalCharacters: number; maximumRelatedFiles: number; maximumCharactersPerFile: number };
  containsCompleteFile: false;
}
export type ExplainContextPackage = ProjectContextPackage | StandaloneExplainContext;
export const isStandaloneExplainContext = (context: object | null | undefined): context is StandaloneExplainContext => (context as { standalone?: unknown } | null | undefined)?.standalone === true;
export const STANDALONE_EXPLAIN_INSTRUCTION = "Answer the user's message, or explain the text they supplied.";

export interface ProjectContextSeed {
  explainScope?: "selection" | "function" | "file";
  improveGoal?: import("./improve-code").ImprovementGoal;
  improveFullFile?: boolean;
  mode: ObserverMode;
  kind: ObserverKind;
  activeRelativePath: string;
  fileName: string;
  language: string;
  content: string;
  cursorLine: number;
  cursorColumn: number;
  selectedCode?: string;
  selectionRange?: import("./ai-edit").TextRange;
  fixDiagnostics?: { line: number; column: number; message: string }[];
  fixRunEvidence?: { sourceHash?: string; sourceUnchanged?: boolean; output: string };
  selectedLineStart?: number;
  selectedLineEnd?: number;
  nearbyCode?: string;
  diagnostic?: { fileName: string; line: number; column: number; message: string };
  runError?: string;
  exclusions: string[];
  maximumTotalCharacters: number;
  maximumRelatedFiles: number;
  maximumCharactersPerFile: number;
  /** Per supporting file, when maximumCharactersPerFile limits the active code instead (manual Explain). */
  maximumRelatedFileCharacters?: number;
  activeContentDirty?: boolean;
  userRequest?: string;
  trayItems?: ContextTrayItem[];
}

export const projectContextCost = (content: string) => ({
  estimatedCharacters: content.length,
  estimatedTokens: Math.ceil(content.length / 4),
});

export const requiresCompleteFileConfirmation = (context: ProjectContextPackage, enabled: boolean) => enabled && context.containsCompleteFile;

export function removeOptionalContextItem(context: ProjectContextPackage, id: string): ProjectContextPackage {
  const target = context.items.find((item) => item.id === id);
  if (!target?.optional) return context;
  const items = context.items.filter((item) => item.id !== id);
  const totalCharacters = items.reduce((sum, item) => sum + item.estimatedCharacters, 0);
  return {
    ...context,
    items,
    omitted: [...context.omitted, { type: target.type, source: target.source.relativePath ?? target.source.hostname, reason: "Removed by user in Context Preview." }],
    totalCharacters,
    estimatedTokens: Math.ceil(totalCharacters / 4),
    containsCompleteFile: items.some((item) => item.completeFile),
  };
}

export function validateProjectContextPackage(value: unknown): ProjectContextPackage | null {
  if (!value || typeof value !== "object") return null;
  const context = value as Partial<ProjectContextPackage>;
  if ((context as { standalone?: unknown }).standalone !== undefined) return null;
  if (context.version !== PROJECT_CONTEXT_VERSION || !context.intent || !context.activeFile || !context.cursor || !context.limits || !Array.isArray(context.items) || !Array.isArray(context.omitted)) return null;
  if (typeof context.intent.instruction !== "string" || context.intent.instruction.length < 1 || context.intent.instruction.length > 500) return null;
  if (typeof context.activeFile.relativePath !== "string" || !context.activeFile.relativePath || context.activeFile.relativePath.length > 4096 || typeof context.activeFile.fileName !== "string" || typeof context.activeFile.language !== "string") return null;
  if (!Number.isInteger(context.cursor.line) || context.cursor.line < 1 || !Number.isInteger(context.cursor.column) || context.cursor.column < 1) return null;
  if (!Number.isInteger(context.limits.maximumTotalCharacters) || context.limits.maximumTotalCharacters < 1_000 || context.limits.maximumTotalCharacters > OBSERVER_CONTEXT_CHARACTERS) return null;
  if (!Number.isInteger(context.limits.maximumRelatedFiles) || context.limits.maximumRelatedFiles < 0 || context.limits.maximumRelatedFiles > 10) return null;
  if (!Number.isInteger(context.limits.maximumCharactersPerFile) || context.limits.maximumCharactersPerFile < 500 || context.limits.maximumCharactersPerFile > 20_000) return null;
  const ids = new Set<string>();
  let total = 0;
  for (const item of context.items) {
    if (item?.type === "explain_input") return null;
    if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id || ids.has(item.id) || typeof item.content !== "string" || !item.content || item.content.length > OBSERVER_CONTEXT_CHARACTERS) return null;
    if (!Number.isInteger(item.priority) || item.priority < 1 || item.priority > 8 || typeof item.reason !== "string" || item.reason.length > 500) return null;
    if (item.estimatedCharacters !== item.content.length || item.estimatedTokens !== Math.ceil(item.content.length / 4)) return null;
    if (item.source.relativePath?.startsWith("/") || item.source.relativePath?.split(/[\\/]/).includes("..")) return null;
    if (item.source.sourceUrl !== undefined) {
      try { const url = new URL(item.source.sourceUrl); if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hostname !== item.source.hostname) return null; } catch { return null; }
    } else if (item.source.hostname !== undefined) return null;
    if (item.attachmentProvenance !== undefined && !["automatic", "user_attached"].includes(item.attachmentProvenance)) return null;
    if (item.staleState !== undefined && !["fresh", "stale", "keep_original", "unavailable"].includes(item.staleState)) return null;
    if (item.title !== undefined && (typeof item.title !== "string" || !item.title || item.title.length > 160)) return null;
    if (item.contentHash !== undefined && !/^[a-f0-9]{64}$/.test(item.contentHash)) return null;
    if (item.createdAt !== undefined && (!Number.isInteger(item.createdAt) || item.createdAt < 0)) return null;
    ids.add(item.id); total += item.content.length;
  }
  if (total !== context.totalCharacters || context.totalCharacters > context.limits.maximumTotalCharacters || context.estimatedTokens !== Math.ceil(total / 4) || context.containsCompleteFile !== context.items.some((item) => item.completeFile)) return null;
  return context as ProjectContextPackage;
}

/** Strict validation of the standalone Explain variant: user text only, no file-derived item, no file metadata. */
export function validateStandaloneExplainContext(value: unknown): StandaloneExplainContext | null {
  if (!value || typeof value !== "object") return null;
  const context = value as Partial<StandaloneExplainContext> & Record<string, unknown>;
  const allowedKeys = ["version", "standalone", "intent", "items", "omitted", "totalCharacters", "estimatedTokens", "limits", "containsCompleteFile"];
  if (Object.keys(context).some((key) => !allowedKeys.includes(key))) return null;
  if (context.standalone !== true || context.version !== PROJECT_CONTEXT_VERSION || context.intent?.mode !== "explain" || context.intent.instruction !== STANDALONE_EXPLAIN_INSTRUCTION) return null;
  if (!Array.isArray(context.items) || context.items.length !== 2 || !Array.isArray(context.omitted) || context.omitted.length !== 0 || context.containsCompleteFile !== false) return null;
  const [instruction, input] = context.items;
  const plain = (item: ProjectContextItem) => item && typeof item.content === "string" && item.content.length > 0 && item.source?.provenance === "user" &&
    Object.keys(item.source).length === 1 && !item.completeFile && !item.truncated && !item.redacted && item.estimatedCharacters === item.content.length && item.estimatedTokens === Math.ceil(item.content.length / 4) && typeof item.reason === "string" && item.reason.length <= 500;
  if (!plain(instruction) || !plain(input) || instruction.type !== "user_instruction" || instruction.content !== STANDALONE_EXPLAIN_INSTRUCTION || input.type !== "explain_input" || !input.content.trim() || input.id === instruction.id) return null;
  const limits = context.limits;
  if (!limits || !Number.isInteger(limits.maximumTotalCharacters) || limits.maximumTotalCharacters < 1_000 || limits.maximumTotalCharacters > OBSERVER_CONTEXT_CHARACTERS || limits.maximumRelatedFiles !== 0 || !Number.isInteger(limits.maximumCharactersPerFile) || limits.maximumCharactersPerFile < 500 || limits.maximumCharactersPerFile > 20_000) return null;
  const total = instruction.content.length + input.content.length;
  if (context.totalCharacters !== total || total > limits.maximumTotalCharacters || context.estimatedTokens !== Math.ceil(total / 4)) return null;
  return value as StandaloneExplainContext;
}
