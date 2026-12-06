import type { GeneratedTests } from './useGeneratedTests';

/**
 * Compact Observer-sidebar card that replaces the long snippet card for Generate Tests.
 * The history-save warning is shown here, once, when it applies. Dismiss is the explicit "discard and start another
 * request" action (the only thing that records a dismissed outcome); Close/Reopen only change visibility.
 */
export default function GeneratedTestsSummary({ tests, open, onReopen, onDismiss }: { tests: GeneratedTests; open: boolean; onReopen: () => void; onDismiss: () => void }) {
 const warning = tests.suggestion.historyWarning;
 return <section className="observer-request-card explanation-summary" aria-label="Generated tests summary" title={tests.sourcePath}>
  <span className="explanation-summary-label">Last request</span>
  <strong>Generate Tests · {tests.sourceName}</strong>
  <p>{open ? 'Generated tests are open beside your code.' : 'Generated tests are hidden — the result is kept for this session.'}</p>
  {warning && <p role="status" className="observer-reason">{warning}</p>}
  <small>Session only. Nothing is added to your project and no tests were run.</small>
  <div className="observer-actions">
   {!open && <button type="button" className="primary" onClick={onReopen}>Reopen tests</button>}
   <button type="button" onClick={onDismiss}>Dismiss</button>
  </div>
 </section>;
}
