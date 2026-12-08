// Connects Monaco and the editor tabs to the Java language server in the main process.
import * as monaco from "monaco-editor";
import { useEffect, useRef, useState } from "react";
import type { JavaCompletionItem, JavaDiagnostic, JavaRange, JavaStatus, JavaTextEdit } from "../../shared/java";

export const isJavaPath = (path: string) => path.toLowerCase().endsWith(".java");

type OpenLocation = (relativePath: string, line: number, column: number, endColumn: number) => void;

let openLocation: OpenLocation = () => {};
let registered = false;
const paths = new Map<string, string>(); // model URI → workspace-relative path
const diagnostics = new Map<string, JavaDiagnostic[]>();
const resolvable = new WeakMap<monaco.languages.CompletionItem, unknown>();

/** The same URI the editor component derives from its `path` property. */
function uriFor(relativePath: string): monaco.Uri {
  const uri = monaco.Uri.parse(relativePath);
  paths.set(uri.toString(), relativePath);
  return uri;
}

const toRange = (range: JavaRange): monaco.IRange => ({
  startLineNumber: range.start.line + 1,
  startColumn: range.start.character + 1,
  endLineNumber: range.end.line + 1,
  endColumn: range.end.character + 1,
});

const toEdits = (edits: JavaTextEdit[] | undefined) => edits?.map((edit) => ({ range: toRange(edit.range), text: edit.newText }));

function requestFor(model: monaco.editor.ITextModel, position: monaco.Position) {
  const relativePath = paths.get(model.uri.toString());
  // The current text travels with every request, so answers always reflect unsaved edits.
  return relativePath ? { relativePath, content: model.getValue(), line: position.lineNumber - 1, character: position.column - 1 } : null;
}

// Language Server Protocol completion kinds, in order from 1.
const KINDS = ["Text", "Method", "Function", "Constructor", "Field", "Variable", "Class", "Interface", "Module", "Property", "Unit", "Value", "Enum", "Keyword", "Snippet", "Color", "File", "Reference", "Folder", "EnumMember", "Constant", "Struct", "Event", "Operator", "TypeParameter"] as const;

function toSuggestion(item: JavaCompletionItem, fallback: monaco.IRange): monaco.languages.CompletionItem {
  const suggestion: monaco.languages.CompletionItem = {
    label: item.label,
    kind: monaco.languages.CompletionItemKind[KINDS[(item.kind ?? 1) - 1] ?? "Text"],
    detail: item.detail,
    documentation: item.documentation ? { value: item.documentation } : undefined,
    sortText: item.sortText,
    filterText: item.filterText,
    insertText: item.insertText,
    insertTextRules: item.snippet ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
    range: item.range ? toRange(item.range) : fallback,
    additionalTextEdits: toEdits(item.additionalTextEdits),
  };
  resolvable.set(suggestion, item.raw);
  return suggestion;
}

function applyMarkers(model: monaco.editor.ITextModel): void {
  const relativePath = paths.get(model.uri.toString());
  if (!relativePath || !isJavaPath(relativePath)) return;
  const severity = [monaco.MarkerSeverity.Error, monaco.MarkerSeverity.Warning, monaco.MarkerSeverity.Info, monaco.MarkerSeverity.Hint];
  monaco.editor.setModelMarkers(model, "java", (diagnostics.get(relativePath) ?? []).map((item) => ({
    ...toRange(item.range),
    message: item.message,
    severity: severity[item.severity - 1] ?? monaco.MarkerSeverity.Error,
    source: "Java",
  })));
}

function register(): void {
  if (registered) return;
  registered = true;
  monaco.languages.registerCompletionItemProvider("java", {
    triggerCharacters: ["."],
    async provideCompletionItems(model, position) {
      const request = requestFor(model, position);
      if (!request) return { suggestions: [] };
      const word = model.getWordUntilPosition(position);
      const fallback = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: position.column };
      const result = await window.java.completion(request);
      if (!result.ok) return { suggestions: [] };
      return { suggestions: result.value.items.map((item) => toSuggestion(item, fallback)), incomplete: result.value.incomplete };
    },
    async resolveCompletionItem(item) {
      const raw = resolvable.get(item);
      if (raw === undefined) return item;
      const result = await window.java.resolveCompletion(raw);
      if (!result.ok || !result.value) return item;
      return {
        ...item,
        detail: result.value.detail ?? item.detail,
        documentation: result.value.documentation ? { value: result.value.documentation } : item.documentation,
        additionalTextEdits: toEdits(result.value.additionalTextEdits) ?? item.additionalTextEdits,
      };
    },
  });
  monaco.languages.registerHoverProvider("java", {
    async provideHover(model, position) {
      const request = requestFor(model, position);
      const result = request && await window.java.hover(request);
      if (!result || !result.ok || !result.value) return null;
      return { contents: result.value.contents.map((value) => ({ value })), range: result.value.range && toRange(result.value.range) };
    },
  });
  monaco.languages.registerDefinitionProvider("java", {
    async provideDefinition(model, position) {
      const request = requestFor(model, position);
      const result = request && await window.java.definition(request);
      if (!result || !result.ok) return [];
      return result.value.map((location) => ({ uri: uriFor(location.relativePath), range: toRange(location.range) }));
    },
  });
  // Definitions in other files open through the IDE's tabs rather than a Monaco-only model.
  monaco.editor.registerEditorOpener({
    openCodeEditor(source, resource, selectionOrPosition) {
      const relativePath = paths.get(resource.toString());
      if (!relativePath || !isJavaPath(relativePath) || source.getModel()?.uri.toString() === resource.toString()) return false;
      const target = selectionOrPosition && "startLineNumber" in selectionOrPosition
        ? { line: selectionOrPosition.startLineNumber, column: selectionOrPosition.startColumn, endColumn: selectionOrPosition.endColumn }
        : { line: selectionOrPosition?.lineNumber ?? 1, column: selectionOrPosition?.column ?? 1, endColumn: selectionOrPosition?.column ?? 1 };
      openLocation(relativePath, target.line, target.column, target.endColumn);
      return true;
    },
  });
  monaco.editor.onDidCreateModel(applyMarkers);
}

interface JavaTab {
  relativePath: string;
  draft: string;
  savedContent: string;
}

/** Mirrors open Java tabs into the language server: open, unsaved changes, save and close. */
export function useJavaSupport(tabs: JavaTab[], workspaceId: string | null, onOpenLocation: OpenLocation) {
  register();
  openLocation = onOpenLocation;
  const [status, setStatus] = useState<JavaStatus>({ state: "idle", message: "" });
  const [notices, setNotices] = useState<Record<string, string>>({});
  const mirrored = useRef(new Map<string, { draft: string; savedContent: string }>());
  const workspace = useRef(workspaceId);
  const [restartToken, setRestartToken] = useState(0);

  useEffect(() => {
    if (!window.java) return;
    const stopStatus = window.java.onStatus((next) => {
      setStatus(next);
      // A stopped or failed server has no current findings.
      if (next.state === "idle" || next.state === "error") {
        diagnostics.clear();
        monaco.editor.removeAllMarkers("java");
      }
    });
    const stopDiagnostics = window.java.onDiagnostics((event) => {
      diagnostics.set(event.relativePath, event.diagnostics);
      const model = monaco.editor.getModel(uriFor(event.relativePath));
      if (model) applyMarkers(model);
    });
    return () => { stopStatus(); stopDiagnostics(); };
  }, []);

  useEffect(() => {
    if (!window.java) return;
    if (workspace.current !== workspaceId) {
      workspace.current = workspaceId;
      // Another workspace may contain the same relative paths: drop every model and finding.
      for (const path of mirrored.current.keys()) monaco.editor.getModel(uriFor(path))?.dispose();
      mirrored.current.clear();
      diagnostics.clear();
      setNotices({});
    }
    const open = new Set<string>();
    for (const tab of tabs) {
      if (!isJavaPath(tab.relativePath)) continue;
      open.add(tab.relativePath);
      uriFor(tab.relativePath);
      const previous = mirrored.current.get(tab.relativePath);
      mirrored.current.set(tab.relativePath, { draft: tab.draft, savedContent: tab.savedContent });
      const request = { relativePath: tab.relativePath, content: tab.draft };
      if (!previous || previous.draft !== tab.draft) {
        void window.java.sync(request).then((result) => {
          if (!result.ok) return;
          setNotices((current) => {
            if ((current[tab.relativePath] ?? null) === result.value.notice) return current;
            const next = { ...current };
            if (result.value.notice) next[tab.relativePath] = result.value.notice;
            else delete next[tab.relativePath];
            return next;
          });
        });
      }
      if (previous && previous.savedContent !== tab.savedContent) void window.java.save(request);
    }
    for (const path of [...mirrored.current.keys()]) {
      if (open.has(path)) continue;
      mirrored.current.delete(path);
      void window.java.close(path);
      // Otherwise reopening the tab would show a discarded draft kept in the old model.
      const model = monaco.editor.getModel(uriFor(path));
      if (model && !model.isAttachedToEditor()) model.dispose();
    }
  }, [tabs, workspaceId, restartToken]);

  const restart = () => {
    void window.java.restart().then(() => {
      // The new server knows no documents: forget what was mirrored so every open tab is sent again.
      mirrored.current.clear();
      setRestartToken((token) => token + 1);
    });
  };

  return { status, notices, restart };
}
