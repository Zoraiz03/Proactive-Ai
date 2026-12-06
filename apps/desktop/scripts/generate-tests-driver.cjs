const assert = require('node:assert/strict');
module.exports = async (win, js, wait) => {
 const click = async (label) => { await wait(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent===${JSON.stringify(label)}&&!b.disabled)`); return js(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent===${JSON.stringify(label)}).click()`); };
 const has = (label) => js(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent===${JSON.stringify(label)})`);
 const ask = async () => { await wait('Boolean(document.querySelector(".observer-ask:not(:disabled)"))'); return js('document.querySelector(".observer-ask").click()'); };
 const text = (sel) => js(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ''`);
 const PANE = '[aria-label="Generated tests"]', SUM = '[aria-label="Generated tests summary"]';
 const SNIPPET = 'import unittest\n\n\nclass TestAdd(unittest.TestCase):\n\tdef test_adds(self):\n        self.assertEqual(add(2, 3), 5)\n\n    def test_negative(self):\n        self.assertEqual(add(-1, 1), 0)\n';
 const WARNING = 'was not saved to history';
 const editor = 'window.monaco.editor.getEditors().find(e=>!e.getOption(window.monaco.editor.EditorOption.readOnly))';
 const pause = (ms) => new Promise((r) => setTimeout(r, ms));
 await wait('window.monaco?.editor.getEditors().length>0');
 await wait(`Boolean(${editor})`);
 // Source with an unsaved edit and a selection, to prove the editor is never remounted.
 await js(`window.__ed=${editor};window.__ed.setSelection(new window.monaco.Selection(2,5,2,15));window.__sel=window.__ed.getSelection().toString()`);
 const unsaved = await js('window.fixtureState.drafts["src/main.py"]'); assert.match(unsaved, /# unsaved edit/);
 // Attribution comes from the approved request: switch file AND mode while the request is in flight.
 await js('window.fixture.delay()'); await ask();
 await wait('window.fixture.asks.length===1');
 await js('window.setActive("src/other.py");window.setMode("explain_document")');
 await js('window.fixture.release()');
 await wait(`Boolean(document.querySelector('${PANE}'))`);
 // Auto-open: pane beside the source, code first, nothing in the sidebar but a compact summary.
 assert.match(await text(PANE + ' h3'), /Generated tests/); assert.equal(await text(PANE + ' header p'), 'main.py');
 assert.equal(await js(`document.querySelector('${PANE} header p').title`), 'src/main.py');
 assert.equal(await js('window.fixture.asks[0].mode'), 'generate_tests');
 // Back on the source file: re-establish the selection to be preserved from here on (switching tabs is not under test).
 await js('window.setActive("src/main.py")'); await wait(`${editor}.getValue().includes("# unsaved edit")`);
 await js(`window.__ed=${editor};window.__ed.setSelection(new window.monaco.Selection(2,5,2,15));window.__sel=window.__ed.getSelection().toString()`);
 assert.equal(await text(PANE + ' .generated-tests-code code'), SNIPPET, 'code is shown verbatim');
 assert.equal(await js('document.querySelectorAll(".observer-suggestion pre").length'), 0, 'no long snippet card in the sidebar');
 assert.equal(await js('Array.from(document.querySelectorAll("button")).some(b=>b.textContent==="Copy snippet")'), false);
 assert.match(await text(SUM), /Generate Tests · main\.py.*open beside your code/);
 assert.equal(await js('(()=>{const a=document.querySelector(".editor-split-source").getBoundingClientRect(),b=document.querySelector(".editor-split-pane").getBoundingClientRect();return a.right<=b.left+1&&a.width>=320&&b.width>=300;})()'), true);
 assert.equal(await js(`(()=>{const body=document.querySelector('${PANE} .explanation-pane-body').getBoundingClientRect(),code=document.querySelector('${PANE} .generated-tests-code').getBoundingClientRect(),ex=document.querySelector('${PANE} .generated-tests-explanation').getBoundingClientRect(),copy=Array.from(document.querySelectorAll('${PANE} header button')).find(b=>b.textContent==='Copy tests').getBoundingClientRect(),head=document.querySelector('${PANE} header').getBoundingClientRect();return code.top>=body.top&&code.top<body.top+120&&code.bottom<=ex.top+1&&copy.top>=head.top&&copy.bottom<=head.bottom;})()`), true, 'code visible first, explanation below, Copy tests in the header');
 assert.match(await text(PANE), /Covers addition and one negative-number edge case/);
 // History warning appears once, in the sidebar summary only.
 assert.equal(await js(`document.body.textContent.split(${JSON.stringify(WARNING)}).length-1`), 1); assert.match(await text(SUM), new RegExp(WARNING));
 // Document modes keep their card: the same dropdown state (now explain_document) produces the old sidebar suggestion.
 // Copy returns the exact snippet (tabs, indentation, trailing newline).
 await click('Copy tests'); await wait('window.fixture.copied()!==null');
 assert.equal(await js('window.fixture.copied()'), SNIPPET); assert.match(await text(PANE + ' [role=status]'), /Copied the exact test code/);
 // Close hides only; the source, its selection and unsaved text are untouched; no request and no outcome.
 await click('Close'); await wait(`!document.querySelector('${PANE}')`);
 assert.match(await text(SUM), /hidden/); assert.equal(await has('Reopen tests'), true);
 assert.equal(await js(`${editor}===window.__ed&&window.__ed.getSelection().toString()===window.__sel&&window.fixtureState.drafts["src/main.py"]===${JSON.stringify(unsaved)}`), true);
 assert.equal(await js('window.fixture.asks.length'), 1); assert.equal(await js('window.fixture.outcomes.length'), 0);
 await click('Reopen tests'); await wait(`Boolean(document.querySelector('${PANE}'))`);
 assert.equal(await text(PANE + ' .generated-tests-code code'), SNIPPET); assert.equal(await js('window.fixture.asks.length'), 1); assert.equal(await js('window.fixture.outcomes.length'), 0);
 // Escape inside the pane hides it; Escape in the source editor leaves the result alone.
 await js(`document.querySelector('${PANE} .explanation-pane-body').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await wait(`!document.querySelector('${PANE}')`);
 await click('Reopen tests'); await wait(`Boolean(document.querySelector('${PANE}'))`);
 await js(`${editor}.focus();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await pause(250);
 assert.equal(await js(`Boolean(document.querySelector('${PANE}'))`), true); assert.equal(await js('window.fixture.outcomes.length'), 0);
 // Narrow editor area: Source / Generated tests tabs; same editor instance, selection and unsaved text.
 await js('window.setHostWidth(520)'); await wait('Boolean(document.querySelector(".editor-split-tabs"))');
 await click('← Source'); await wait('!document.querySelector(".editor-split-source").hidden');
 assert.equal(await js(`${editor}===window.__ed&&window.__ed.getSelection().toString()===window.__sel&&window.__ed.getValue().includes("# unsaved edit")`), true);
 await js('Array.from(document.querySelectorAll(".editor-split-tabs button")).find(b=>b.textContent.startsWith("Generated tests")).click()'); await wait('document.querySelector(".editor-split-source").hidden');
 assert.equal(await has('Copy tests'), true);
 await js('window.setHostWidth(1000)'); await wait('!document.querySelector(".editor-split-tabs")');
 require('node:fs').writeFileSync('/tmp/generate-tests-ui.png', (await win.capturePage()).toPNG());
 // Explicit Dismiss: discards the result, records exactly one dismissed outcome, and allows a new request.
 await click('Dismiss'); await wait(`!document.querySelector('${PANE}')&&!document.querySelector('${SUM}')`);
 assert.deepEqual(await js('window.fixture.outcomes'), [{ suggestionId: 's1', outcome: 'dismissed' }]);
 // A document-mode result keeps the existing sidebar card and opens no pane.
 await js('window.setMode("explain_document")'); await ask(); await wait('Boolean(document.querySelector(".observer-suggestion"))');
 assert.equal(await js(`Boolean(document.querySelector('${PANE}'))||Boolean(document.querySelector('${SUM}'))`), false);
 assert.equal(await has('Copy snippet'), true); assert.match(await text('.observer-suggestion pre'), /Short replacement text\./);
 await click('Dismiss'); await wait('!document.querySelector(".observer-suggestion")');
 // Over-limit snippet: a clear message, nothing copied, no false success.
 await js('window.fixture.huge(true);window.setMode("generate_tests")'); const before = await js('window.fixture.copied()');
 await ask(); await wait(`Boolean(document.querySelector('${PANE}'))`); await click('Copy tests'); await wait(`document.querySelector('${PANE} [role=status]')`);
 assert.match(await text(PANE + ' [role=status]'), /copy limit, so nothing was copied/); assert.doesNotMatch(await text(PANE + ' [role=status]'), /Copied the exact/);
 assert.equal(await js('window.fixture.copied()'), before);
 console.log('PASS Generate Tests renderer: auto-open beside a mounted source, attribution from the approved request, code first / explanation below, verbatim copy (tabs, indentation, trailing newline), over-limit message, Close/Reopen/Escape (pane only), narrow tabs, history warning once, explicit Dismiss as the only recorded outcome, document-mode card unchanged. Provider, clipboard and outcome IPC are doubles; App-level Escape gating is not exercised.');
};
