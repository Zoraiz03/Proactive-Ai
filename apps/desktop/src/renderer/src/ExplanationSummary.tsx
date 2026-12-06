import { EXPLANATION_LIMITS, type ExplanationResult } from '../../shared/explanation';
import type { ExplainRequest } from '../../shared/observer';
import { explanationDisplay } from './explanation-display';

/** Compact Observer-sidebar card shown in place of the Explain form while a conversation exists. */
export default function ExplanationSummary({ request, result, busy, error, paneOpen, onReopen, onClear, onCancel, onUndo, canUndo }: {
 request: ExplainRequest; result: ExplanationResult | null; busy: boolean; error: string; paneOpen: boolean;
 onReopen: () => void; onClear: () => void; onCancel: () => void; onUndo?: () => void; canUndo?: boolean;
}) {
 const display = explanationDisplay(request);
 return <section className="observer-request-card explanation-summary" aria-label="Explanation request summary">
  <span className="explanation-summary-label">Last request</span>
  <strong>Explain · {display.source} · {display.provider}</strong>
  <p>{busy ? 'Waiting for the provider…' : error && !result ? 'The request did not complete.' : paneOpen ? 'Result is open beside your code.' : 'Result is hidden. Your conversation is kept for this session.'}</p>
  <small>Session only · up to {EXPLANATION_LIMITS.messages} history messages. Start a new request to change mode or provider.</small>
  {busy && !paneOpen && <p role="status"><button type="button" onClick={onCancel}>Cancel request</button></p>}
  {error && !result && <p role="alert">{error}</p>}
  <div className="observer-actions">
   {!paneOpen && result && <button type="button" className="primary" onClick={onReopen}>Reopen explanation</button>}
   <button type="button" className={paneOpen ? 'primary' : undefined} onClick={onClear}>New request</button>
   {onUndo && <button type="button" onClick={onUndo} disabled={!canUndo}>Undo</button>}
  </div>
 </section>;
}
