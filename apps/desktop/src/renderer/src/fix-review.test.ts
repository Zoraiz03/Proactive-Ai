import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { buildFixReview, describeEditFailure } from './fix-review.ts';
import { conciseDiagnosis, diffHeight } from './fix-pane-text.ts';
import { fixSelectionRange, type FixCodeResult } from '../../shared/fix-code.ts';
import type { ObserverRequest } from '../../shared/observer.ts';

const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const source = ['function previewDuration() {', '  const minutes = Number(document.querySelector("#minutes").value);', '  document.querySelector("#duration").textContent = minutes * 60;', '}', 'document.querySele("#preview").addEventListener("click", previewDuration()'].join('\n');
const brokenLine = 'document.querySele("#preview").addEventListener("click", previewDuration()';
const fixedLine = 'document.querySelector("#preview").addEventListener("click", previewDuration);';
const lastLine = source.split('\n').length;
const range = { start: { line: lastLine, column: 1 }, end: { line: lastLine, column: brokenLine.length + 1 } };
const result = (editOverrides: Record<string, unknown> = {}, over: Partial<ObserverRequest> = {}, scope?: ReturnType<typeof fixSelectionRange>): FixCodeResult => ({
 request: { provider: 'groq', mode: 'fix_error', kind: 'code', fileName: 'script.js', language: 'javascript', source: 'cursor', cursorLine: 1, cursorColumn: 1,
  fixCode: { scope: 'file', range: scope ?? fixSelectionRange(source, undefined), clarifications: [] },
  editBase: { targetRelativePath: 'script.js', originalContentHash: hash(source), contentLength: source.length, basedOnUnsavedContent: true }, ...over } as ObserverRequest,
 suggestion: { fixOutcome: 'correction', explanation: 'Two defects.', snippet: '', reason: '', verification: 'Click the button.',
  edit: { targetRelativePath: 'script.js', originalContentHash: hash(source), editType: 'replace', range, expectedOriginalText: brokenLine, replacementText: fixedLine, ...editOverrides } as never },
});

test('the displayed proposal is exactly the validated replacement for the two-defect listener line', async () => {
 const review = await buildFixReview(result(), source);
 assert.ok(review && !review.staleMessage && !review.failure);
 assert.equal(review!.originalContent, source);
 assert.equal(review!.proposedContent, source.split('\n').slice(0, -1).concat(fixedLine).join('\n'));
 assert.equal(review!.proposedContent.split('\n').at(-1), 'document.querySelector("#preview").addEventListener("click", previewDuration);');
 assert.equal(review!.sourceUnchanged, true);
});
test('non-correction outcomes and results without an edit produce no review', async () => {
 const base = result();
 for (const outcome of ['clarification', 'no_problem'] as const) assert.equal(await buildFixReview({ ...base, suggestion: { ...base.suggestion, fixOutcome: outcome, edit: undefined } }, source), null);
 assert.equal(await buildFixReview({ ...base, suggestion: { ...base.suggestion, edit: undefined } }, source), null);
});
test('a provider that misquotes the original text is not reported as proof the user edited the file', async () => {
 const review = await buildFixReview(result({ expectedOriginalText: 'document.querySele("#previw")' }), source);
 assert.equal(review!.failure, 'expected_text_mismatch'); assert.equal(review!.sourceUnchanged, true);
 assert.match(review!.staleMessage!, /quoted original text that is not in your code/);
 assert.match(review!.staleMessage!, /Your source has not changed/);
 assert.doesNotMatch(review!.staleMessage!, /source changed after/i);
 assert.equal(review!.proposedContent, source, 'no proposed change is carried for a failed proposal');
});
test('a provider that cites another file version is also a provider problem when the source is unchanged', async () => {
 const review = await buildFixReview(result({ originalContentHash: 'f'.repeat(64) }), source);
 assert.equal(review!.failure, 'hash_mismatch'); assert.match(review!.staleMessage!, /different version of your file/); assert.match(review!.staleMessage!, /has not changed/);
});
test('real user edits after the proposal are reported as a changed source with a refresh action', async () => {
 const review = await buildFixReview(result(), source + '\n// newer edit');
 assert.equal(review!.sourceUnchanged, false); assert.equal(review!.failure, 'hash_mismatch');
 assert.match(review!.staleMessage!, /Your source changed after this proposal was generated/);
});
test('a proposal outside the approved selection is rejected with its own explanation', async () => {
 const selection = { start: { line: 1, column: 1 }, end: { line: 1, column: 5 } };
 const review = await buildFixReview(result({}, { fixCode: { scope: 'selection', range: selection, clarifications: [] } as never }), source);
 assert.equal(review!.failure, 'out_of_scope'); assert.match(review!.staleMessage!, /outside the code you approved/);
});
test('malformed, wrong-file and out-of-range edits fail with the validator reason', async () => {
 assert.equal((await buildFixReview(result({ targetRelativePath: 'other.js' }), source))!.failure, 'target_mismatch');
 assert.equal((await buildFixReview(result({ range: { start: { line: 99, column: 1 }, end: { line: 99, column: 2 } } }), source))!.failure, 'invalid_range');
 assert.match(describeEditFailure('malformed', 'Observer returned a malformed structured edit.', true), /malformed.*not changed/i);
});
test('concise diagnosis keeps the first prose paragraph and exposes the rest; the diff height fits the change', () => {
 assert.deepEqual(conciseDiagnosis('Short note.'), { concise: 'Short note.', hasMore: false });
 const long = `${'First sentence. '.repeat(40)}\n\nSecond paragraph.`;
 const { concise, hasMore } = conciseDiagnosis(long); assert.ok(concise.length <= 281 && hasMore && concise.endsWith('…'));
 assert.equal(conciseDiagnosis('Intro line.\n\n```js\ncode()\n```\n\nMore.').concise, 'Intro line.');
 assert.ok(conciseDiagnosis('```js\nonly()\n```').concise.length > 0);
 assert.ok(diffHeight(source, source.replace(brokenLine, fixedLine), 13) <= 380 && diffHeight('a', 'b', 13) >= 110);
});
