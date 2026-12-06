/** Last path segment, for compact headers. */
export const explanationDisplayName = (path: string) => path.split(/[\\/]/).at(-1) || path;

/** Concise diagnosis: the first prose paragraph of the existing explanation, with the rest behind a toggle. */
export function conciseDiagnosis(text: string, limit = 280): { concise: string; hasMore: boolean } {
 const full = text.trim();
 const fence = full.indexOf('```');
 const head = (fence >= 0 ? full.slice(0, fence) : full).trim();
 const first = (head || full).split(/\n\s*\n/)[0].trim();
 if (first.length <= limit) return { concise: first, hasMore: first.length < full.length };
 const cut = first.slice(0, limit), space = cut.lastIndexOf(' ');
 return { concise: `${cut.slice(0, space > 120 ? space : limit).trimEnd()}…`, hasMore: true };
}

/** Visible diff height: changed lines plus collapsed-context allowance, so the change is shown without scrolling. */
export function diffHeight(original: string, proposed: string, fontSize: number) {
 const a = original.split('\n'), b = proposed.split('\n');
 let prefix = 0; while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
 let suffix = 0; while (suffix < a.length - prefix && suffix < b.length - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
 const changed = (a.length - prefix - suffix) + (b.length - prefix - suffix);
 const visible = changed + Math.min(prefix, 3) + Math.min(suffix, 3) + (prefix > 3 ? 1 : 0) + (suffix > 3 ? 1 : 0);
 return Math.min(380, Math.max(110, Math.round(visible * fontSize * 1.6 + 28)));
}

