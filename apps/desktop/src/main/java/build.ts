// javac argument construction and diagnostic parsing. Every run compiles into a new empty folder,
// so a failed compilation has no older classes to fall back on.
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { stripAnsi } from "../../shared/ansi.ts";
import type { RunDiagnostic } from "../../shared/runner";

const quoteArgument = (value: string) => `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/** Contents of a javac @argfile; it keeps long file lists and paths with spaces off the command line. */
export function javacArgumentFile(rootPath: string, sourceRoot: string, files: readonly string[], outputDirectory: string): string {
  const args = [
    "-encoding", "UTF-8", "-g", "-proc:none", "-Xmaxerrs", "100",
    "-d", outputDirectory,
    "-classpath", outputDirectory,
    "-sourcepath", join(rootPath, sourceRoot),
    ...files.map((file) => join(rootPath, file)),
  ];
  return `${args.map(quoteArgument).join("\n")}\n`;
}

function workspaceRelative(rootPath: string, file: string): string | null {
  const path = relative(rootPath, resolve(rootPath, file));
  return !path || path.startsWith("..") || isAbsolute(path) ? null : path.split(sep).join("/");
}

export function parseJavacDiagnostics(rootPath: string, output: string): RunDiagnostic[] {
  const lines = output.split(/\r?\n/);
  const diagnostics: RunDiagnostic[] = [];
  for (let index = 0; index < lines.length && diagnostics.length < 100; index += 1) {
    const match = /^(.+\.java):(\d+): (?:error|warning): (.*)$/.exec(lines[index]);
    if (!match) continue;
    const relativePath = workspaceRelative(rootPath, match[1]);
    if (!relativePath) continue;
    let column = 1;
    for (let next = index + 1; next < Math.min(lines.length, index + 4); next += 1) {
      const caret = /^(\s*)\^\s*$/.exec(lines[next]);
      if (caret) { column = caret[1].length + 1; break; }
    }
    diagnostics.push({ relativePath, line: Number(match[2]), column, message: match[3], source: "java" });
  }
  return diagnostics;
}

/** Maps the first stack frame that belongs to a compiled source file. */
export function parseJavaStackTrace(sourceRoot: string, files: readonly string[], output: string): RunDiagnostic[] {
  const message = /^(?:Exception in thread "[^"]*" |Caused by: )(.+)$/m.exec(output)?.[1]?.trim();
  if (!message) return [];
  for (const frame of output.matchAll(/^\s*at (?:[\w.$-]+\/)?([\w$.]+)\.[\w$<>]+\(([\w$]+\.java):(\d+)\)/gm)) {
    const packagePath = frame[1].split(".").slice(0, -1).join("/");
    const relativePath = [sourceRoot, packagePath, frame[2]].filter(Boolean).join("/");
    if (files.includes(relativePath)) return [{ relativePath, line: Number(frame[3]), column: 1, message, source: "java" }];
  }
  return [];
}

export { stripAnsi };
