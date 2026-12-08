// The bottom strip: repository, problems and privacy on the left; cursor, language and provider on the right.
import * as monaco from "monaco-editor";
import { useEffect, useState } from "react";
import { BranchIcon } from "./ExplorerIcons";

const LANGUAGE_LABELS: Record<string, string> = {
  javascript: "JavaScript", typescript: "TypeScript", python: "Python", java: "Java", c: "C", cpp: "C++",
  html: "HTML", css: "CSS", json: "JSON", markdown: "Markdown", yaml: "YAML", plaintext: "Plain Text",
};

interface StatusBarProps {
  branch: string | null;
  files: string;
  cursor: { line: number; column: number } | null;
  language: string | null;
  provider: string;
}

function countErrors(): number {
  return monaco.editor.getModelMarkers({}).filter((marker) => marker.severity === monaco.MarkerSeverity.Error).length;
}

export default function StatusBar({ branch, files, cursor, language, provider }: StatusBarProps) {
  const [errors, setErrors] = useState(0);
  useEffect(() => {
    const update = () => setErrors(countErrors());
    update();
    const markers = monaco.editor.onDidChangeMarkers(update);
    const disposed = monaco.editor.onWillDisposeModel(() => window.setTimeout(update, 0));
    return () => { markers.dispose(); disposed.dispose(); };
  }, []);

  return (
    <footer className="status-bar">
      <div className="status-group">
        {branch && <span className="status-item" title="Current Git branch"><BranchIcon />{branch}</span>}
        <span className={`status-item${errors ? " status-errors" : ""}`} title="Errors reported by the editor in open files">⊗ {errors}</span>
        <span className="status-item">Local-first secure workspace</span>
      </div>
      <div className="status-group">
        {cursor && <span className="status-item">Ln {cursor.line}, Col {cursor.column}</span>}
        {language && <><span className="status-item">UTF-8</span><span className="status-item">{LANGUAGE_LABELS[language] ?? language}</span></>}
        <span className="status-item" title="Observer provider">{provider}</span>
        <span className="status-item">{files}</span>
      </div>
    </footer>
  );
}
