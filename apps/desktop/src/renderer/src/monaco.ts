import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import editorWorker from "monaco-editor/editor/editor.worker?worker";
import cssWorker from "monaco-editor/language/css/css.worker?worker";
import htmlWorker from "monaco-editor/language/html/html.worker?worker";
import jsonWorker from "monaco-editor/language/json/json.worker?worker";
import typescriptWorker from "monaco-editor/language/typescript/ts.worker?worker";
import "./themes/load";
import { THEMES, monacoThemeName, type DesktopTheme } from "./themes";
import { themeColor } from "./theme";

self.MonacoEnvironment = {
  getWorker(_moduleId: string, label: string): Worker {
    if (label === "json") return new jsonWorker();
    if (label === "css" || label === "scss" || label === "less") return new cssWorker();
    if (label === "html" || label === "handlebars" || label === "razor") {
      return new htmlWorker();
    }
    if (label === "typescript" || label === "javascript") return new typescriptWorker();
    return new editorWorker();
  },
};

loader.config({ monaco });

// Code type for every editor, diff panes included. A line height below 8 is a multiple of the size (13px → 22px).
monaco.editor.onDidCreateEditor((editor) => editor.updateOptions({ fontFamily: themeColor("--font-mono"), lineHeight: 1.7 }));
// Monaco measures characters once; measure again when the bundled font has arrived.
void document.fonts.load('13px "JetBrains Mono"').then(() => monaco.editor.remeasureFonts());

function defineDesktopTheme(theme: DesktopTheme): void {
  // An off-screen scope carries this theme's tokens, whichever theme is currently active.
  const scope = document.createElement("div");
  scope.dataset.themeScope = theme.id;
  document.body.append(scope);
  const color = (token: string) => themeColor(`--desktop-${token}`, scope);
  const rule = (token: string, foreground: string, fontStyle?: string) => ({ token, foreground: color(foreground).slice(1), ...(fontStyle ? { fontStyle } : {}) });

  monaco.editor.defineTheme(monacoThemeName(theme.id), {
    base: theme.monacoBase,
    inherit: true,
    rules: [
      rule("comment", "syntax-comment", "italic"),
      rule("keyword", "syntax-keyword"),
      rule("string", "syntax-string"),
      rule("number", "syntax-number"),
      rule("type", "syntax-type"),
      rule("type.identifier", "syntax-type"),
      rule("function", "syntax-function"),
      rule("variable", "syntax-property"),
    ],
    colors: {
      "editor.background": color("canvas"),
      "editor.foreground": color("text"),
      "editorCursor.foreground": color("accent"),
      "editorLineNumber.foreground": color("line-number"),
      "editorLineNumber.activeForeground": color("accent-ink"),
      "editor.lineHighlightBackground": color("line-highlight"),
      "editor.lineHighlightBorder": "#00000000",
      "editor.selectionBackground": color("selection"),
      "editor.inactiveSelectionBackground": color("selected"),
      "editorIndentGuide.background1": color("border"),
      "editorIndentGuide.activeBackground1": color("border-strong"),
      "editorWhitespace.foreground": color("border"),
      "editorGutter.background": color("canvas"),
      "editorWidget.background": color("surface"),
      "editorWidget.border": color("border-strong"),
      "editorSuggestWidget.background": color("surface"),
      "editorSuggestWidget.border": color("border-strong"),
      "editorSuggestWidget.foreground": color("text"),
      "editorSuggestWidget.selectedBackground": color("selected"),
      "editorSuggestWidget.selectedForeground": color("text"),
      "editorSuggestWidget.selectedIconForeground": color("text"),
      "editorHoverWidget.background": color("surface"),
      "editorHoverWidget.border": color("border-strong"),
      "editor.findMatchBackground": color("find"),
      "editor.findMatchBorder": color("accent"),
      "editor.findMatchHighlightBackground": color("find-other"),
      "editorError.foreground": color("error"),
      "editorWarning.foreground": color("warning"),
      "editorInfo.foreground": color("text-muted"),
      "editorOverviewRuler.border": color("border"),
      "editorOverviewRuler.errorForeground": color("error"),
      "editorOverviewRuler.warningForeground": color("warning"),
      "editorOverviewRuler.infoForeground": color("text-muted"),
      "diffEditor.insertedTextBackground": color("diff-add"),
      "diffEditor.removedTextBackground": color("diff-remove"),
      "diffEditor.insertedLineBackground": color("diff-add-line"),
      "diffEditor.removedLineBackground": color("diff-remove-line"),
      "scrollbar.shadow": color("shadow-color"),
      "scrollbarSlider.background": color("scrollbar"),
      "scrollbarSlider.hoverBackground": color("scrollbar-hover"),
      "scrollbarSlider.activeBackground": color("scrollbar-active"),
    },
  });
  scope.remove();
}

THEMES.forEach(defineDesktopTheme);
