import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

export const SPLIT_LIMITS = { paneMin: 300, paneInitial: 440, sourceMin: 320, handle: 8 } as const;
/** Below this editor width the source and the result cannot sit side by side without squeezing both. */
export const SPLIT_NARROW_BELOW = SPLIT_LIMITS.paneMin + SPLIT_LIMITS.sourceMin + SPLIT_LIMITS.handle + 12;

/**
 * Keeps `source` (the editor) in one stable React position whether or not a result pane exists, so Monaco, its
 * selection and unsaved drafts are never remounted. With no pane the wrapper is `display: contents`, i.e. invisible.
 * The split follows the width of the editor area, not the window: wide → side by side and resizable; narrow →
 * Source / Explanation tabs that switch which one is visible while both stay mounted.
 */
export default function EditorSplit({ source, pane, paneTitle }: { source: ReactNode; pane: ReactNode | null; paneTitle: string }) {
 const root = useRef<HTMLDivElement | null>(null);
 const [available, setAvailable] = useState(0);
 const [paneWidth, setPaneWidth] = useState<number>(SPLIT_LIMITS.paneInitial);
 const [view, setView] = useState<'source' | 'explanation'>('explanation');
 const hasPane = pane !== null;
 useLayoutEffect(() => {
  const host = root.current?.parentElement;
  if (!host) return;
  const measure = () => setAvailable(host.clientWidth);
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(host);
  return () => observer.disconnect();
 }, []);
 // A newly opened result shows first when it has to share the editor area by tabs.
 useEffect(() => { if (hasPane) setView('explanation'); }, [hasPane]);
 const narrow = hasPane && available > 0 && available < SPLIT_NARROW_BELOW;
 const maxPane = Math.max(SPLIT_LIMITS.paneMin, available - SPLIT_LIMITS.sourceMin - SPLIT_LIMITS.handle);
 const width = Math.min(maxPane, Math.max(SPLIT_LIMITS.paneMin, paneWidth));
 const beginResize = (event: PointerEvent<HTMLButtonElement>) => {
  event.preventDefault();
  const startX = event.clientX, startWidth = width;
  document.body.classList.add('pane-resizing');
  const move = (e: globalThis.PointerEvent) => setPaneWidth(Math.min(maxPane, Math.max(SPLIT_LIMITS.paneMin, startWidth - (e.clientX - startX))));
  const finish = () => { document.body.classList.remove('pane-resizing'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', finish); window.removeEventListener('pointercancel', finish); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', finish); window.addEventListener('pointercancel', finish);
 };
 const resizeKey = (event: KeyboardEvent<HTMLButtonElement>) => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  setPaneWidth(Math.min(maxPane, Math.max(SPLIT_LIMITS.paneMin, width + (event.key === 'ArrowLeft' ? 16 : -16))));
 };
 const showSource = !narrow || view === 'source', showPane = !narrow || view === 'explanation';
 return <div ref={root} className={`editor-split${hasPane ? ' has-pane' : ''}${narrow ? ' is-narrow' : ''}`} style={{ '--explain-pane-width': `${width}px` } as CSSProperties}>
  {narrow && <div className="editor-split-tabs" role="tablist" aria-label="Editor area">
   <button type="button" role="tab" aria-selected={view === 'source'} onClick={() => setView('source')}>← Source</button>
   <button type="button" role="tab" aria-selected={view === 'explanation'} onClick={() => setView('explanation')}>{paneTitle}</button>
  </div>}
  <div className="editor-split-source" hidden={!showSource} data-editor-source>{source}</div>
  {hasPane && !narrow && <button type="button" className="pane-resizer editor-split-resizer" role="separator" aria-label="Resize explanation" aria-orientation="vertical" aria-valuemin={SPLIT_LIMITS.paneMin} aria-valuemax={maxPane} aria-valuenow={width} onPointerDown={beginResize} onKeyDown={resizeKey} />}
  {hasPane && <div className="editor-split-pane" hidden={!showPane}>{pane}</div>}
 </div>;
}
