import type { EngineBridge, MemoryStatus } from '../../../shared/observer-engine';

export interface MemoryView { status: MemoryStatus | null; error: string | null; loading: boolean }

/** Read-only subscription: mounting the panel never opens, pauses or purges memory. */
export function observeMemory(bridge: EngineBridge, workspaceId: string, update: (view: MemoryView) => void): () => void {
  let active = true, events = 0;
  update({ status: null, error: null, loading: true });
  const apply = (result: Awaited<ReturnType<EngineBridge['memoryStatus']>>) => {
    if (!active) return;
    if (result.ok && result.value.workspaceId && result.value.workspaceId !== workspaceId) return;
    update(result.ok ? { status: result.value, error: null, loading: false } : { status: null, error: result.error, loading: false });
  };
  const unsubscribe = bridge.onMemoryStatus(event => {
    if (event.workspaceId !== workspaceId) return;
    events++; apply(event.result);
  });
  const initialEvents = events;
  void bridge.memoryStatus({ workspaceId }).then(result => { if (events === initialEvents) apply(result); })
    .catch(() => { if (events === initialEvents) apply({ ok: false, error: 'Project memory status is unavailable.' }); });
  return () => { active = false; unsubscribe(); };
}

export function memoryStateLabel(status: MemoryStatus): string {
  if (!status.open) return 'No memory database open';
  if (status.paused) return 'Memory paused';
  return status.scanning ? 'Scanning saved files' : 'Scan complete';
}

export type MemoryControl =
  | { kind: 'loading' }
  | { kind: 'unavailable'; message: string }
  | { kind: 'off' }
  | { kind: 'on'; scanning: boolean };

/** On means recording is allowed right now; everything else, including a paused database, is off. */
export function memoryControl(view: MemoryView, lastStatus: MemoryStatus | null): MemoryControl {
  const status = view.status ?? lastStatus;
  if (view.loading && !status) return { kind: 'loading' };
  if (!status) return { kind: 'unavailable', message: view.error ?? 'Project memory is unavailable.' };
  // A transient error (for example an edit batch that needs resynchronising) does not change what is switched on.
  if (!status.open) return view.error ? { kind: 'unavailable', message: view.error } : { kind: 'loading' };
  return status.paused ? { kind: 'off' } : { kind: 'on', scanning: status.scanning };
}

export const hasStoredRecords = (status: MemoryStatus): boolean =>
  status.indexedFiles + status.chunks + status.symbols + status.journalRows + status.webCaptures > 0;
