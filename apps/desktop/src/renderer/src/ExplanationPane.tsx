import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { EXPLANATION_LIMITS, type ExplanationResult } from '../../shared/explanation';
import type { ExplainRequest } from '../../shared/observer';
import { explanationDisplay } from './explanation-display';

interface Props {
 request: ExplainRequest; result: ExplanationResult | null; busy: boolean; error: string; stale: boolean;
 draft: string; onDraftChange: (value: string) => void;
 onFollowup: (question: string) => Promise<void>; onCancel: () => void; onClose: () => void; onRefresh?: () => void;
}

/**
 * Manual Explain result pane, shown beside the source (see EditorSplit).
 *
 * ┌ Code Breakdown · file · provider ─────── [Copy] [Close] ┐
 * │ CONTEXT SENT  chips derived from the approved request   │
 * │ the answer, starting at its first paragraph             │  ← scrolls on its own
 * ├─────────────────────────────────────────────────────────┤
 * │ follow-up box                                   [Send]  │  ← always reachable
 * └─────────────────────────────────────────────────────────┘
 *
 * Presentation only: follow-ups, cancellation and the stale-snapshot label keep their existing behaviour.
 */
export default function ExplanationPane({ request, result, busy, error, stale, draft, onDraftChange, onFollowup, onCancel, onClose, onRefresh }: Props) {
 const [copy, setCopy] = useState('Copy');
 const scroller = useRef<HTMLDivElement | null>(null);
 const submitted = useRef<string | null>(null);
 const display = explanationDisplay(request);
 const count = result?.messages.length ?? 0;
 const tooLong = draft.length > EXPLANATION_LIMITS.questionCharacters;
 useEffect(() => {
  const element = scroller.current;
  if (!element) return;
  // First answer: start at its beginning. Follow-ups: bring the new answer's beginning into view, not its end.
  const answers = element.querySelectorAll<HTMLElement>('article[data-role="assistant"]');
  const latest = answers[answers.length - 1];
  element.scrollTop = count > 2 && latest ? Math.max(0, latest.offsetTop - element.offsetTop - 8) : 0;
 }, [result]);
 // Clear the composer only once its question was answered, so a failed or cancelled send can be retried as typed.
 useEffect(() => { if (submitted.current !== null && draft === submitted.current) onDraftChange(''); submitted.current = null; }, [result]); // eslint-disable-line react-hooks/exhaustive-deps
 const submit = () => { if (!busy && draft.trim() && !tooLong) { const question = draft.trim(); submitted.current = draft; void onFollowup(question); } };
 return <section className="explanation-pane" aria-label="Explanation result">
  <header className="explanation-pane-header">
   <div className="explanation-pane-title"><h3>Code Breakdown</h3><p title={display.scope}>Explain · {display.source} · {display.provider}</p></div>
   <div className="explanation-pane-actions">
    <button type="button" disabled={!result} onClick={async () => { if (!result) return; try { const copied = await window.observer.copySnippet(result.suggestion.explanation); setCopy(copied.ok ? 'Copied' : 'Copy failed'); } catch { setCopy('Copy failed'); } }}>{copy}</button>
    <button type="button" onClick={onClose}>Close</button>
   </div>
  </header>
  <div className="explanation-pane-body" ref={scroller} tabIndex={0} aria-label="Conversation messages">
   <div className="explanation-context-used" aria-label="Context sent"><span>Context sent</span>{display.contextSent.map((label, i) => <b key={i}>{label}</b>)}</div>
   {stale && <p role="status" className="explanation-pane-note">Based on an older source snapshot. Your current code has changed or is unavailable.{onRefresh && <> <button type="button" onClick={onRefresh}>Refresh through context preview</button></>}</p>}
   {Boolean(result?.omitted) && <p role="status" className="explanation-pane-note">{result!.omitted} older messages omitted to fit the conversation budget. The approved code snapshot is retained.</p>}
   <div className="explanation-messages">
    {result?.messages.map((message, i) => <article key={i} data-role={message.role} aria-label={message.role === 'user' ? 'Your question' : 'Observer answer'}>
     <strong>{message.role === 'user' ? 'You' : 'Observer'}</strong>
     <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{ a: ({ children }) => <span>{children}</span>, img: ({ alt }) => <span>{alt}</span>, pre: ({ children }) => <pre tabIndex={0}>{children}</pre> }}>{message.content}</ReactMarkdown>
    </article>)}
   </div>
   {busy && <p role="status" className="explanation-pane-note">Waiting for the provider… <button type="button" onClick={onCancel}>Cancel request</button><small> Cancellation stops waiting; a provider may still finish an already-sent request.</small></p>}
   {error && <p role="alert" className="explanation-pane-note">{error} You can retry a question below or refresh the context.</p>}
  </div>
  <form className="explanation-pane-composer" onSubmit={(event) => { event.preventDefault(); submit(); }}>
   <textarea aria-label="Follow-up question" value={draft} rows={2} placeholder="Ask a follow-up about this code" aria-invalid={tooLong} onChange={(e) => onDraftChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
   <button type="submit" className="explanation-send" disabled={busy || !draft.trim() || tooLong}>Send</button>
   <small aria-live="polite">{draft.length.toLocaleString()} / {EXPLANATION_LIMITS.questionCharacters}{tooLong ? ' — over the follow-up limit; nothing is truncated' : ' · reuses only the approved input'}</small>
  </form>
 </section>;
}
