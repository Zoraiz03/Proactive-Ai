import assert from "node:assert/strict";
import test from "node:test";
import { creationParent, explorerMenu } from "./explorer-actions.ts";
import type { WorkspaceEntry } from "../../shared/workspace";

const entry = (relativePath: string, kind: WorkspaceEntry["kind"], isSymbolicLink = false): WorkspaceEntry =>
  ({ name: relativePath.split("/").at(-1)!, relativePath, kind, isSymbolicLink });
const labels = (target: WorkspaceEntry | null, eligible = false) =>
  explorerMenu(target, eligible).map((item) => (item === "separator" ? "—" : item.label));

test("file menu offers context only when eligible and keeps Delete last", () => {
  assert.deepEqual(labels(entry("src/Pen.java", "file"), true), ["Open", "Add to Context", "—", "Rename…", "Delete…"]);
  assert.deepEqual(labels(entry(".env", "file"), false), ["Open", "—", "Rename…", "Delete…"]);
});

test("folder menu creates, renames and deletes but cannot attach a folder", () => {
  assert.deepEqual(labels(entry("src", "directory"), true), ["New File…", "New Folder…", "—", "Rename…", "Delete…"]);
});

test("the workspace root cannot be renamed or deleted", () => {
  assert.deepEqual(labels(null), ["New File…", "New Folder…", "—", "Refresh"]);
});

test("symbolic links cannot be renamed or deleted", () => {
  assert.deepEqual(labels(entry("link.ts", "file", true), false), ["Open"]);
  assert.deepEqual(labels(entry("linked", "directory", true)), ["New File…", "New Folder…"]);
});

test("new items go in the folder, the file's parent, or the root", () => {
  assert.equal(creationParent(entry("src/demo", "directory")), "src/demo");
  assert.equal(creationParent(entry("src/demo/Pen.java", "file")), "src/demo");
  assert.equal(creationParent(entry("README.md", "file")), "");
  assert.equal(creationParent(null), "");
});
