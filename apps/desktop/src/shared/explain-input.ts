// Pure rules for what manual Explain will send, shared by the renderer and its tests.
// Nothing here truncates: when the input does not fit, it reports why and the draft is left untouched.

export type ExplainScopeChoice = 'auto' | 'selection' | 'text' | 'function' | 'file';
export type ExplainScope = Exclude<ExplainScopeChoice, 'auto'>;

/** Limit for guidance that accompanies editor content, and for follow-ups. */
export const EXPLAIN_GUIDANCE_LIMIT = 500;
/** Application ceiling for initial Explain input (selection, file or typed text). */
export const EXPLAIN_INPUT_CEILING = 20000;

export interface ExplainInputState {
 choice: ExplainScopeChoice;
 /** Composer text exactly as typed. */
 text: string;
 /** Configured Explain code limit; the ceiling is applied here. */
 configuredCodeLimit: number;
 file: { relativePath: string; characters: number; hasContent: boolean } | null;
 selection: { characters: number; lineStart?: number; lineEnd?: number } | null;
 /** undefined while detection is pending. */
 functionScope: { available: boolean; reason: string } | undefined;
}

export interface ExplainScopeOption { scope: ExplainScope; label: string; enabled: boolean; reason: string }

export interface ExplainInputResolution {
 /** Scope that would be previewed, or null when there is nothing eligible to send. */
 scope: ExplainScope | null;
 options: ExplainScopeOption[];
 /** Limit that applies to the composer text under the effective scope. */
 textLimit: number;
 textLength: number;
 overLimit: boolean;
 /** Why Explain cannot run right now (specific, actionable). Null when it can. */
 problem: string | null;
 /** Plain-language statement of what will be previewed, shown beside the control. */
 summary: string;
 /** True when the user's explicit choice was unavailable and the automatic choice was used. */
 fellBack: boolean;
}

export const explainCodeLimit = (configured: number) => Math.min(Math.max(configured, 0), EXPLAIN_INPUT_CEILING);

export function resolveExplainInput(state: ExplainInputState): ExplainInputResolution {
 const codeLimit = explainCodeLimit(state.configuredCodeLimit);
 const hasText = state.text.trim().length > 0;
 const hasSelection = Boolean(state.selection && state.selection.characters > 0);
 const fileHasContent = Boolean(state.file?.hasContent);
 const functionAvailable = Boolean(state.functionScope?.available);
 const options: ExplainScopeOption[] = [
  { scope: 'selection', label: 'Selected text', enabled: hasSelection, reason: hasSelection ? '' : 'Select text in the editor to use it.' },
  { scope: 'text', label: 'Only the text in the box', enabled: hasText, reason: hasText ? '' : state.text.length ? 'The box contains only whitespace.' : 'Type a question or paste code in the box.' },
  { scope: 'function', label: 'Current function', enabled: Boolean(state.file) && functionAvailable, reason: !state.file ? 'Open a file to use its current function.' : state.functionScope === undefined ? 'Checking function boundaries locally…' : functionAvailable ? '' : state.functionScope.reason },
  { scope: 'file', label: 'Entire active file', enabled: fileHasContent, reason: !state.file ? 'Open a file to use it.' : fileHasContent ? '' : 'The active file is empty.' },
 ];
 const available = (scope: ExplainScope) => options.find((option) => option.scope === scope)!.enabled;
 const automatic: ExplainScope | null = hasSelection ? 'selection' : hasText ? 'text' : fileHasContent ? 'file' : null;
 const chosen = state.choice === 'auto' ? automatic : available(state.choice) ? state.choice : automatic;
 const fellBack = state.choice !== 'auto' && chosen !== state.choice;

 const textLimit = chosen === 'text' ? codeLimit : EXPLAIN_GUIDANCE_LIMIT;
 const textLength = state.text.length;
 const overLimit = hasText && textLength > textLimit;
 let problem: string | null = null;
 if (chosen === null) {
  problem = state.text.length && !hasText
   ? 'Only whitespace was entered. Type a question or paste code to explain.'
   : state.file && !fileHasContent ? 'The active file is empty. Type a question, paste code, or select text to explain.'
   : 'Type a question, paste code, or select text in the editor to explain. You can also open a file.';
 } else if (overLimit) {
  problem = chosen === 'text'
   ? `Your text is ${textLength.toLocaleString()} characters; the Explain input limit is ${textLimit.toLocaleString()}. Shorten it or raise Manual Explain code limit in Settings (up to ${EXPLAIN_INPUT_CEILING.toLocaleString()}). Nothing is truncated.`
   : `A question sent with editor content is limited to ${EXPLAIN_GUIDANCE_LIMIT} characters (yours is ${textLength.toLocaleString()}). Shorten it, or choose “Only the text in the box” to send it by itself. Your draft is kept.`;
 } else if (chosen === 'selection' && state.selection && state.selection.characters > codeLimit) {
  problem = `The selection is ${state.selection.characters.toLocaleString()} characters; the Explain limit is ${codeLimit.toLocaleString()}. Select a smaller excerpt.`;
 } else if (chosen === 'file' && state.file && state.file.characters > codeLimit) {
  problem = `The active file is ${state.file.characters.toLocaleString()} characters; the Explain limit is ${codeLimit.toLocaleString()}. Select a smaller excerpt in the editor, or choose Current function.`;
 }

 const guidance = hasText && chosen !== 'text' ? ' plus your question' : '';
 const summary = chosen === null ? 'Nothing to send yet.'
  : chosen === 'text' ? `Only the text in the box (${textLength.toLocaleString()} characters). No file, selection or cursor is sent${state.file ? `; the open file ${state.file.relativePath} is not included` : ''}.`
  : chosen === 'selection' ? `Exactly the selected text (${state.selection!.characters.toLocaleString()} characters${state.selection!.lineStart ? `, lines ${state.selection!.lineStart}–${state.selection!.lineEnd ?? state.selection!.lineStart}` : ''}) from ${state.file?.relativePath ?? 'the editor'}${guidance}.`
  : chosen === 'function' ? `The current function in ${state.file?.relativePath}${guidance}.`
  : `The entire active file ${state.file?.relativePath} (${state.file!.characters.toLocaleString()} characters)${guidance}.`;
 return { scope: chosen, options, textLimit, textLength, overLimit, problem, summary, fellBack };
}
