import { sha256Text, validateAndBuildProposedEdit, type EditValidationFailure } from '../../shared/ai-edit.ts';
import { describeEditFailure } from '../../shared/edit-failure.ts';
import { editWithinFixScope, fixScopeLabel, type FixCodeResult } from '../../shared/fix-code.ts';
import type { ObserverRequest, ObserverSuggestion } from '../../shared/observer.ts';

/** Everything the review shows and Accept applies. `proposedContent` comes only from the production validator. */
export interface FixReviewState {
 request: ObserverRequest;
 suggestion: ObserverSuggestion;
 originalContent: string;
 proposedContent: string;
 contextSummary: string;
 /** Why the proposal cannot be applied; when set, Accept is never offered. */
 staleMessage?: string;
 failure?: EditValidationFailure | 'out_of_scope';
 /** True when the source still matches the approved snapshot, i.e. the problem is the proposal, not the user's edits. */
 sourceUnchanged?: boolean;
}

/**
 * Builds the review for a Fix Code correction through the same validator Accept uses.
 * Returns null when the result is not a correction. A correction that fails validation still returns a review
 * (with `staleMessage`) so the pane can show the real reason; it never carries a proposed change to apply.
 */
export async function buildFixReview(result: FixCodeResult, draft: string): Promise<FixReviewState | null> {
 const { suggestion, request } = result, base = request.editBase;
 if (suggestion.fixOutcome !== 'correction' || !suggestion.edit || !base) return null;
 const draftHash = await sha256Text(draft);
 const sourceUnchanged = draftHash === base.originalContentHash;
 const validated = validateAndBuildProposedEdit(suggestion.edit, base, draft, draftHash);
 const common = { request, suggestion, originalContent: draft, contextSummary: fixScopeLabel(request), sourceUnchanged };
 if (!validated.ok) return { ...common, proposedContent: draft, failure: validated.reason, staleMessage: describeEditFailure(validated.reason, validated.message, sourceUnchanged) };
 if (request.fixCode && !editWithinFixScope(validated.value.edit, request.fixCode))
  return { ...common, proposedContent: draft, failure: 'out_of_scope', staleMessage: describeEditFailure('out_of_scope', '', sourceUnchanged) };
 return { ...common, proposedContent: validated.value.proposedContent };
}

export { describeEditFailure };
