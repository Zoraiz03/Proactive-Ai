"use client";

import { useEffect, useState } from "react";
import { Archive, FileDown, Info } from "lucide-react";
import { LEGACY_STORAGE_KEY, exportNames, parseLegacyFiles, type LegacyFile } from "@/lib/legacy-workspace";
import { createZip } from "@/lib/zip";
import { buttonClass } from "./ui";

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Shown on /download. Explains where the online workspace went and, when this browser still holds files from it,
 * lets the person download them. It reads local storage only; nothing is uploaded, changed or deleted.
 */
export default function TransitionNotices() {
  const [from, setFrom] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [files, setFiles] = useState<LegacyFile[]>([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setFrom(params.get("from"));
    setSignedIn(params.get("signed_in") === "1");
    try {
      setFiles(parseLegacyFiles(window.localStorage.getItem(LEGACY_STORAGE_KEY)));
    } catch {
      setFiles([]); // storage blocked: nothing to offer
    }
  }, []);

  const downloadZip = () => {
    const names = exportNames(files);
    const encoder = new TextEncoder();
    const zip = createZip(files.map((file, index) => ({ name: names[index], data: encoder.encode(file.content), modified: file.updatedAt ? new Date(file.updatedAt) : undefined })));
    save(new Blob([zip as BlobPart], { type: "application/zip" }), "proactive-ai-browser-files.zip");
  };

  const downloadBackup = () => {
    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY) ?? "{}";
    save(new Blob([raw], { type: "application/json" }), "proactive-ai-browser-backup.json");
  };

  if (!from && !signedIn && files.length === 0) return null;

  return (
    <div className="space-y-4">
      {from === "workspace" && (
        <div role="status" className="flex gap-3 rounded-xl border border-line-strong bg-surface p-5 text-sm leading-relaxed text-fg-2">
          <Info size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
          <p>
            <strong className="font-semibold text-fg">The online workspace has been retired.</strong> Proactive AI is now a desktop application: the editor, terminal and Observer run on your computer.
          </p>
        </div>
      )}
      {signedIn && (
        <div role="status" className="flex gap-3 rounded-xl border border-line-strong bg-surface p-5 text-sm leading-relaxed text-fg-2">
          <Info size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
          <p>
            <strong className="font-semibold text-fg">You are signed in.</strong> Coding happens in the desktop app. Download it, then sign in there with the same email and password.
          </p>
        </div>
      )}
      {files.length > 0 && (
        <section aria-labelledby="legacy-title" className="rounded-xl border border-accent-line bg-[var(--accent-soft)] p-6">
          <div className="flex items-start gap-3">
            <Archive size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
            <div className="min-w-0">
              <h2 id="legacy-title" className="text-base font-semibold text-fg">
                Files saved in this browser
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-fg-2">
                The old online workspace saved {files.length === 1 ? "this file" : `these ${files.length} files`} in this browser only. We never uploaded {files.length === 1 ? "it" : "them"}, and we are not deleting {files.length === 1 ? "it" : "them"}. Download a copy, then open the folder in the desktop app.
              </p>
              <ul className="mt-4 max-h-40 space-y-1 overflow-y-auto font-mono text-xs text-fg-2">
                {files.map((file) => (
                  <li key={file.id} className="truncate">
                    {file.name} <span className="text-subtle">· {file.content.length.toLocaleString()} characters</span>
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                <button type="button" onClick={downloadZip} className={buttonClass("primary")}>
                  <FileDown size={16} aria-hidden="true" />
                  Download files (.zip)
                </button>
                <button type="button" onClick={downloadBackup} className={buttonClass("secondary")}>
                  Download raw backup (.json)
                </button>
              </div>
              <p className="mt-4 text-xs leading-relaxed text-muted">
                Document files were stored as HTML, so they download as .html. Code files keep their names.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
