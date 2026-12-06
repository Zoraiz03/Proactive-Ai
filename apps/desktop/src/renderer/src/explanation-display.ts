import { explanationScope } from '../../shared/explanation';
import { OBSERVER_PROVIDER_LABELS, type ExplainRequest } from '../../shared/observer';
import { isStandaloneExplainContext } from '../../shared/project-context';

const CONTEXT_LABELS: Record<string, string> = {
 selected_code: 'Selection', current_symbol: 'Current function', nearby_code: 'Nearby lines', complete_file: 'Entire file',
 user_instruction: 'Your question', explain_input: 'Typed text',
};

export interface ExplanationDisplay {
 /** Approved filename (with range when known), or "Typed text" for standalone input. */
 source: string;
 provider: string;
 /** Longer approved-scope sentence from explanationScope(). */
 scope: string;
 /** What was actually approved and sent, read from the approved context package. */
 contextSent: string[];
}

/** Presentation-only: derives every label from the approved request, never from the live editor. */
export function explanationDisplay(request: ExplainRequest): ExplanationDisplay {
 const context = request.contextPackage;
 const provider = OBSERVER_PROVIDER_LABELS[request.provider];
 const scope = explanationScope(request);
 if (context && isStandaloneExplainContext(context)) return { source: 'Typed text', provider, scope, contextSent: ['Typed text'] };
 const base = (value: string) => value.split('/').at(-1) ?? value;
 const code = context?.items.find((item) => ['selected_code', 'current_symbol', 'nearby_code', 'complete_file'].includes(item.type));
 const path = context?.activeFile?.relativePath ?? request.fileName ?? 'file';
 const range = code?.source.lineStart ? `:${code.source.lineStart}${code.source.lineEnd && code.source.lineEnd !== code.source.lineStart ? `–${code.source.lineEnd}` : ''}` : '';
 const contextSent = (context?.items ?? []).map((item) => {
  const label = CONTEXT_LABELS[item.type] ?? item.type.replaceAll('_', ' ');
  const flags = [item.redacted ? 'redacted' : '', item.truncated ? 'truncated' : ''].filter(Boolean).join(', ');
  const where = item === code ? ` · ${base(path)}${range}` : item.source.relativePath && item.source.relativePath !== path ? ` · ${base(item.source.relativePath)}` : '';
  return `${label}${where}${flags ? ` (${flags})` : ''}`;
 });
 return { source: `${base(path)}${range}`, provider, scope, contextSent: contextSent.length ? contextSent : [base(path)] };
}
