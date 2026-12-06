// Focused renderer fixture for the Generate Tests pane. Real: Monaco/EditorWorkspace, EditorSplit, ObserverPanel,
// GeneratedTestsPane/Summary and the useGeneratedTests hook (the same one App uses). Doubles: the provider
// (window.observer.ask), the clipboard/outcome IPC, and the fixture's own dismiss callback.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/renderer/src/theme.css';
import '../src/renderer/src/styles.css';
import '../src/renderer/src/monaco';
import * as monaco from 'monaco-editor';
import { EditorWorkspace, EditorPanelHeader } from '../src/renderer/src/App';
import ObserverPanel, { type ObserverStatus } from '../src/renderer/src/ObserverPanel';
import EditorSplit from '../src/renderer/src/EditorSplit';
import GeneratedTestsPane from '../src/renderer/src/GeneratedTestsPane';
import GeneratedTestsSummary from '../src/renderer/src/GeneratedTestsSummary';
import { useGeneratedTests } from '../src/renderer/src/useGeneratedTests';
import { LIVE_OFF } from '../src/shared/live-observer';
import { DEFAULT_LOCAL_SETTINGS } from '../src/shared/settings';
import type { ObserverMode, ObserverSuggestion } from '../src/shared/observer';

(window as any).engine = { onMemoryStatus: () => () => {}, memoryStatus: async () => ({ ok: false }), beginBuffer: async () => ({ ok: false }), memoryEdits: () => {}, flushMemory: () => {} };
// Mixed tabs and spaces, blank lines and a trailing newline: copy must return this byte for byte.
const SNIPPET = 'import unittest\n\n\nclass TestAdd(unittest.TestCase):\n\tdef test_adds(self):\n        self.assertEqual(add(2, 3), 5)\n\n    def test_negative(self):\n        self.assertEqual(add(-1, 1), 0)\n';
const WARNING = 'This suggestion is available, but was not saved to history. Check the backend database setup or connection.';
const asks: unknown[] = [], outcomes: { suggestionId: string; outcome: string }[] = [];
let copied: string | null = null, delayed = false, release: (() => void) | null = null, huge = false, seq = 0;
const suggestionFor = (mode: string): ObserverSuggestion => mode === 'generate_tests'
 ? { id: `s${++seq}`, historyWarning: WARNING, explanation: 'Covers addition and one negative-number edge case.\n\n```python\nadd(2, 3)\n```', snippet: huge ? ('x'.repeat(100) + '\n').repeat(520) : SNIPPET, reason: 'Exercises the visible function.' }
 : { id: `s${++seq}`, explanation: 'Rewritten for clarity.', snippet: 'Short replacement text.', reason: 'Document request.' };
Object.assign(window, { monaco, observer: {
 ask: async (request: { mode: string }) => { asks.push(request); if (delayed) await new Promise<void>((resolve) => { release = resolve; }); return { ok: true, value: { provider: 'demo', suggestion: suggestionFor(request.mode) } }; },
 copySnippet: async (value: string) => { copied = value; return { ok: true }; },
 recordOutcome: async (outcome: { suggestionId: string; outcome: string }) => { outcomes.push(outcome); return { ok: true }; },
}, fixture: { asks, outcomes, copied: () => copied, delay: () => { delayed = true; }, release: () => { delayed = false; release?.(); }, huge: (value: boolean) => { huge = value; } } });

const files = { 'src/main.py': 'def add(a, b):\n    return a + b\n# unsaved edit', 'src/other.py': 'def other():\n    pass\n' };
function Fixture() {
 const [mode, setMode] = useState<ObserverMode>('generate_tests'), [status, setStatus] = useState<ObserverStatus>('idle');
 const [suggestion, setSuggestion] = useState<ObserverSuggestion | null>(null), [activePath, setActivePath] = useState('src/main.py');
 const [drafts, setDrafts] = useState<Record<string, string>>(files), [hostWidth, setHostWidth] = useState(1000);
 const gt = useGeneratedTests();
 useEffect(() => { const on = (e: Event) => setHostWidth((e as CustomEvent<number>).detail); window.addEventListener('fixture-width', on); return () => window.removeEventListener('fixture-width', on); }, []);
 Object.assign(window, { setMode, setActive: setActivePath, setHostWidth: (w: number) => window.dispatchEvent(new CustomEvent('fixture-width', { detail: w })), fixtureState: { drafts, activePath } });
 const tabs = Object.entries(drafts).map(([path, draft]) => ({ file: { name: path.split('/').at(-1)!, relativePath: path, content: files[path as keyof typeof files], modifiedAtMs: 0 }, draft, saving: false, saveStatus: null, availability: 'available' as const, externalConflict: null, externalNotice: null }));
 const dismissObserver = () => { const id = suggestion?.id; setSuggestion(null); setStatus('idle'); if (id) void window.observer.recordOutcome({ suggestionId: id, outcome: 'dismissed' }); };
 // Same order as App: approve -> ask -> capture (opens the pane once) -> store the suggestion.
 const send = async () => {
  const path = activePath, doc = mode === 'explain_document';
  const request = { provider: 'demo', mode, kind: doc ? 'doc' : 'code', fileName: path.split('/').at(-1)!, language: 'python', source: 'cursor', cursorLine: 1, cursorColumn: 1, storeHistory: true,
   contextPackage: { activeFile: { relativePath: path, fileName: path.split('/').at(-1)!, language: 'python', kind: 'code' }, items: [] } } as never;
  setStatus('thinking');
  const result = await window.observer.ask(request);
  if (!result.ok) return;
  gt.capture(request, result.value.suggestion);
  setSuggestion(result.value.suggestion); setStatus('ready');
 };
 const view = gt.tests && gt.tests.suggestion === suggestion ? gt.tests : null;
 const pane = view && gt.open && status === 'ready' ? <GeneratedTestsPane tests={view} copy={gt.copy} onCopy={() => void gt.copyTests(async (value) => { const r = await window.observer.copySnippet(value); if (!r.ok) throw new Error(r.error); })} onClose={gt.close} /> : null;
 return <div style={{ height: '100vh', overflow: 'auto' }}>
  <main className="panel editor-panel" style={{ width: hostWidth, height: 420, display: 'block' }}><EditorPanelHeader openFileCount={2} />
   <EditorSplit paneTitle={view ? `Generated tests · ${view.sourceName}` : 'Generated tests'} pane={pane} source={<EditorWorkspace liveState={LIVE_OFF} onLiveReview={() => {}} tabs={tabs} activePath={activePath} surface={{ status: 'idle' }} onActivate={setActivePath} onClose={() => {}} onChange={(path, value) => setDrafts((current) => ({ ...current, [path]: value }))} onSave={() => {}} onRun={() => {}} onStop={() => {}} running={false} focusLocation={null} onReloadExternal={() => {}} onKeepLocal={() => {}} onObserverContextChange={() => {}} onDiagnosticsChange={() => {}} onAddContext={() => {}} markdownViewMode="edit" onMarkdownViewModeChange={() => {}} editorSettings={DEFAULT_LOCAL_SETTINGS.editor} editorTheme="vs" />} />
  </main>
  <ObserverPanel mode={mode} modes={['generate_tests', 'explain_document']} provider="demo" status={status} contextSummary="Sending active file for test generation" suggestion={suggestion} error={null} copyStatus="idle" canAsk={status === 'idle' && !suggestion}
   generatedTestsSummary={view && <GeneratedTestsSummary tests={view} open={gt.open} onReopen={gt.reopen} onDismiss={dismissObserver} />}
   onAsk={() => void send()} onModeChange={setMode} onProviderChange={() => {}} onCopy={() => { if (suggestion) void window.observer.copySnippet(suggestion.snippet); }} onDismiss={dismissObserver} onUndo={() => {}} canUndo={false} focusToken={0}
   automaticRunEnabled={false} liveObserverCard={null} automaticRunCard={null} multiFileDescription="" onMultiFileDescriptionChange={() => {}} proactiveNudge={null} onProactiveAction={() => {}} onProactiveNotNow={() => {}} onProactiveMute={() => {}} onDisableProactiveAssist={() => {}} usefulnessPrompt={null} onUsefulness={() => {}} contextTrayItems={[]} webContextStatus={{ available: false, enabled: false, paired: false, connected: false, pairingCode: null, pairingExpiresAt: null, pairedDevice: null, port: null, message: 'Disabled' }} maximumContextCharacters={9000} onRemoveContextItem={() => {}} onClearContext={() => {}} onMoveContextItem={() => {}} onRefreshContextItem={() => {}} onKeepOriginalContextItem={() => {}} onTruncateContextItem={() => {}} />
 </div>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
