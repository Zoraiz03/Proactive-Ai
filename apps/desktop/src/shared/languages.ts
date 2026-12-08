const MONACO_LANGUAGES: Readonly<Record<string, string>> = {
  ".js": "javascript",
  ".mjs": "javascript",
  ".jsx": "javascript",
  ".ts": "typescript",
  ".tsx": "typescript",
  ".py": "python",
  ".java": "java",
  ".c": "c",
  ".cpp": "cpp",
  ".h": "c",
  ".html": "html",
  ".css": "css",
  ".json": "json",
  ".md": "markdown",
  ".mdx": "markdown",
  ".txt": "plaintext",
  ".yml": "yaml",
  ".yaml": "yaml",
};

/** The extensions the editor can open; the same list the file service reads and writes. */
export function isEditorTextFile(fileName: string): boolean {
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex >= 0 && Object.hasOwn(MONACO_LANGUAGES, fileName.slice(dotIndex).toLowerCase());
}

export function monacoLanguageForFile(fileName: string): string {
  const dotIndex = fileName.lastIndexOf(".");
  const extension = dotIndex >= 0 ? fileName.slice(dotIndex).toLowerCase() : "";
  return MONACO_LANGUAGES[extension] ?? "plaintext";
}
