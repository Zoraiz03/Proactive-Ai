import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveExplainInput, explainCodeLimit, EXPLAIN_GUIDANCE_LIMIT, type ExplainInputState } from '../../shared/explain-input.ts';

const file = (content = 'student.name\nstudent.profile.name') => ({ relativePath: 'app.js', characters: content.length, hasContent: content.trim().length > 0 });
const base = (extra: Partial<ExplainInputState> = {}): ExplainInputState => ({ choice: 'auto', text: '', configuredCodeLimit: 8000, file: file(), selection: null, functionScope: { available: false, reason: 'No complete function found.' }, ...extra });

test('a selection is the default, including one non-whitespace character, even with a question typed', () => {
 for (const selected of ['.', '{', 'x']) {
  const result = resolveExplainInput(base({ selection: { characters: selected.length }, text: 'What is this?' }));
  assert.equal(result.scope, 'selection'); assert.equal(result.problem, null);
  assert.equal(result.textLimit, EXPLAIN_GUIDANCE_LIMIT, 'a question sent with editor content keeps the 500-character limit');
 }
});
test('without a selection the composer text is sent alone, even when a file is open', () => {
 const result = resolveExplainInput(base({ text: 'What does A or B mean?' }));
 assert.equal(result.scope, 'text'); assert.match(result.summary, /No file, selection or cursor is sent/); assert.match(result.summary, /app\.js is not included/);
});
test('with no selection and no text the active file is offered; the two-line example needs no function', () => {
 const result = resolveExplainInput(base());
 assert.equal(result.scope, 'file'); assert.equal(result.problem, null);
 assert.equal(result.options.find((option) => option.scope === 'function')!.enabled, false, 'Current function stays an explicit option only where detection succeeds');
 const withFunction = resolveExplainInput(base({ functionScope: { available: true, reason: '' } }));
 assert.equal(withFunction.scope, 'file'); assert.equal(withFunction.options.find((option) => option.scope === 'function')!.enabled, true);
 assert.equal(resolveExplainInput(base({ choice: 'function', functionScope: { available: true, reason: '' } })).scope, 'function');
});
test('no file: typed text works; empty or whitespace-only input gives a clear next step and no scope', () => {
 const noFile = { file: null, selection: null, functionScope: undefined };
 assert.equal(resolveExplainInput(base({ ...noFile, text: 'What does A or B mean?' })).scope, 'text');
 const empty = resolveExplainInput(base({ ...noFile })); assert.equal(empty.scope, null); assert.match(empty.problem!, /Type a question, paste code, or select text/);
 const blank = resolveExplainInput(base({ ...noFile, text: '  \n\t ' })); assert.equal(blank.scope, null); assert.match(blank.problem!, /Only whitespace was entered/);
 const emptyFile = resolveExplainInput(base({ file: file('   '), text: '' })); assert.equal(emptyFile.scope, null); assert.match(emptyFile.problem!, /active file is empty/);
});
test('an unavailable explicit choice falls back to the automatic one instead of sending something else silently', () => {
 const result = resolveExplainInput(base({ choice: 'selection', text: 'hi' }));
 assert.equal(result.scope, 'text'); assert.equal(result.fellBack, true);
});
test('limits: 500 with editor content, configured Explain limit (max 20,000) for text alone; nothing is truncated', () => {
 const snippet = 'x'.repeat(3000);
 const alone = resolveExplainInput(base({ text: snippet })); assert.equal(alone.scope, 'text'); assert.equal(alone.textLimit, 8000); assert.equal(alone.overLimit, false); assert.equal(alone.problem, null);
 const withSelection = resolveExplainInput(base({ text: snippet, selection: { characters: 4 } }));
 assert.equal(withSelection.overLimit, true); assert.match(withSelection.problem!, /limited to 500 characters/); assert.match(withSelection.problem!, /Only the text in the box/); assert.match(withSelection.problem!, /draft is kept/);
 const tooLong = resolveExplainInput(base({ text: 'y'.repeat(8001) })); assert.equal(tooLong.overLimit, true); assert.match(tooLong.problem!, /8,001 characters; the Explain input limit is 8,000/); assert.match(tooLong.problem!, /Nothing is truncated/);
 assert.equal(explainCodeLimit(50000), 20000); assert.equal(resolveExplainInput(base({ configuredCodeLimit: 50000, text: 'z'.repeat(20000) })).problem, null);
 assert.match(resolveExplainInput(base({ configuredCodeLimit: 50000, text: 'z'.repeat(20001) })).problem!, /20,000/);
});
test('changing scope never changes the draft and the same text is judged against the new limit', () => {
 const text = 'a'.repeat(900);
 assert.equal(resolveExplainInput(base({ text, choice: 'text' })).overLimit, false);
 assert.equal(resolveExplainInput(base({ text, choice: 'file' })).overLimit, true);
 assert.equal(resolveExplainInput(base({ text, choice: 'text' })).overLimit, false);
});
test('oversized file or selection invites a smaller excerpt', () => {
 assert.match(resolveExplainInput(base({ file: { relativePath: 'big.py', characters: 9000, hasContent: true } })).problem!, /Select a smaller excerpt/);
 assert.match(resolveExplainInput(base({ selection: { characters: 9000 } })).problem!, /Select a smaller excerpt/);
});
