/** Short file-type label for the Explorer and editor tabs; empty means the plain file icon. */
export function fileBadge(name: string): string {
  const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  if (["js", "jsx", "mjs"].includes(extension)) return "JS";
  if (["ts", "tsx"].includes(extension)) return "TS";
  if (["md", "mdx"].includes(extension)) return "MD";
  if (extension === "json") return "{}";
  return ({ py: "PY", java: "J", html: "<>", css: "#", yml: "Y", yaml: "Y" } as Record<string, string>)[extension] ?? "";
}
