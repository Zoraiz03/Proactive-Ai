import { useEffect, useRef, useState } from 'react';
import type { ObserverPrepareRequest } from '../../shared/observer';

/** Local, debounced detection of the enclosing function. Undefined while pending or when there is no file. */
export function useExplainFunctionScope(request: ObserverPrepareRequest | null) {
 const [found, setFound] = useState<{ key: string; available: boolean; reason: string } | null>(null);
 const latest = useRef(request); latest.current = request;
 const seed = request?.seed;
 const key = seed ? `${seed.activeRelativePath}\u0000${seed.cursorLine}:${seed.cursorColumn}\u0000${seed.content}` : '';
 useEffect(() => {
  if (!key || !latest.current) return;
  let current = true;
  const timer = setTimeout(() => {
   const detection = latest.current;
   if (!detection) return;
   void window.observer.explainScopes(detection).then((result) => {
    if (current) setFound({ key, available: result.ok && Boolean(result.value.range), reason: result.ok ? result.value.reason : result.error });
   }).catch(() => { if (current) setFound({ key, available: false, reason: 'Function detection unavailable. Select code or choose Entire active file.' }); });
  }, 200);
  return () => { current = false; clearTimeout(timer); };
 }, [key]);
 return key && found?.key === key ? { available: found.available, reason: found.reason } : undefined;
}
