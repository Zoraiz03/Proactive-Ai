/**
 * Reads files that the retired browser workspace saved in this browser's localStorage, so people can take
 * them with them. Nothing here uploads, edits or deletes that data.
 *
 * The old store (zustand "persist") wrote `{ state: { files: [{ id, name, content, updatedAt }] }, version }`
 * under the key below. Code files hold raw source; document files hold the editor's HTML.
 */
export const LEGACY_STORAGE_KEY = "proactive-ai-workspace";

export interface LegacyFile {
  id: string;
  name: string;
  content: string;
  updatedAt: number;
}

const CODE_EXTENSIONS = new Set(["py", "js", "jsx", "ts", "tsx", "java", "cpp", "cc", "c", "h", "hpp", "json", "css", "html"]);
/** The two sample files the old workspace created for every new visitor. Untouched copies are not user data. */
const SEED_IDS = new Set(["seed-welcome", "seed-fib"]);

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

export function isDocumentFile(name: string): boolean {
  return !CODE_EXTENSIONS.has(extensionOf(name));
}

/** Files the person created or changed. Returns [] for missing, malformed or untouched data. */
export function parseLegacyFiles(raw: string | null): LegacyFile[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  const files = (parsed as { state?: { files?: unknown } } | null)?.state?.files;
  if (!Array.isArray(files)) return [];
  const result: LegacyFile[] = [];
  for (const item of files) {
    if (!item || typeof item !== "object") continue;
    const file = item as Partial<LegacyFile>;
    if (typeof file.id !== "string" || typeof file.name !== "string" || typeof file.content !== "string") continue;
    const updatedAt = typeof file.updatedAt === "number" ? file.updatedAt : 0;
    if (SEED_IDS.has(file.id) && updatedAt === 0) continue;
    result.push({ id: file.id, name: file.name, content: file.content, updatedAt });
  }
  return result;
}

/** A safe, unique file name for the archive. Document files are HTML, so they get an .html extension. */
export function exportNames(files: readonly LegacyFile[]): string[] {
  const used = new Set<string>();
  return files.map((file) => {
    let name = file.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim() || "untitled";
    if (isDocumentFile(name) && !/\.html?$/i.test(name)) name += ".html";
    let candidate = name;
    let counter = 2;
    while (used.has(candidate.toLowerCase())) {
      const dot = name.lastIndexOf(".");
      candidate = dot > 0 ? `${name.slice(0, dot)} (${counter})${name.slice(dot)}` : `${name} (${counter})`;
      counter += 1;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}
