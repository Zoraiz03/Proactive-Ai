import { useEffect, type Dispatch, type SetStateAction } from 'react';
import type { FixCodeResult } from '../../shared/fix-code';
import { buildFixReview, type FixReviewState } from './fix-review';

type FixSession = { result: FixCodeResult | null; request: unknown; epoch: { current: number } };

/**
 * Keeps the Fix Code review in step with the session. It runs when the RESULT changes, never on a re-render:
 * a closed pane stays closed, a rejected/cleared review is not recreated, and no outcome is recorded here.
 */
export function useFixReview<R extends FixReviewState>(fix: FixSession, draftFor: (relativePath: string) => string | undefined, setReview: Dispatch<SetStateAction<R | null>>) {
 const result = fix.result;
 useEffect(() => {
  if (!result || result.suggestion.fixOutcome !== 'correction') { setReview((current) => (current?.request.fixCode ? null : current)); return; }
  const path = result.request.editBase?.targetRelativePath;
  const draft = path ? draftFor(path) : undefined;
  if (draft === undefined) return;
  let live = true; const generation = fix.epoch.current;
  void buildFixReview(result, draft).then((built) => {
   if (!live || !built || generation !== fix.epoch.current || draftFor(path!) !== draft) return;
   setReview(built as R);
  });
  return () => { live = false; };
  // Intentionally keyed on the result object only.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [result]);
 // Clearing the session (New request, project switch, Reject) must also drop its review.
 useEffect(() => { if (!fix.request) setReview((current) => (current?.request.fixCode ? null : current)); }, [fix.request, setReview]);
}
