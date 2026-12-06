import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { DiffEditor } from '@monaco-editor/react';
import { fixScopeLabel, type FixCodeResult } from '../../shared/fix-code';
import type { LocalSettings } from '../../shared/settings';
import { FixMarkdown } from './FixCodeCard';
import { conciseDiagnosis, diffHeight, explanationDisplayName } from './fix-pane-text';
import type { ObserverEditReviewState } from './ObserverEditReview';

interface Props {
 result: FixCodeResult; review: ObserverEditReviewState | null; busy: boolean; error: string; stale: boolean; applying: boolean;
 settings: LocalSettings['editor']; theme: string;
 onAccept: () => void; onReject: () => void; onClose: () => void; onCancel: () => void;
 onClarify: (answer: string) => Promise<void>; onRefresh?: () => void;
}

/** Fix Code review pane: target, diagnosis, the exact change, then verification. Accept/Reject/Close live in the header. */
export default function FixReviewPane({ result, review, busy, error, stale, applying, settings, theme, onAccept, onReject, onClose, onCancel, onClarify, onRefresh }: Props) {
 const { suggestion, request } = result;
 const [answer, setAnswer] = useState(''), [full, setFull] = useState(false);
 const disposeModels = useRef<(() => void) | null>(null);
 useEffect(() => () => disposeModels.current?.(), []);
 const outcome = suggestion.fixOutcome;
 const { concise, hasMore } = useMemo(() => conciseDiagnosis(suggestion.explanation), [suggestion.explanation]);
 const target = explanationDisplayName(request.contextPackage?.activeFile.relativePath ?? request.fileName ?? 'file');
 const canAccept = outcome === 'correction' && Boolean(review) && !review!.staleMessage && !stale && !applying && !busy;
 const failed = outcome === 'correction' && Boolean(review?.staleMessage);
 const showDiff = outcome === 'correction' && review && !review.staleMessage;
 const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); onClose(); } };
 return <section className="explanation-pane fix-review-pane" aria-label="Fix Code result" onKeyDown={onKey}>
  <header className="explanation-pane-header">
   <div className="explanation-pane-title"><h3>Fix Code · {outcome === 'correction' ? 'Correction proposed' : outcome === 'clarification' ? 'Clarification needed' : outcome === 'no_problem' ? 'No clear problem found' : 'Reviewing'}</h3><p title={fixScopeLabel(request)}>{target}</p></div>
   <div className="explanation-pane-actions">
    {outcome === 'correction' && <button type="button" onClick={onReject}>Reject</button>}
    {outcome === 'correction' && <button type="button" className="explanation-send" disabled={!canAccept} onClick={onAccept}>{applying ? 'Creating checkpoint…' : 'Accept'}</button>}
    <button type="button" onClick={onClose}>Close</button>
   </div>
  </header>
  <div className="explanation-pane-body" tabIndex={0} aria-label="Fix Code review">
   {stale && <p role="alert" className="explanation-pane-note">Source changed. This review is stale and cannot be accepted; preview current code. {onRefresh && <button type="button" onClick={onRefresh}>Refresh Fix Code preview</button>}</p>}
   {!stale && failed && <p role="alert" className="explanation-pane-note">{review!.staleMessage} {onRefresh && <button type="button" onClick={onRefresh}>Refresh Fix Code preview</button>}</p>}
   <div className="fix-review-diagnosis" aria-label="Diagnosis">
    <FixMarkdown>{full ? suggestion.explanation : concise}</FixMarkdown>
    {hasMore && <button type="button" className="fix-review-toggle" aria-expanded={full} onClick={() => setFull(!full)}>{full ? 'Hide full explanation' : 'Show full explanation'}</button>}
   </div>
   {outcome === 'correction' && !review && !error && <p role="status" className="explanation-pane-note">Preparing the exact change…</p>}
   {showDiff && <div className="fix-review-change" aria-label="Proposed change">
    <div className="observer-review-labels"><span>Proposed change — not applied until Accept</span><span>− original · + proposed</span></div>
    <div className="fix-review-diff" style={{ height: diffHeight(review!.originalContent, review!.proposedContent, settings.fontSize) }}>
     <DiffEditor keepCurrentOriginalModel keepCurrentModifiedModel original={review!.originalContent} modified={review!.proposedContent} language={request.language} theme={theme}
      onMount={(editor) => { const models = editor.getModel(); disposeModels.current = () => { editor.setModel(null); window.setTimeout(() => { models?.original.dispose(); models?.modified.dispose(); }, 0); }; }}
      options={{ readOnly: true, originalEditable: false, automaticLayout: true, renderSideBySide: false, renderOverviewRuler: false, scrollBeyondLastLine: false, minimap: { enabled: false },
       fontSize: settings.fontSize, wordWrap: settings.wordWrap ? 'on' : 'off', hideUnchangedRegions: { enabled: true, contextLineCount: 3, minimumLineCount: 2, revealLineCount: 20 } }} />
    </div>
    {review!.request.editBase?.basedOnUnsavedContent && <small>Based on unsaved editor content — accepting keeps this tab unsaved.</small>}
    {suggestion.edit?.warnings?.map((warning) => <em key={warning}>{warning}</em>)}
   </div>}
   {outcome === 'clarification' && <form className="fix-review-clarify" onSubmit={(e) => { e.preventDefault(); if (answer.trim() && !busy && !stale) { const value = answer.trim(); setAnswer(''); void onClarify(value); } }}>
    <p>{suggestion.clarificationQuestion}</p>
    <label>Your clarification<textarea aria-label="Your clarification" value={answer} maxLength={500} rows={3} onChange={(e) => setAnswer(e.target.value)} /></label>
    <button type="submit" disabled={!answer.trim() || busy || stale}>Send clarification</button>
   </form>}
   {suggestion.verification && <div className="fix-review-verify"><strong>How to verify (not executed)</strong><FixMarkdown>{suggestion.verification}</FixMarkdown></div>}
   <small>Session only. Code has not been executed or tested by Observer.</small>
   {busy && <p role="status" className="explanation-pane-note">Diagnosing the approved code… <button type="button" onClick={onCancel}>Cancel request</button></p>}
   {error && <p role="alert" className="explanation-pane-note">{error}</p>}
  </div>
 </section>;
}
