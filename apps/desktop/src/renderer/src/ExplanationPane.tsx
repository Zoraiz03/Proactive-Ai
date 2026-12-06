import { useEffect, useState, type ComponentProps } from "react";
import type { editor } from "monaco-editor";
import type { ExplainRequest } from "../../shared/observer";
import { OBSERVER_PROVIDER_LABELS } from "../../shared/observer";
import ExplanationConversation from "./ExplanationConversation";

export function useExplanationLayout(request: ExplainRequest | null) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [wide, setWide] = useState(false);
  const [hidden, setHidden] = useState<ExplainRequest | null>(null);
  useEffect(() => {
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= 900));
    observer.observe(container);
    return () => observer.disconnect();
  }, [container]);
  return { setContainer, available: Boolean(container && wide), visible: hidden !== request,
    close: () => setHidden(request), show: () => setHidden(null) };
}

export function useExplanationHighlight(request: ExplainRequest | null | undefined, path: string | null) {
  const [instance, mounted] = useState<editor.IStandaloneCodeEditor | null>(null);
  useEffect(() => {
    const source = request?.contextPackage?.items.find(item => item.id === "explain-code")?.source;
    if (!instance || !source || !("relativePath" in source) || source.relativePath !== path || !source.lineStart || !source.lineEnd) return;
    const marks = instance.createDecorationsCollection([{ range: { startLineNumber: source.lineStart,
      endLineNumber: source.lineEnd, startColumn: 1, endColumn: 1 },
      options: { isWholeLine: true, className: "explanation-highlight" } }]);
    return () => marks.clear();
  }, [instance, path, request]);
  return mounted;
}

export default function ExplanationPane(props: ComponentProps<typeof ExplanationConversation>) {
  return <aside className="explanation-pane" aria-label="Code Breakdown"><ExplanationConversation {...props} /></aside>;
}

export function ExplanationSummary({request, open, toggle, clear}: {
  request: ExplainRequest; open: boolean; toggle: () => void; clear: () => void;
}) {
  return <section className="observer-suggestion explanation-summary" aria-label="Explanation result">
    <strong>Last request: Explain · {request.fileName ?? "Pasted input"} · {OBSERVER_PROVIDER_LABELS[request.provider]}</strong>
    {open && <p>Result is open beside your code</p>}
    <div className="observer-actions"><button onClick={clear}>New request</button><button onClick={toggle}>{open ? "Close result" : "Show result"}</button></div>
  </section>;
}
