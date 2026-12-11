import { useEffect, useRef, useState } from 'react';
import type { MemoryStatus } from '../../../shared/observer-engine';
import { hasStoredRecords, memoryControl, memoryStateLabel, observeMemory, type MemoryView } from './memory-view';

/** Retention is fixed in the memory service (journalRetentionDays); there is no setting to read it from. */
const RETENTION_DAYS = 30;

export default function MemoryPanel({ workspaceId }: { workspaceId?: string }) {
  const [view, setView] = useState<MemoryView>({ status: null, error: null, loading: true });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const lastStatus = useRef<MemoryStatus | null>(null);
  useEffect(() => {
    lastStatus.current = null; setMessage(null);
    if (!workspaceId) { setView({ status: null, error: null, loading: false }); return; }
    return observeMemory(window.engine, workspaceId, setView);
  }, [workspaceId]);
  const status = view.status?.workspaceId === workspaceId ? view.status : null;
  if (status) lastStatus.current = status;
  const control = memoryControl({ ...view, status }, lastStatus.current);
  const on = control.kind === 'on';
  const known = status ?? lastStatus.current;

  const apply = (result: { ok: true; value: MemoryStatus } | { ok: false; error: string }) => {
    if (result.ok) setView({ status: result.value, error: null, loading: false });
    return result;
  };
  const toggle = async () => {
    if (!workspaceId || busy || (control.kind !== 'on' && control.kind !== 'off')) return;
    setBusy(true); setMessage(null);
    try {
      // Turning on asks for confirmation in the main process; turning off applies at once.
      const result = apply(on ? await window.engine.pauseMemory({ workspaceId, paused: true }) : await window.engine.openMemory({ workspaceId }));
      if (!result.ok) setMessage({ kind: 'error', text: result.error });
      else if (!on && (result.value.paused || !result.value.open)) setMessage({ kind: 'info', text: 'Not turned on. Nothing is being recorded.' });
    } catch { setMessage({ kind: 'error', text: 'Local indexing could not be changed.' }); }
    finally { setBusy(false); }
  };
  const deleteRecords = async () => {
    if (!workspaceId || busy) return;
    setBusy(true); setMessage(null);
    try {
      const result = apply(await window.engine.purgeMemory({ workspaceId, scope: 'all' }));
      if (!result.ok) setMessage({ kind: 'error', text: result.error });
      else if (!hasStoredRecords(result.value)) setMessage({ kind: 'info', text: 'Stored records deleted. Your project files were not changed.' });
    } catch { setMessage({ kind: 'error', text: 'Stored records could not be deleted.' }); }
    finally { setBusy(false); }
  };

  return <section aria-labelledby="memory-panel-title" className="memory-panel">
    <h4 id="memory-panel-title">Project memory</h4>
    {!workspaceId ? <p>Open a project to use local indexing and edit history.</p> : <>
      <div className="setting-row memory-control">
        <span id="memory-control-label">Local indexing and edit history
          <small className="setting-hint" id="memory-control-facts">
            Store eligible project files and unsaved edits on this device. Recording stops when you close this workspace. Edit history is kept for {RETENTION_DAYS} days.
          </small>
        </span>
        <span className="memory-control-switch">
          <span className={`memory-state ${on ? 'on' : 'off'}`} role="status">{control.kind === 'loading' ? 'Checking…' : control.kind === 'unavailable' ? 'Unavailable' : on ? 'On for this session' : 'Off'}</span>
          <button type="button" className="setting-switch" role="switch" aria-checked={on} aria-labelledby="memory-control-label" aria-describedby="memory-control-facts"
            disabled={busy || (control.kind !== 'on' && control.kind !== 'off')} onClick={() => void toggle()}><span aria-hidden="true" /></button>
        </span>
      </div>
      {control.kind === 'unavailable' && <p role="alert">{control.message}</p>}
      {message && <p role={message.kind === 'error' ? 'alert' : 'status'}>{message.text}</p>}
      <p className="settings-description">
        Turning it off stops new recording but keeps what is already stored. Turning it on again, or reopening this workspace, needs a new confirmation.
        {known && hasStoredRecords(known) ? ' Records are stored on this device until they expire or you delete them.' : ''}
      </p>
      {known && hasStoredRecords(known) && <button type="button" disabled={busy} onClick={() => void deleteRecords()}>Delete stored records…</button>}
      {known && <details className="memory-details">
        <summary>Details</summary>
        <p className="settings-description">Eligible files are indexed into a local SQLite database outside your project, together with an edit journal of unsaved editor changes, text chunks and a symbol outline. Secret files and excluded content are not indexed. No AI request is made by this panel, and web ingestion is not connected in this phase.</p>
        <p className="settings-description">Edit history older than {RETENTION_DAYS} days is removed when this workspace is closed or while this is on. Indexed file content stays until you delete it. {memoryStateLabel(known)}.</p>
        <dl>
          {Object.entries({ 'Files indexed': known.indexedFiles, 'Excluded entries': known.excludedFiles,
            Chunks: known.chunks, Symbols: known.symbols, 'Database bytes': known.databaseBytes,
            'Journal rows': known.journalRows, 'Journal text bytes': known.journalBytes,
            'Web captures': known.webCaptures }).map(([label, value]) => <div className="setting-row" key={label}><dt>{label}</dt><dd>{value.toLocaleString()}</dd></div>)}
          <div className="setting-row"><dt>Last scan</dt><dd>{known.lastScanAt === null ? 'Not scanned' : new Date(known.lastScanAt).toLocaleString()}</dd></div>
          <div className="setting-row"><dt>Search</dt><dd>{known.searchMode === 'fts5' ? 'FTS5' : 'Token fallback'}</dd></div>
        </dl>
        {known.overSizeCap && <p role="status">Local memory has reached its configured size warning threshold.</p>}
      </details>}
    </>}
  </section>;
}
