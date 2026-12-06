import { fixScopeLabel, type FixCodeResult } from '../../shared/fix-code';
import { OBSERVER_PROVIDER_LABELS, type ObserverRequest } from '../../shared/observer';
import { explanationDisplayName } from './fix-pane-text';

/**
 * Compact Observer-sidebar card shown in place of the tall Fix Code form while a review exists.
 * It says where the review is (open beside the code, or hidden) and offers Reopen, New request, Refresh and Undo.
 * Failures that never produced a result (denied consent, a proposal that did not validate) are also reported here,
 * with the real reason and the Refresh action, because there is no review pane to show them in.
 */
export default function FixSummary({ request, result, busy, error, stale, paneOpen, onReopen, onClear, onCancel, onRefresh, onUndo, canUndo }: {
 request: ObserverRequest; result: FixCodeResult | null; busy: boolean; error: string; stale: boolean; paneOpen: boolean;
 onReopen: () => void; onClear: () => void; onCancel: () => void; onRefresh?: () => void; onUndo?: () => void; canUndo?: boolean;
}) {
 const outcome = result?.suggestion.fixOutcome;
 const where = paneOpen ? 'open beside your code' : 'hidden — your review is kept for this session';
 const line = busy ? 'Diagnosing the approved code…' : stale ? 'Source changed — this review is stale.' : error && !result ? 'The request did not complete.'
  : outcome === 'correction' ? `Correction proposed — review ${where}.` : outcome === 'clarification' ? `Observer needs a clarification — ${where}.` : outcome === 'no_problem' ? `No clear problem found — result ${where}.` : 'Waiting for the result…';
 return <section className="observer-request-card explanation-summary" aria-label="Fix Code request summary" title={fixScopeLabel(request)}>
  <span className="explanation-summary-label">Last request</span>
  <strong>Fix Code · {explanationDisplayName(request.contextPackage?.activeFile.relativePath ?? request.fileName ?? 'file')} · {OBSERVER_PROVIDER_LABELS[request.provider]}</strong>
  <p>{line}</p>
  <small>Session only. Nothing changes in your file until you Accept. Start a new request to change mode or provider.</small>
  {busy && !paneOpen && <p role="status"><button type="button" onClick={onCancel}>Cancel request</button></p>}
  {error && !result && <p role="alert">{error}</p>}
  <div className="observer-actions">
   {!paneOpen && result && <button type="button" className="primary" onClick={onReopen}>Reopen review</button>}
   {onRefresh && (stale || (error && !result)) && <button type="button" onClick={onRefresh}>Refresh Fix Code preview</button>}
   <button type="button" className={paneOpen ? 'primary' : undefined} onClick={onClear}>New request</button>
   {onUndo && <button type="button" onClick={onUndo} disabled={!canUndo}>Undo</button>}
  </div>
 </section>;
}
