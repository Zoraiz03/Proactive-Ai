// The part of a failed Java run that may be sent for an automatic explanation: one compiler diagnostic, or one
// uncaught exception with its stack. Never the rest of the terminal, which can echo what the user typed.
import { isAbsolute, relative, resolve, sep } from "node:path";
import { parseJavaStackTrace } from "./build.ts";

export interface JavaFailureEvidence {
  kind: "compile" | "runtime";
  /** Workspace file the line points to; for compiler errors this may not be the file that was run. */
  relativePath: string;
  line: number;
  message: string;
  /** Bounded text for the provider. */
  text: string;
  /** Current content of `relativePath`, so the request can quote an excerpt. */
  content: string;
}

export type JavaFailureText = Omit<JavaFailureEvidence, "content">;

const MAX_TEXT = 1_800;
const HEADER = /^(.+\.java):(\d+): (error|warning): (.*)$/;
const FRAME = /^\s+at \S/;
const CONTINUATION = /^(?:\s*\.\.\. \d+ (?:more|common frames omitted)|Caused by: |\s+Suppressed: )/;

function inWorkspace(rootPath: string, file: string): string | null {
  const path = relative(rootPath, resolve(rootPath, file));
  return !path || path.startsWith("..") || isAbsolute(path) ? null : path.split(sep).join("/");
}

/** The first javac error, with its source line and caret, using a workspace-relative file name. */
export function compileFailureText(rootPath: string, output: string): JavaFailureText | null {
  const lines = output.split(/\r?\n/);
  const starts: number[] = [];
  lines.forEach((text, index) => { if (HEADER.test(text)) starts.push(index); });
  const total = Number(/^(\d+) errors?$/m.exec(output)?.[1] ?? 0);
  for (const [position, start] of starts.entries()) {
    const match = HEADER.exec(lines[start])!;
    const relativePath = inWorkspace(rootPath, match[1]);
    if (match[3] !== "error" || !relativePath) continue;
    const end = Math.min(starts[position + 1] ?? lines.length, ...[...lines.keys()].filter((i) => i > start && /^(?:\d+ errors?|Compilation failed)/.test(lines[i])).slice(0, 1));
    const detail = lines.slice(start + 1, end).join("\n").trimEnd();
    const body = `${relativePath}:${match[2]}: error: ${match[4]}${detail ? `\n${detail}` : ""}`;
    const note = total > 1 ? `\n(javac reported ${total} errors; this is the first.)` : "";
    return {
      kind: "compile", relativePath, line: Number(match[2]), message: match[4],
      text: `javac compilation error. The program was not run.\n${body}${note}`.slice(0, MAX_TEXT),
    };
  }
  return null;
}

/** An uncaught exception from the program's terminal output, preferring a frame from the user's own files. */
export function runtimeFailureText(sourceRoot: string, files: readonly string[], output: string): JavaFailureText | null {
  const lines = output.split(/\r?\n/);
  let start = lines.findIndex((text) => /^Exception in thread "[^"]*" \S/.test(text));
  // A program that catches, prints the stack and exits with an error code.
  if (start < 0) start = lines.findIndex((text, i) => /^[\w$.]+(?:Exception|Error|Throwable)(?::.*)?$/.test(text) && FRAME.test(lines[i + 1] ?? ""));
  if (start < 0) return null;
  const block = [lines[start]];
  let seenFrame = false;
  for (let i = start + 1; i < lines.length && block.length < 400; i += 1) {
    if (FRAME.test(lines[i])) { seenFrame = true; block.push(lines[i]); }
    else if (CONTINUATION.test(lines[i])) block.push(lines[i]);
    // A message can continue over a few lines before the first frame.
    else if (!seenFrame && block.length < 6 && lines[i].trim()) block.push(lines[i]);
    else break;
  }
  // The stack parser reads the uncaught-exception form; give a printed exception the same shape.
  const normalised = /^Exception in thread /.test(block[0]) ? block : [`Exception in thread "main" ${block[0]}`, ...block.slice(1)];
  const located = parseJavaStackTrace(sourceRoot, [...files], normalised.join("\n"))[0];
  if (!located) return null;
  const marker = `(${located.relativePath.split("/").at(-1)}:${located.line})`;
  const workspaceFrame = block.find((text) => FRAME.test(text) && text.includes(marker));
  let text = block.join("\n");
  if (text.length > MAX_TEXT - 80) {
    // Keep the exception, then as many frames as fit, and never lose the one in the user's code.
    const kept: string[] = [];
    let size = 0;
    for (const text of block) { if (size + text.length + 1 > MAX_TEXT - 160) break; kept.push(text); size += text.length + 1; }
    if (workspaceFrame && !kept.includes(workspaceFrame)) kept.push("\t...", workspaceFrame);
    text = kept.join("\n");
  }
  return {
    kind: "runtime", relativePath: located.relativePath, line: located.line, message: located.message,
    text: `Java uncaught exception. The program compiled and ran, then failed.\n${text}`.slice(0, MAX_TEXT),
  };
}
