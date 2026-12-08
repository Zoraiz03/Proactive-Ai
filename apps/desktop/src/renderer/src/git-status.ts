// Read-only Git facts for the shell: branch, change count and per-file marks.
import { useEffect, useState } from "react";
import type { GitChangeKind, GitStatusSnapshot } from "../../shared/git";

let queue: Promise<unknown> = Promise.resolve();

/**
 * The main process cancels a status request when another one starts, so every caller takes turns.
 */
export function gitStatus(): ReturnType<typeof window.git.status> {
  const next = queue.then(() => window.git.status());
  queue = next.catch(() => {});
  return next;
}

export const GIT_MARKS: Record<GitChangeKind, string> = {
  modified: "M",
  added: "A",
  deleted: "D",
  renamed: "R",
  untracked: "U",
  conflicted: "!",
};

export function useGitStatus(workspaceId: string | null, refreshToken: number, saveCount: number): GitStatusSnapshot | null {
  const [status, setStatus] = useState<GitStatusSnapshot | null>(null);
  useEffect(() => setStatus(null), [workspaceId]);
  useEffect(() => {
    if (!workspaceId || !window.git) return;
    let cancelled = false;
    // Wait for a burst of file events to settle.
    const timer = window.setTimeout(() => {
      void gitStatus().then((result) => { if (!cancelled && result.ok) setStatus(result.value); }).catch(() => {});
    }, 400);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [workspaceId, refreshToken, saveCount]);
  return status;
}
