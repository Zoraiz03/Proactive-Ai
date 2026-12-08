// Which commands the Explorer offers for what was clicked, and where new items go.
import type { WorkspaceEntry } from "../../shared/workspace";

export type ExplorerCommand = "open" | "add-to-context" | "new-file" | "new-folder" | "rename" | "delete" | "refresh";

export type ExplorerMenuEntry = { command: ExplorerCommand; label: string; danger?: boolean } | "separator";

export function parentPath(relativePath: string): string {
  return relativePath.split("/").slice(0, -1).join("/");
}

/** Folder that receives a new item: the folder itself, a file's parent, or the workspace root. */
export function creationParent(entry: WorkspaceEntry | null): string {
  if (!entry) return "";
  return entry.kind === "directory" ? entry.relativePath : parentPath(entry.relativePath);
}

/** `entry` is null for the workspace row and empty tree space, so the root can never be renamed or deleted. */
export function explorerMenu(entry: WorkspaceEntry | null, canAddToContext: boolean): ExplorerMenuEntry[] {
  const create: ExplorerMenuEntry[] = [
    { command: "new-file", label: "New File…" },
    { command: "new-folder", label: "New Folder…" },
  ];
  if (!entry) return [...create, "separator", { command: "refresh", label: "Refresh" }];
  const groups: ExplorerMenuEntry[][] = entry.kind === "directory"
    ? [create]
    : [[{ command: "open", label: "Open" }, ...(canAddToContext ? [{ command: "add-to-context" as const, label: "Add to Context" }] : [])]];
  // The file service refuses to rename or delete symbolic links.
  if (!entry.isSymbolicLink) {
    groups.push([{ command: "rename", label: "Rename…" }, { command: "delete", label: "Delete…", danger: true }]);
  }
  return groups.flatMap((group, index) => (index === 0 ? group : ["separator" as const, ...group]));
}
