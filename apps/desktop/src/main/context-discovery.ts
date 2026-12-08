// Local, deterministic discovery of two kinds of read-only evidence: likely definitions of functions called in the
// focused JavaScript/TypeScript code, and local scripts an active HTML file loads. It never writes, executes or calls
// a model. Every file is read through the caller's reader, which applies the workspace and privacy rules.
import { posix } from "node:path";
import { calledFunctionNames, topLevelFunctionDefinitions, type CalledName, type FunctionDefinition } from "../../../../src/lib/code-call-scope.ts";
import { fixSelectionRange } from "../shared/fix-code.ts";
import { offsetForPosition } from "../shared/ai-edit.ts";
import type { OmittedProjectContextItem, ProjectContextSeed } from "../shared/project-context.ts";
import { WorkspaceSearchService } from "./workspace-search.ts";

export const DISCOVERY_LIMITS = Object.freeze({
  names: 3,
  definitionsPerName: 2,
  definitions: 3,
  searchResults: 2_000,
  searchTimeoutMs: 3_000,
  filesExamined: 40,
  bytesExamined: 2 * 1024 * 1024,
  bytesPerFile: 256 * 1024,
  scripts: 8,
  linesBefore: 3,
  linesAfter: 2,
});

export interface ContextEvidence {
  kind: "definition" | "script";
  relativePath: string;
  content: string;
  lineStart: number;
  lineEnd: number;
  title: string;
  reason: string;
  truncated: boolean;
  completeFile: boolean;
}

export interface DiscoveryOptions {
  rootPath: string;
  seed: ProjectContextSeed;
  /** Returns null for anything missing, ignored, secret, excluded, binary or outside the workspace. */
  read: (relativePath: string) => Promise<{ content: string } | null>;
  /** Workspace-relative files a relative import specifier can refer to. */
  importTargets: (specifier: string) => string[];
  maximumCharacters: number;
}

export interface DiscoveryResult { evidence: ContextEvidence[]; omitted: OmittedProjectContextItem[] }

const SOURCE_FILE = /\.(?:js|mjs|jsx|ts|tsx)$/i;
const GENERATED_FILE = /(?:\.min\.m?js|\.d\.ts)$/i;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export async function discoverEvidence(options: DiscoveryOptions): Promise<DiscoveryResult> {
  if (options.seed.kind !== "code") return { evidence: [], omitted: [] };
  if (/\.html$/i.test(options.seed.activeRelativePath)) return htmlScripts(options);
  if (SOURCE_FILE.test(options.seed.activeRelativePath)) return calledDefinitions(options);
  return { evidence: [], omitted: [] };
}

/** Keeps whole lines only, so the reported line range always matches the content. */
function boundedLines(lines: readonly string[], from: number, to: number, maximum: number) {
  let end = from - 1, length = 0;
  for (let line = from; line <= to; line++) {
    const next = length + (line > from ? 1 : 0) + lines[line - 1].length;
    if (next > maximum) break;
    length = next; end = line;
  }
  return end < from ? null : { content: lines.slice(from - 1, end).join("\n"), lineStart: from, lineEnd: end, truncated: end < to };
}

function excerpt(content: string, from: number, to: number, maximum: number) {
  const lines = content.split(/\r?\n/);
  while (from < to && !lines[from - 1].trim()) from++;
  while (to > from && !lines[to - 1].trim()) to--;
  const bounded = boundedLines(lines, from, to, maximum);
  return bounded && { ...bounded, completeFile: bounded.content.trim() === content.replace(/\r\n/g, "\n").trim() };
}

// ── definitions of called functions ──────────────────────────────────────────────────────────────────────────────────

/** The selection when there is one; otherwise the diagnostic lines (Fix Code) or the cursor line. Never the whole file. */
function focus(seed: ProjectContextSeed): { ranges: { start: number; end: number }[]; where: (line: number) => string } {
  const lines = seed.content.split("\n");
  const lineRange = (line: number) => {
    const index = Math.min(lines.length, Math.max(1, line)) - 1;
    const start = lines.slice(0, index).reduce((total, value) => total + value.length + 1, 0);
    return { start, end: start + lines[index].length };
  };
  if (seed.selectedCode) {
    try {
      const range = fixSelectionRange(seed.content, seed.selectedCode, seed.selectionRange);
      const start = offsetForPosition(seed.content, range.start), end = offsetForPosition(seed.content, range.end);
      if (start !== null && end !== null) return { ranges: [{ start, end }], where: () => "called in the selection" };
    } catch { /* A stale or ambiguous selection yields no search terms. */ }
    return { ranges: [], where: () => "called in the selection" };
  }
  const diagnostics = seed.mode === "fix_error" ? (seed.fixDiagnostics ?? (seed.diagnostic ? [seed.diagnostic] : [])).slice(0, 3) : seed.diagnostic ? [seed.diagnostic] : [];
  const focused = diagnostics.length ? diagnostics.map((item) => item.line) : [seed.cursorLine];
  return { ranges: focused.map(lineRange), where: (line) => `called on line ${line}` };
}

function distance(activePath: string, candidate: string): number {
  const a = activePath.split("/").slice(0, -1), b = candidate.split("/").slice(0, -1);
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) common++;
  return a.length - common + (b.length - common);
}

/** Workspace files whose text looks like it declares one of the names; null if the safety time limit stopped it. */
async function searchDeclaringFiles(rootPath: string, names: readonly string[]): Promise<string[] | null> {
  const alternatives = names.map((name) => name.replaceAll("$", "\\$")).join("|");
  const search = new WorkspaceSearchService({ sortByPath: true });
  const paths = new Set<string>();
  const timer = setTimeout(() => search.cancel(), DISCOVERY_LIMITS.searchTimeoutMs);
  try {
    const completion = await search.search(rootPath, {
      searchId: "context-definitions",
      query: `(?:function\\s*\\*?\\s*(?:${alternatives})\\s*[(<]|(?:const|let|var)\\s+(?:${alternatives})\\s*[:=])`,
      caseSensitive: true,
      wholeWord: false,
      regularExpression: true,
      resultLimit: DISCOVERY_LIMITS.searchResults,
    }, (batch) => { for (const match of batch.matches) paths.add(match.relativePath); });
    return completion.cancelled ? null : Array.from(paths);
  } finally { clearTimeout(timer); }
}

async function calledDefinitions(options: DiscoveryOptions): Promise<DiscoveryResult> {
  const { seed } = options;
  const omitted: OmittedProjectContextItem[] = [];
  const { ranges, where } = focus(seed);
  if (!ranges.length) return { evidence: [], omitted };
  const calls = calledFunctionNames(seed.fileName, seed.content, ranges, DISCOVERY_LIMITS.names);
  if (!calls.length) return { evidence: [], omitted };

  const files = new Map<string, string | null>();
  let examined = 0, bytes = 0;
  const load = async (path: string) => {
    if (files.has(path)) return files.get(path)!;
    if (path === seed.activeRelativePath || !SOURCE_FILE.test(path) || GENERATED_FILE.test(path) || examined >= DISCOVERY_LIMITS.filesExamined) return null;
    const content = (await options.read(path))?.content ?? null;
    const size = content === null ? 0 : Buffer.byteLength(content, "utf8");
    const usable = content !== null && size <= DISCOVERY_LIMITS.bytesPerFile && bytes + size <= DISCOVERY_LIMITS.bytesExamined ? content : null;
    if (content !== null) examined++;
    if (usable !== null) bytes += size;
    files.set(path, usable);
    return usable;
  };

  interface Match extends FunctionDefinition { path: string; call: CalledName }
  const matches: Match[] = [];
  const definedIn = async (path: string, wanted: string, call: CalledName): Promise<Match | null> => {
    const content = await load(path);
    const definition = content === null ? undefined : topLevelFunctionDefinitions(path, content, new Set([wanted]))[0];
    return definition ? { ...definition, path, call } : null;
  };

  // A name the active file imports refers to that module: look there first.
  const unresolved: CalledName[] = [];
  for (const call of calls) {
    const specifier = call.imported?.specifier;
    if (specifier?.startsWith(".")) {
      let found: Match | null = null;
      for (const path of options.importTargets(specifier)) { found = await definedIn(path, call.imported!.exportedName, call); if (found) break; }
      if (found) { matches.push(found); continue; }
      unresolved.push(call); // A barrel or re-export: fall back to the workspace search.
    } else if (!specifier || /^(?:@\/|~\/|#)/.test(specifier)) unresolved.push(call); // Anything else is a package import.
  }

  const searchable = unresolved.filter((call) => call.imported?.exportedName !== "default");
  if (searchable.length) {
    const wanted = (call: CalledName) => call.imported?.exportedName ?? call.name;
    const paths = await searchDeclaringFiles(options.rootPath, searchable.map(wanted));
    if (paths === null) omitted.push({ type: "related_file", reason: "Definition search stopped at its time limit; no searched definitions were added." });
    const ranked = (paths ?? []).sort((a, b) => distance(seed.activeRelativePath, a) - distance(seed.activeRelativePath, b) || compare(a, b));
    for (const call of searchable) {
      let count = 0;
      for (const path of ranked) {
        const found = await definedIn(path, wanted(call), call);
        if (!found) continue;
        if (count >= DISCOVERY_LIMITS.definitionsPerName) { omitted.push({ type: "related_file", source: path, reason: `Further possible definition of ${call.name}; the per-name match limit was reached.` }); break; }
        matches.push(found); count++;
      }
    }
  }

  // Order by call site so every called name gets its best match before any name gets a second one.
  const rank = new Map<string, number>();
  const ordered = matches.map((match, order) => { const nth = rank.get(match.call.name) ?? 0; rank.set(match.call.name, nth + 1); return { match, nth, order }; })
    .sort((a, b) => a.nth - b.nth || a.order - b.order).map((entry) => entry.match);
  for (const extra of ordered.slice(DISCOVERY_LIMITS.definitions)) omitted.push({ type: "related_file", source: extra.path, reason: `Possible definition of ${extra.call.name}; the definition match limit was reached.` });

  // Overlapping excerpts of one file become a single item.
  const spans: { path: string; from: number; to: number; calls: CalledName[] }[] = [];
  for (const match of ordered.slice(0, DISCOVERY_LIMITS.definitions)) {
    const total = files.get(match.path)!.split(/\r?\n/).length;
    const from = Math.max(1, match.lineStart - DISCOVERY_LIMITS.linesBefore), to = Math.min(total, match.lineEnd + DISCOVERY_LIMITS.linesAfter);
    const overlapping = spans.find((span) => span.path === match.path && from <= span.to + 1 && to >= span.from - 1);
    if (overlapping) { overlapping.from = Math.min(overlapping.from, from); overlapping.to = Math.max(overlapping.to, to); overlapping.calls.push(match.call); }
    else spans.push({ path: match.path, from, to, calls: [match.call] });
  }

  const evidence: ContextEvidence[] = [];
  for (const span of spans) {
    const content = files.get(span.path)!;
    // When the surrounding lines do not fit, start at the definition itself.
    const definitionStart = Math.min(span.to, span.from + DISCOVERY_LIMITS.linesBefore);
    let part = excerpt(content, span.from, span.to, options.maximumCharacters);
    if (!part || part.truncated) part = excerpt(content, definitionStart, span.to, options.maximumCharacters) ?? part;
    if (!part) { omitted.push({ type: "related_file", source: span.path, reason: "The definition does not fit the per-related-file limit." }); continue; }
    const names = Array.from(new Set(span.calls.map((call) => call.name))).join(", ");
    evidence.push({
      kind: "definition", relativePath: span.path, ...part,
      title: `Possible definition: ${names}`.slice(0, 160),
      reason: `Possible definition of ${names}, ${where(span.calls[0].line)}.${part.truncated ? " Cut at the per-related-file limit." : ""}`.slice(0, 500),
    });
  }
  return { evidence, omitted };
}

// ── scripts loaded by the active HTML file ───────────────────────────────────────────────────────────────────────────

const attribute = (attributes: string, name: string) => {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(attributes);
  return match ? (match[1] ?? match[2] ?? match[3]).trim() : null;
};

/** `src` values of script elements, in document order. Comments and inline script bodies are skipped. */
export function scriptSources(html: string): string[] {
  const text = html.replace(/<!--[\s\S]*?(?:-->|$)/g, "");
  const tag = /<script(?=[\s/>])((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
  const sources: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = tag.exec(text)) !== null) {
    const type = attribute(match[1], "type")?.toLowerCase();
    const src = attribute(match[1], "src");
    if (src && (!type || type === "module" || /^(?:text|application)\/(?:java|ecma)script$/.test(type))) sources.push(src);
    const close = /<\/script\s*>/gi; close.lastIndex = tag.lastIndex;
    if (close.exec(text)) tag.lastIndex = close.lastIndex;
  }
  return sources;
}

async function htmlScripts(options: DiscoveryOptions): Promise<DiscoveryResult> {
  const { seed } = options;
  const evidence: ContextEvidence[] = [];
  const omitted: OmittedProjectContextItem[] = [];
  const skip = (source: string, reason: string) => omitted.push({ type: "related_file", source: source.slice(0, 500), reason });
  // A <base> element changes what relative paths mean; guessing would attach the wrong file.
  if (/<base\s[^>]*href\s*=/i.test(seed.content)) return { evidence, omitted: [{ type: "related_file", reason: "Script references not followed: the page sets <base href>." }] };
  const seen = new Set<string>();
  for (const raw of scriptSources(seed.content)) {
    // Remote, protocol-relative, data and other scheme URLs are never local files.
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\\\\)/i.test(raw)) continue;
    let path = raw.split(/[?#]/)[0].replaceAll("\\", "/");
    try { path = decodeURIComponent(path); } catch { /* Keep the literal text. */ }
    if (!path) continue;
    if (path.startsWith("/")) { skip(path, "Root-relative script path; the page's web root is unknown."); continue; }
    const resolved = posix.normalize(posix.join(posix.dirname(seed.activeRelativePath), path));
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    if (resolved === ".." || resolved.startsWith("../")) { skip(path, "Script reference points outside the workspace."); continue; }
    if (!SOURCE_FILE.test(resolved) || GENERATED_FILE.test(resolved)) { skip(resolved, "Unsupported or generated script target."); continue; }
    if (evidence.length >= DISCOVERY_LIMITS.scripts) { skip(resolved, "Script reference limit reached."); continue; }
    const file = await options.read(resolved);
    if (!file) { skip(resolved, "Script is missing, excluded, binary or unsafe."); continue; }
    if (!file.content.trim()) continue;
    const part = excerpt(file.content, 1, file.content.split(/\r?\n/).length, options.maximumCharacters);
    if (!part) { skip(resolved, "Script does not fit the per-related-file limit."); continue; }
    evidence.push({
      kind: "script", relativePath: resolved, ...part,
      title: "Loaded script",
      reason: `Loaded by ${seed.activeRelativePath} via <script src>.${part.truncated ? " Cut at the per-related-file limit." : ""}`.slice(0, 500),
    });
  }
  return { evidence, omitted };
}
