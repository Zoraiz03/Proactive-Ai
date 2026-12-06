import type { EditValidationFailure } from './ai-edit.ts';

/**
 * Plain explanation of a failed edit validation. A provider that quotes the original text (or file version) wrongly is
 * never reported as proof that the user edited the file; "your source changed" is said only when it actually did.
 * The "expected original text" wording is kept so existing messages remain recognisable.
 */
export function describeEditFailure(failure: EditValidationFailure | 'out_of_scope', validatorMessage: string, sourceUnchanged: boolean): string {
 if (failure === 'out_of_scope') return 'Observer proposed a change outside the code you approved, so it cannot be applied. Your source has not been changed. Request a new review.';
 if (!sourceUnchanged && (failure === 'hash_mismatch' || failure === 'expected_text_mismatch' || failure === 'invalid_range'))
  return 'Your source changed after this proposal was generated, so it can no longer be applied safely. Refresh the review to continue.';
 if (!sourceUnchanged) return validatorMessage;
 if (failure === 'expected_text_mismatch') return 'Observer quoted original text that is not in your code (the expected original text does not match the approved snapshot), so this proposal cannot be applied safely. Your source has not changed. Request a new review.';
 if (failure === 'hash_mismatch') return 'Observer referred to a different version of your file, so this proposal cannot be applied safely. Your source has not changed. Request a new review.';
 if (failure === 'invalid_range') return 'Observer proposed a location that does not exist in your code. Your source has not changed. Request a new review.';
 return `${validatorMessage} Your source has not changed. Request a new review.`;
}
