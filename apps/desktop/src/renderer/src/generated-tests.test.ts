import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generatedTestsFrom } from './useGeneratedTests.ts';
import { copyObserverSnippet, OBSERVER_LIMITS, type ObserverSuggestion } from '../../shared/observer.ts';

const request = (mode: string, path = 'src/app/main.py') => ({ mode, fileName: 'main.py', contextPackage: { activeFile: { relativePath: path } } }) as never;
const suggestion = (over: Partial<ObserverSuggestion> = {}): ObserverSuggestion => ({ explanation: 'Why.', snippet: 'def test_x():\n\tassert True\n', reason: 'r', ...over });

test('only a read-only Generate Tests snippet gets the pane, attributed to the approved request', () => {
 const result = generatedTestsFrom(request('generate_tests'), suggestion());
 assert.equal(result?.sourcePath, 'src/app/main.py'); assert.equal(result?.sourceName, 'main.py');
 assert.equal(result?.snippet, 'def test_x():\n\tassert True\n');
 for (const mode of ['explain_document', 'improve_writing', 'summarize', 'generate_readme_section', 'explain', 'continue_code', 'add_comments']) assert.equal(generatedTestsFrom(request(mode), suggestion()), null, mode);
});
test('a result with a reviewable edit, or no snippet, keeps the existing card', () => {
 assert.equal(generatedTestsFrom(request('generate_tests'), suggestion({ edit: {} as never })), null);
 assert.equal(generatedTestsFrom(request('generate_tests'), suggestion({ snippet: '  \n' })), null);
});
test('copy preserves indentation and newlines exactly and refuses an over-limit snippet', async () => {
 const exact = 'class T:\n\tdef a(self):\n        pass\n\n    def b(self):\n        pass\n'; let written: string | null = null;
 assert.equal(await copyObserverSnippet(exact, async (value) => { written = value; }), true); assert.equal(written, exact);
 written = null;
 assert.equal(await copyObserverSnippet('x'.repeat(OBSERVER_LIMITS.snippet + 1), async (value) => { written = value; }), false); assert.equal(written, null);
});
