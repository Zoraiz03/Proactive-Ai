import type { KeyboardEvent } from 'react';
import { OBSERVER_LIMITS } from '../../shared/observer';
import { FixMarkdown } from './FixCodeCard';
import type { GeneratedTests, TestsCopyState } from './useGeneratedTests';

const COPY_MESSAGE: Record<Exclude<TestsCopyState, 'idle'>, string> = {
 copied: 'Copied the exact test code.',
 error: 'Copy failed — try again, or select the code and copy it manually.',
 too_large: `These tests are over the ${OBSERVER_LIMITS.snippet.toLocaleString()}-character copy limit, so nothing was copied. Select the code and copy it manually.`,
};

/**
 * "Generated tests" pane, shown beside the source (see EditorSplit): the code comes first, verbatim; any existing
 * explanation sits below it. Copy tests and Close are in the header. Escape inside the pane only hides it.
 */
export default function GeneratedTestsPane({ tests, copy, onCopy, onClose }: { tests: GeneratedTests; copy: TestsCopyState; onCopy: () => void; onClose: () => void }) {
 const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); onClose(); } };
 return <section className="explanation-pane generated-tests-pane" aria-label="Generated tests" onKeyDown={onKey}>
  <header className="explanation-pane-header">
   <div className="explanation-pane-title"><h3>Generated tests</h3><p title={tests.sourcePath}>{tests.sourceName}</p></div>
   <div className="explanation-pane-actions">
    <button type="button" className="explanation-send" onClick={onCopy}>Copy tests</button>
    <button type="button" onClick={onClose}>Close</button>
   </div>
  </header>
  <div className="explanation-pane-body" tabIndex={0} aria-label="Generated tests content">
   {copy !== 'idle' && <p role="status" className="explanation-pane-note">{COPY_MESSAGE[copy]}</p>}
   <pre className="generated-tests-code" tabIndex={0}><code>{tests.snippet}</code></pre>
   {tests.explanation && <div className="generated-tests-explanation" aria-label="Explanation"><FixMarkdown>{tests.explanation}</FixMarkdown></div>}
   {tests.reason && <small className="generated-tests-reason">Why: {tests.reason}</small>}
   <small>Session only. Observer has not run these tests. Review them before adding them to your project.</small>
  </div>
 </section>;
}
