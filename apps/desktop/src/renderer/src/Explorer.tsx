import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import ContextMenu, { type ContextMenuItem } from "./ContextMenu";
import { creationParent, explorerMenu, parentPath, type ExplorerCommand } from "./explorer-actions";
import { ChevronIcon, CollapseAllIcon, FileIcon, FolderIcon, NewFileIcon, NewFolderIcon, RefreshIcon } from "./ExplorerIcons";
import { fileBadge } from "./file-badge";
import { workspaceEntryContainsPath } from "../../shared/workspace-paths";
import type {
  OpenWorkspace,
  WorkspaceChangeBatch,
  WorkspaceEntry,
} from "../../shared/workspace";

interface DeleteImpact {
  openCount: number;
  dirtyCount: number;
}

/** Where a menu was asked for, and the row that gets focus back. */
interface MenuRequest {
  x: number;
  y: number;
  origin: HTMLElement | null;
}

const isMac = () => /Mac/i.test(navigator.platform);
const isMenuKey = (event: ReactKeyboardEvent) => event.key === "ContextMenu" || (event.shiftKey && event.key === "F10");

function menuRequestFrom(event: ReactMouseEvent): MenuRequest {
  const row = (event.target as HTMLElement).closest<HTMLElement>("button");
  return { x: event.clientX, y: event.clientY, origin: row };
}

function menuRequestBelow(element: HTMLElement): MenuRequest {
  const box = element.getBoundingClientRect();
  return { x: box.left + 24, y: box.bottom, origin: element };
}

interface TreeEntryProps {
  gitMarks: ReadonlyMap<string, string>;
  menuPath: string | null;
  onMenu: (entry: WorkspaceEntry, request: MenuRequest) => void;
  entry: WorkspaceEntry;
  depth: number;
  activeFilePath: string | null;
  selectedPath: string | null;
  revealPath: string | null;
  expandedPaths: ReadonlySet<string>;
  refreshVersion: number;
  onExpandedChange: (relativePath: string, expanded: boolean) => void;
  onSelectEntry: (entry: WorkspaceEntry) => void;
  onSelectFile: (entry: WorkspaceEntry) => void;
}

function TreeEntry({
  entry,
  depth,
  activeFilePath,
  selectedPath,
  revealPath,
  expandedPaths,
  refreshVersion,
  onExpandedChange,
  onSelectEntry,
  onSelectFile,
  menuPath,
  onMenu,
  gitMarks,
}: TreeEntryProps) {
  const [children, setChildren] = useState<WorkspaceEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const expanded = expandedPaths.has(entry.relativePath);

  const loadChildren = useCallback(async () => {
    if (entry.kind !== "directory") return;
    setLoading(true);
    setError(null);
    const result = await window.workspace.readDirectory(entry.relativePath);
    setLoading(false);
    if (result.ok) setChildren(result.value);
    else setError(result.error);
  }, [entry.kind, entry.relativePath]);

  const expand = async () => {
    if (entry.kind !== "directory") return;
    onExpandedChange(entry.relativePath, true);
    if (children === null && !loading) await loadChildren();
  };

  const toggle = async () => {
    onSelectEntry(entry);
    if (entry.kind !== "directory") return;
    if (expanded) {
      onExpandedChange(entry.relativePath, false);
      return;
    }
    await expand();
  };

  useEffect(() => {
    if (
      entry.kind === "directory" &&
      revealPath &&
      (revealPath === entry.relativePath || revealPath.startsWith(`${entry.relativePath}/`))
    ) {
      void expand();
    }
  }, [entry.kind, entry.relativePath, revealPath]);

  useEffect(() => {
    if (expanded) void loadChildren();
  }, [expanded, loadChildren, refreshVersion]);

  const isSelected = selectedPath === entry.relativePath;
  const isDirectory = entry.kind === "directory";
  const isActive = !isDirectory && activeFilePath === entry.relativePath;
  const badge = isDirectory ? "" : fileBadge(entry.name);
  const mark = isDirectory ? undefined : gitMarks.get(entry.relativePath);

  return (
    <li
      className="tree-entry"
      // The innermost entry wins; "Empty folder" and loading rows belong to their folder.
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onMenu(entry, menuRequestFrom(event));
      }}
    >
      <button
        type="button"
        className={["tree-row", !isDirectory && "file-row", isActive && "active", isSelected && "selected", menuPath === entry.relativePath && "menu-target"].filter(Boolean).join(" ")}
        style={{ paddingLeft: 8 + depth * 12 }}
        data-path={entry.relativePath}
        title={entry.relativePath}
        aria-expanded={isDirectory ? expanded : undefined}
        aria-current={isActive ? "page" : undefined}
        onClick={(event) => {
          // Control-click is the secondary click on macOS; it must not also open or toggle.
          if (event.ctrlKey && isMac()) return;
          if (isDirectory) { void toggle(); return; }
          onSelectEntry(entry);
          onSelectFile(entry);
        }}
        onKeyDown={(event) => {
          if (!isMenuKey(event)) return;
          event.preventDefault();
          event.stopPropagation();
          onMenu(entry, menuRequestBelow(event.currentTarget));
        }}
      >
        {isDirectory ? (
          <><span className="tree-icon" aria-hidden="true"><ChevronIcon open={expanded} /></span><span className="tree-icon folder-icon" aria-hidden="true"><FolderIcon /></span></>
        ) : badge ? (
          // Drawn from an attribute so the row's text is just the file name.
          <span className="tree-icon file-badge" data-badge={badge} aria-hidden="true" />
        ) : (
          <span className="tree-icon" aria-hidden="true"><FileIcon /></span>
        )}
        <span className="tree-name">{entry.name}</span>
        {entry.isSymbolicLink && <span className="symlink-mark">↗</span>}
        {mark && <span className="git-mark" data-mark={mark} title={`Git status: ${mark}`} />}
      </button>

      {expanded && (
        <div className="tree-children">
          {loading && children === null && <p className="tree-message" style={{ paddingLeft: 40 + depth * 12 }}>Loading…</p>}
          {error && <p className="tree-message tree-error" style={{ paddingLeft: 40 + depth * 12 }}>{error}</p>}
          {!loading && !error && children?.length === 0 && (
            <p className="tree-message" style={{ paddingLeft: 40 + depth * 12 }}>Empty folder</p>
          )}
          {children && children.length > 0 && (
            <ul>
              {children.map((child) => (
                <TreeEntry
                  key={child.relativePath}
                  entry={child}
                  depth={depth + 1}
                  activeFilePath={activeFilePath}
                  selectedPath={selectedPath}
                  revealPath={revealPath}
                  expandedPaths={expandedPaths}
                  refreshVersion={refreshVersion}
                  onExpandedChange={onExpandedChange}
                  onSelectEntry={onSelectEntry}
                  onSelectFile={onSelectFile}
                  menuPath={menuPath}
                  onMenu={onMenu}
                  gitMarks={gitMarks}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

type OperationDialog =
  | { kind: "create-file" | "create-directory"; parentRelativePath: string }
  | { kind: "rename"; entry: WorkspaceEntry }
  | { kind: "delete"; entry: WorkspaceEntry; impact: DeleteImpact };

interface ExplorerProps {
  openedWorkspace: OpenWorkspace | null;
  workspaceOpen: boolean;
  activeFilePath: string | null;
  onSelectFile: (entry: WorkspaceEntry) => void;
  onBeforeWorkspaceOpen: () => Promise<boolean>;
  onWorkspaceOpened: (workspace: OpenWorkspace) => void;
  onEntryRenamed: (oldRelativePath: string, entry: WorkspaceEntry) => void;
  onEntryDeleted: (relativePath: string, kind: WorkspaceEntry["kind"]) => void;
  getDeleteImpact: (entry: WorkspaceEntry) => DeleteImpact;
  externalChanges: WorkspaceChangeBatch | null;
  onStatus: (message: string, kind?: "info" | "success" | "error") => void;
  commandRequest: { token: number; action: "open-folder" | "new-file" | "new-folder" } | null;
  confirmBeforeDelete: boolean;
  revealRequest?: { relativePath: string; token: number } | null;
  gitMarks?: ReadonlyMap<string, string>;
  canAddToContext: (entry: WorkspaceEntry) => boolean;
  onAddFileToContext: (entry: WorkspaceEntry) => void;
}

type OpenMenu = MenuRequest & ({ kind: "overflow" } | { kind: "tree"; entry: WorkspaceEntry | null });

export default function Explorer({
  openedWorkspace,
  workspaceOpen,
  activeFilePath,
  onSelectFile,
  onBeforeWorkspaceOpen,
  onWorkspaceOpened,
  onEntryRenamed,
  onEntryDeleted,
  getDeleteImpact,
  externalChanges,
  onStatus,
  commandRequest,
  confirmBeforeDelete,
  revealRequest,
  canAddToContext,
  onAddFileToContext,
  gitMarks = new Map(),
}: ExplorerProps) {
  const [workspace, setWorkspace] = useState<OpenWorkspace | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => new Set());
  const [selectedEntry, setSelectedEntry] = useState<WorkspaceEntry | null>(null);
  const [revealPath, setRevealPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<OperationDialog | null>(null);
  const [dialogName, setDialogName] = useState("");
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [externalStatus, setExternalStatus] = useState<string | null>(null);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [rootExpanded, setRootExpanded] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const menuOrigin = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!workspaceOpen) {
      setWorkspace(null);
      setSelectedEntry(null);
      setExpandedPaths(new Set());
      setMenu(null);
      return;
    }
    if (!openedWorkspace) return;
    setWorkspace(openedWorkspace);
    setSelectedEntry(null);
    setRevealPath(null);
    setExpandedPaths(new Set());
    setRefreshVersion((version) => version + 1);
    setError(null);
    setMenu(null);
    setRootExpanded(true);
  }, [openedWorkspace, workspaceOpen]);

  useEffect(() => {
    if (!workspace || !revealRequest) return;
    const name = revealRequest.relativePath.split("/").at(-1) ?? revealRequest.relativePath;
    setRevealPath(revealRequest.relativePath);
    setRootExpanded(true);
    setSelectedEntry({ name, relativePath: revealRequest.relativePath, kind: "file", isSymbolicLink: false });
  }, [revealRequest?.token, workspace]);

  const openFolder = async () => {
    if (loading || !(await onBeforeWorkspaceOpen())) return;
    setLoading(true);
    setError(null);
    const result = await window.workspace.openFolder();
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (result.value) {
      onWorkspaceOpened(result.value);
    }
  };

  const refreshWorkspace = async (entryToReveal: WorkspaceEntry | null, reveal = true) => {
    if (!workspace) return false;
    const result = await window.workspace.readDirectory("");
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    setWorkspace({ ...workspace, entries: result.value });
    setSelectedEntry(entryToReveal);
    setRevealPath(reveal ? entryToReveal?.relativePath ?? null : null);
    if (entryToReveal && reveal) {
      setRootExpanded(true);
      const segments = parentPath(entryToReveal.relativePath).split("/").filter(Boolean);
      setExpandedPaths((current) => {
        const next = new Set(current);
        for (let index = 1; index <= segments.length; index += 1) {
          next.add(segments.slice(0, index).join("/"));
        }
        return next;
      });
    }
    setRefreshVersion((version) => version + 1);
    return true;
  };

  const setEntryExpanded = useCallback((relativePath: string, expanded: boolean) => {
    setExpandedPaths((current) => {
      const next = new Set(current);
      if (expanded) next.add(relativePath);
      else next.delete(relativePath);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!workspace || !externalChanges) return;
    let cancelled = false;
    const refreshFromDisk = async () => {
      const result = await window.workspace.readDirectory("");
      if (cancelled) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setWorkspace((current) => current ? { ...current, entries: result.value } : current);
      setRefreshVersion((version) => version + 1);
      setSelectedEntry((current) => {
        if (!current) return current;
        const wasDeleted = externalChanges.changes.some((change) =>
          change.type === "deleted" &&
          (current.relativePath === change.relativePath ||
            (change.kind === "directory" && current.relativePath.startsWith(`${change.relativePath}/`)))
        );
        return wasDeleted ? null : current;
      });
      setExternalStatus("Workspace updated externally.");
    };
    void refreshFromDisk();
    const statusTimer = window.setTimeout(() => setExternalStatus(null), 3500);
    return () => {
      cancelled = true;
      window.clearTimeout(statusTimer);
    };
  }, [externalChanges]);

  /** Rereads the disk, keeping expanded folders and the selection wherever they still exist. */
  const refreshTree = async () => {
    if (!workspace || refreshing) return;
    setRefreshing(true);
    setError(null);
    const root = await window.workspace.readDirectory("");
    if (!root.ok) {
      setError(root.error);
      setRefreshing(false);
      return;
    }
    const listings = new Map<string, WorkspaceEntry[]>([["", root.value]]);
    const missing = new Set<string>();
    for (const path of [...expandedPaths].sort()) {
      const listing = await window.workspace.readDirectory(path);
      if (listing.ok) listings.set(path, listing.value);
      else missing.add(path);
    }
    let selection = selectedEntry;
    if (selection) {
      const parent = parentPath(selection.relativePath);
      const siblings: WorkspaceEntry[] = listings.get(parent) ?? await window.workspace.readDirectory(parent).then((result) => (result.ok ? result.value : []));
      selection = siblings.find((entry) => entry.relativePath === selectedEntry!.relativePath) ?? null;
    }
    setWorkspace((current) => (current ? { ...current, entries: root.value } : current));
    setExpandedPaths((current) => new Set([...current].filter((path) => !missing.has(path))));
    setSelectedEntry(selection);
    setRevealPath(null);
    setRefreshVersion((version) => version + 1);
    setRefreshing(false);
  };

  const collapseAll = () => {
    setExpandedPaths(new Set());
    // A pending reveal would reopen folders as soon as their parent is expanded again.
    setRevealPath(null);
    setRootExpanded(true);
    // Keep the selection on something visible, so toolbar actions have an obvious target.
    setSelectedEntry((current) => {
      if (!current?.relativePath.includes("/")) return current;
      const top = current.relativePath.split("/")[0];
      return workspace?.entries.find((entry) => entry.relativePath === top) ?? null;
    });
  };

  const startCreate = (kind: "create-file" | "create-directory", parentRelativePath = creationParent(selectedEntry)) => {
    setDialog({ kind, parentRelativePath });
    setDialogName("");
    setDialogError(null);
  };

  useEffect(() => {
    if (!commandRequest) return;
    if (commandRequest.action === "open-folder") void openFolder();
    else startCreate(commandRequest.action === "new-file" ? "create-file" : "create-directory");
  }, [commandRequest?.token]);

  // Rename and delete take the clicked entry; they never read the selection.
  const startRename = (entry: WorkspaceEntry) => {
    setDialog({ kind: "rename", entry });
    setDialogName(entry.name);
    setDialogError(null);
  };

  const selectionAfterDelete = (deleted: WorkspaceEntry) =>
    selectedEntry && !workspaceEntryContainsPath(selectedEntry.relativePath, deleted.relativePath, deleted.kind) ? selectedEntry : null;

  const deleteEntry = async (entry: WorkspaceEntry) => {
    const result = await window.workspace.deleteEntry(entry.relativePath);
    if (!result.ok) { setError(result.error); return; }
    onEntryDeleted(entry.relativePath, entry.kind);
    if (!(await refreshWorkspace(selectionAfterDelete(entry), false))) return;
    onStatus(`Deleted ${entry.relativePath}.`, "success");
  };

  const startDelete = (entry: WorkspaceEntry) => {
    if (!confirmBeforeDelete && getDeleteImpact(entry).dirtyCount === 0) {
      void deleteEntry(entry);
      return;
    }
    setDialog({ kind: "delete", entry, impact: getDeleteImpact(entry) });
    setDialogError(null);
  };

  const submitDialog = async () => {
    if (!dialog || dialogBusy) return;
    setDialogBusy(true);
    setDialogError(null);

    if (dialog.kind === "create-file" || dialog.kind === "create-directory") {
      const result = await window.workspace.createEntry({
        parentRelativePath: dialog.parentRelativePath,
        name: dialogName,
        kind: dialog.kind === "create-file" ? "file" : "directory",
      });
      setDialogBusy(false);
      if (!result.ok) {
        setDialogError(result.error);
        return;
      }
      if (!(await refreshWorkspace(result.value))) return;
      setDialog(null);
      onStatus(`Created ${result.value.relativePath}.`, "success");
      if (result.value.kind === "file") onSelectFile(result.value);
      return;
    }

    if (dialog.kind === "rename") {
      const oldRelativePath = dialog.entry.relativePath;
      const result = await window.workspace.renameEntry({
        relativePath: oldRelativePath,
        newName: dialogName,
      });
      setDialogBusy(false);
      if (!result.ok) {
        setDialogError(result.error);
        return;
      }
      onEntryRenamed(oldRelativePath, result.value);
      if (!(await refreshWorkspace(result.value))) return;
      setDialog(null);
      onStatus(`Renamed ${oldRelativePath} to ${result.value.relativePath}.`, "success");
      return;
    }

    if (dialog.kind !== "delete") return;
    const entry = dialog.entry;
    const result = await window.workspace.deleteEntry(entry.relativePath);
    setDialogBusy(false);
    if (!result.ok) {
      setDialogError(result.error);
      return;
    }
    onEntryDeleted(entry.relativePath, entry.kind);
    if (!(await refreshWorkspace(selectionAfterDelete(entry), false))) return;
    setDialog(null);
    onStatus(`Deleted ${entry.relativePath}.`, "success");
  };

  const closeDialog = () => {
    if (dialogBusy) return;
    setDialog(null);
    setDialogError(null);
  };

  const openMenu = (next: OpenMenu) => {
    menuOrigin.current = next.origin;
    setMenu(next);
  };

  const closeMenu = () => {
    setMenu(null);
    const origin = menuOrigin.current;
    if (origin?.isConnected) origin.focus({ preventScroll: true });
  };

  const runCommand = (command: ExplorerCommand, entry: WorkspaceEntry | null) => {
    if (command === "new-file" || command === "new-folder") {
      startCreate(command === "new-file" ? "create-file" : "create-directory", creationParent(entry));
    } else if (command === "refresh") {
      void refreshTree();
    } else if (!entry) {
      return;
    } else if (command === "open") {
      setSelectedEntry(entry);
      onSelectFile(entry);
    } else if (command === "add-to-context") {
      onAddFileToContext(entry);
    } else if (command === "rename") {
      startRename(entry);
    } else {
      startDelete(entry);
    }
  };

  const menuItems: ContextMenuItem[] = !menu ? [] : menu.kind === "overflow"
    ? [
        { label: "Open Folder…", onSelect: () => void openFolder() },
        // Also here because the Refresh icon is hidden when the sidebar is very narrow.
        ...(workspace ? ["separator" as const, { label: "Refresh", onSelect: () => void refreshTree() }] : []),
      ]
    : explorerMenu(menu.entry, Boolean(menu.entry && canAddToContext(menu.entry))).map((item) =>
        item === "separator" ? item : { label: item.label, danger: item.danger, onSelect: () => runCommand(item.command, menu.entry) });
  const menuPath = menu?.kind === "tree" ? menu.entry?.relativePath ?? null : null;
  const openRootMenu = (request: MenuRequest) => openMenu({ kind: "tree", entry: null, ...request });

  return (
    <div className="explorer-content">
      <div className="sidebar-heading explorer-heading">
        <span>Explorer</span>
        {workspace && (
          <div className="workspace-toolbar" role="toolbar" aria-label="Workspace actions">
            <button type="button" className="explorer-icon-button" aria-label="New File" title="New File" onClick={() => startCreate("create-file")}><NewFileIcon /></button>
            <button type="button" className="explorer-icon-button" aria-label="New Folder" title="New Folder" onClick={() => startCreate("create-directory")}><NewFolderIcon /></button>
            <button type="button" className="explorer-icon-button toolbar-refresh" aria-label="Refresh Explorer" title="Refresh Explorer" disabled={refreshing} onClick={() => void refreshTree()}><RefreshIcon /></button>
            <button type="button" className="explorer-icon-button" aria-label="Collapse All Folders" title="Collapse All Folders" onClick={collapseAll}><CollapseAllIcon /></button>
          </div>
        )}
        <button
          type="button"
          className="explorer-icon-button"
          aria-label="More actions"
          title="More actions"
          aria-haspopup="menu"
          aria-expanded={menu?.kind === "overflow"}
          onClick={(event) => openMenu({ kind: "overflow", ...menuRequestBelow(event.currentTarget) })}
        >
          …
        </button>
      </div>

      {error && <div className="explorer-error" role="alert">{error}</div>}
      {externalStatus && <div className="external-status" role="status">{externalStatus}</div>}

      {!workspace && (
        <div className="explorer-empty">
          <p>Open a local project to browse its files.</p>
          <button type="button" className="open-folder-button" onClick={() => void openFolder()} disabled={loading}>
            {loading ? "Opening…" : "Open Folder"}
          </button>
        </div>
      )}

      {workspace && (
        <>
          <div className="workspace-row" onContextMenu={(event) => { event.preventDefault(); openRootMenu(menuRequestFrom(event)); }}>
            <button
              type="button"
              className="workspace-toggle"
              aria-expanded={rootExpanded}
              title={workspace.name}
              onClick={(event) => { if (!(event.ctrlKey && isMac())) setRootExpanded((current) => !current); }}
              onKeyDown={(event) => {
                if (!isMenuKey(event)) return;
                event.preventDefault();
                openRootMenu(menuRequestBelow(event.currentTarget));
              }}
            >
              <ChevronIcon open={rootExpanded} />
              <span className="workspace-name">{workspace.name}</span>
            </button>
          </div>
          <div
            className="workspace-tree"
            onContextMenu={(event) => { event.preventDefault(); openRootMenu(menuRequestFrom(event)); }}
          >
            {!rootExpanded ? null : workspace.entries.length === 0 ? (
              <p className="tree-message root-empty">This folder is empty.</p>
            ) : (
              <ul>
                {workspace.entries.map((entry) => (
                  <TreeEntry
                    key={entry.relativePath}
                    entry={entry}
                    depth={0}
                    activeFilePath={activeFilePath}
                    selectedPath={selectedEntry?.relativePath ?? null}
                    revealPath={revealPath}
                    expandedPaths={expandedPaths}
                    refreshVersion={refreshVersion}
                    onExpandedChange={setEntryExpanded}
                    onSelectEntry={setSelectedEntry}
                    onSelectFile={onSelectFile}
                    menuPath={menuPath}
                    gitMarks={gitMarks}
                    onMenu={(target, request) => openMenu({ kind: "tree", entry: target, ...request })}
                  />
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {menu && (
        <ContextMenu
          label={menu.kind === "overflow" ? "Explorer actions" : `Actions for ${menu.entry?.relativePath ?? workspace?.name ?? "workspace"}`}
          x={menu.x}
          y={menu.y}
          items={menuItems}
          onClose={closeMenu}
        />
      )}

      {dialog && (
        <div className="dialog-backdrop explorer-dialog-backdrop" role="presentation">
          <section className="unsaved-dialog operation-dialog" role="dialog" aria-modal="true" aria-labelledby="workspace-operation-title" tabIndex={-1}>
            {dialog.kind === "delete" ? (
              <>
                <h2 id="workspace-operation-title">Delete {dialog.entry.kind}?</h2>
                <p>
                  Permanently delete <strong>{dialog.entry.relativePath}</strong>? Non-empty
                  folders will be refused.
                </p>
                {dialog.impact.openCount > 0 && (
                  <p className="delete-warning">
                    This will close {dialog.impact.openCount} open tab
                    {dialog.impact.openCount === 1 ? "" : "s"}
                    {dialog.impact.dirtyCount > 0
                      ? ` and discard unsaved changes in ${dialog.impact.dirtyCount}.`
                      : "."}
                  </p>
                )}
              </>
            ) : (
              <>
                <h2 id="workspace-operation-title">{dialog.kind === "rename" ? "Rename item" : dialog.kind === "create-file" ? "New file" : "New folder"}</h2>
                <p>
                  {dialog.kind === "rename"
                    ? `Enter a new name for ${dialog.entry.relativePath}.`
                    : `Create inside ${dialog.parentRelativePath || "the workspace root"}.`}
                </p>
                <input
                  value={dialogName}
                  onChange={(event) => setDialogName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void submitDialog();
                    if (event.key === "Escape") closeDialog();
                  }}
                  autoFocus
                  disabled={dialogBusy}
                  aria-label="Item name"
                />
              </>
            )}
            {dialogError && <div className="dialog-error" role="alert">{dialogError}</div>}
            <div className="dialog-actions">
              <button type="button" data-dialog-dismiss onClick={closeDialog} disabled={dialogBusy}>Cancel</button>
              <button
                type="button"
                className={dialog.kind === "delete" ? "danger" : "primary"}
                onClick={() => void submitDialog()}
                disabled={dialogBusy || (dialog.kind !== "delete" && dialogName.length === 0)}
              >
                {dialogBusy ? "Working…" : dialog.kind === "delete" ? "Delete" : dialog.kind === "rename" ? "Rename" : "Create"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
