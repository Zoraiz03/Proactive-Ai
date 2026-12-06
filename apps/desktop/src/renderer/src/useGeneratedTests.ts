import { useCallback, useState } from 'react';
import { copyObserverSnippet, OBSERVER_LIMITS, type ObserverRequest, type ObserverSuggestion } from '../../shared/observer.ts';

/** A Generate Tests result, attributed to the APPROVED request (not to whatever file or mode is active later). */
export interface GeneratedTests {
 /** The exact suggestion object the app holds; the pane is visible only while it is still the current result. */
 suggestion: ObserverSuggestion;
 sourcePath: string;
 sourceName: string;
 /** Exact generated code, copied verbatim. */
 snippet: string;
 explanation: string;
 reason: string;
}
export type TestsCopyState = 'idle' | 'copied' | 'error' | 'too_large';

/**
 * Pure: which responses get the "Generated tests" pane. Only a read-only Generate Tests snippet qualifies; document
 * modes, editable modes (which keep their review flow) and snippet-less answers keep the existing sidebar card.
 */
export function generatedTestsFrom(request: Pick<ObserverRequest, 'mode' | 'fileName' | 'contextPackage'>, suggestion: ObserverSuggestion): GeneratedTests | null {
 if (request.mode !== 'generate_tests' || suggestion.edit || !suggestion.snippet.trim()) return null;
 const sourcePath = request.contextPackage?.activeFile.relativePath ?? request.fileName ?? 'file';
 return { suggestion, sourcePath, sourceName: sourcePath.split(/[\\/]/).at(-1) || sourcePath, snippet: suggestion.snippet, explanation: suggestion.explanation, reason: suggestion.reason };
}

/**
 * Renderer-only state for the pane. `capture` runs once when a response arrives (that is what opens the pane);
 * Close/Reopen never touch the provider and never record an outcome.
 */
export function useGeneratedTests() {
 const [tests, setTests] = useState<GeneratedTests | null>(null);
 const [open, setOpen] = useState(false);
 const [copy, setCopy] = useState<TestsCopyState>('idle');
 const capture = useCallback((request: Pick<ObserverRequest, 'mode' | 'fileName' | 'contextPackage'>, suggestion: ObserverSuggestion) => {
  const next = generatedTestsFrom(request, suggestion);
  setTests(next); setOpen(Boolean(next)); setCopy('idle');
  return next;
 }, []);
 const copyTests = useCallback(async (write: (value: string) => Promise<void>) => {
  const snippet = tests?.snippet;
  if (!snippet) { setCopy('error'); return; }
  // Never report a partial copy: an over-limit snippet is refused outright with its own message.
  if (snippet.length > OBSERVER_LIMITS.snippet) { setCopy('too_large'); return; }
  setCopy((await copyObserverSnippet(snippet, write)) ? 'copied' : 'error');
 }, [tests]);
 return { tests, open, copy, capture, close: () => setOpen(false), reopen: () => { if (tests) { setOpen(true); } }, copyTests };
}
