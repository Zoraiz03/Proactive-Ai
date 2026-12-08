// Milestone-one model of an ordinary Java workspace: every file's folder matches its package,
// so the "source root" is the folder above the package. Maven and Gradle projects are detected
// and reported as unsupported rather than guessed at.
import { readdir, readFile, stat } from "node:fs/promises";
import { join, posix } from "node:path";

export interface JavaSourceFile {
  relativePath: string;
  packageName: string;
  /** Workspace-relative folder above the package ("" is the workspace root); null if the folder does not match. */
  sourceRoot: string | null;
}

export interface BuildFile {
  tool: "Maven" | "Gradle";
  directory: string;
}

export interface JavaProjectScan {
  files: JavaSourceFile[];
  buildFiles: BuildFile[];
  truncated: boolean;
}

export type JavaRunPlan =
  | { ok: true; sourceRoot: string; mainClass: string; files: string[]; warnings: string[] }
  | { ok: false; error: string };

const SKIPPED = new Set(["node_modules", "dist", "build", "target", "out"]);
const BUILD_FILES: Record<string, BuildFile["tool"]> = {
  "pom.xml": "Maven",
  "build.gradle": "Gradle",
  "build.gradle.kts": "Gradle",
  "settings.gradle": "Gradle",
  "settings.gradle.kts": "Gradle",
};
const MAX_FILES = 2_000;
const MAX_DIRECTORIES = 4_000;
const MAX_DEPTH = 24;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

export const LAYOUT_RULE = "Java support currently expects each file's folder to match its package (package demo; → …/demo/App.java).";

export function parsePackageName(content: string): string {
  // Remove comments and literals so a "package" inside them is not mistaken for the declaration.
  const code = content.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, " ");
  const match = /(?:^|[;\s)])package\s+([\p{L}_$][\p{L}\p{N}_$]*(?:\s*\.\s*[\p{L}_$][\p{L}\p{N}_$]*)*)\s*;/u.exec(code);
  return match ? match[1].replace(/\s+/g, "") : "";
}

export function sourceRootFor(relativePath: string, packageName: string): string | null {
  const directory = posix.dirname(relativePath) === "." ? "" : posix.dirname(relativePath);
  if (!packageName) return directory;
  const expected = packageName.split(".").join("/");
  if (directory === expected) return "";
  return directory.endsWith(`/${expected}`) ? directory.slice(0, -expected.length - 1) : null;
}

const isInside = (path: string, directory: string) => directory === "" || path === directory || path.startsWith(`${directory}/`);

export function buildToolFor(relativePath: string, buildFiles: readonly BuildFile[]): BuildFile | null {
  return buildFiles.find((build) => isInside(relativePath, build.directory)) ?? null;
}

export function unsupportedBuildMessage(build: BuildFile): string {
  return `${build.tool} project detected${build.directory ? ` in ${build.directory}/` : ""}. ${build.tool} projects are not supported yet; use the Terminal to build and run them.`;
}

export async function scanJavaProject(rootPath: string): Promise<JavaProjectScan> {
  const files: JavaSourceFile[] = [];
  const buildFiles: BuildFile[] = [];
  let truncated = false;
  let directories = 0;
  const walk = async (directory: string, depth: number): Promise<void> => {
    if (depth > MAX_DEPTH || ++directories > MAX_DIRECTORIES) { truncated = true; return; }
    const entries = await readdir(join(rootPath, directory), { withFileTypes: true }).catch(() => []);
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const relativePath = directory ? `${directory}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!entry.name.startsWith(".") && !SKIPPED.has(entry.name.toLowerCase())) await walk(relativePath, depth + 1);
      } else if (entry.isFile()) {
        const tool = BUILD_FILES[entry.name];
        if (tool) buildFiles.push({ tool, directory });
        if (!entry.name.endsWith(".java")) continue;
        if (files.length >= MAX_FILES) { truncated = true; continue; }
        const absolute = join(rootPath, relativePath);
        const content = (await stat(absolute)).size > MAX_FILE_BYTES ? "" : await readFile(absolute, "utf8");
        const packageName = parsePackageName(content);
        files.push({ relativePath, packageName, sourceRoot: sourceRootFor(relativePath, packageName) });
      }
    }
  };
  await walk("", 0);
  buildFiles.sort((a, b) => a.directory.length - b.directory.length);
  return { files, buildFiles, truncated };
}

/** Source roots for the language server. Roots proved by a package declaration win over default-package folders. */
export function languageServerSourceRoots(scan: JavaProjectScan): string[] {
  const roots: string[] = [];
  const overlaps = (candidate: string) => roots.some((root) => isInside(candidate, root) || isInside(root, candidate));
  const usable = scan.files.filter((file) => file.sourceRoot !== null && !buildToolFor(file.relativePath, scan.buildFiles));
  const byDepth = (list: JavaSourceFile[]) => list.map((file) => file.sourceRoot!).sort((a, b) => a.length - b.length);
  for (const root of [...byDepth(usable.filter((file) => file.packageName)), ...byDepth(usable.filter((file) => !file.packageName))]) {
    if (!overlaps(root)) roots.push(root);
  }
  return roots;
}

export function fileNotice(relativePath: string, content: string, buildFiles: readonly BuildFile[]): string | null {
  const build = buildToolFor(relativePath, buildFiles);
  if (build) return unsupportedBuildMessage(build);
  const name = posix.basename(relativePath);
  if (name === "module-info.java") return "Java modules (module-info.java) are not supported yet.";
  const packageName = parsePackageName(content);
  if (sourceRootFor(relativePath, packageName) === null) {
    return `This file declares package ${packageName} but is not in a ${packageName.split(".").join("/")}/ folder. ${LAYOUT_RULE}`;
  }
  return null;
}

export function planJavaRun(scan: JavaProjectScan, entryPath: string): JavaRunPlan {
  const build = buildToolFor(entryPath, scan.buildFiles);
  if (build) return { ok: false, error: unsupportedBuildMessage(build) };
  const entry = scan.files.find((file) => file.relativePath === entryPath);
  if (!entry) return { ok: false, error: "This Java file is outside the folders the runner can compile (hidden, build, dist, out and target folders are skipped)." };
  const name = posix.basename(entryPath, ".java");
  if (name === "module-info" || name === "package-info") return { ok: false, error: `${name}.java is not a program entry point.` };
  if (entry.sourceRoot === null) return { ok: false, error: fileNotice(entryPath, `package ${entry.packageName};`, [])! };
  if (scan.truncated) return { ok: false, error: `This workspace is too large for Run (more than ${MAX_FILES} Java files or very deep folders). Open the source folder instead.` };
  const root = entry.sourceRoot;
  const sources = scan.files.filter((file) => file.sourceRoot === root && !buildToolFor(file.relativePath, scan.buildFiles));
  if (scan.files.some((file) => file.relativePath === (root ? `${root}/module-info.java` : "module-info.java"))) {
    return { ok: false, error: "Java modules (module-info.java) are not supported yet." };
  }
  const warnings = scan.files
    .filter((file) => file.sourceRoot === null && isInside(file.relativePath, root))
    .map((file) => `Not compiled: ${file.relativePath} declares package ${file.packageName}, which does not match its folder.`);
  return {
    ok: true,
    sourceRoot: root,
    mainClass: entry.packageName ? `${entry.packageName}.${name}` : name,
    files: sources.map((file) => file.relativePath),
    warnings,
  };
}
