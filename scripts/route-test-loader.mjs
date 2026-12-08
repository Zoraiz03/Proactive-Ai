// Test-only ESM loader: lets Node import the real Next.js route handlers.
// - resolves the "@/" alias and extensionless relative imports to .ts files
// - swaps Supabase auth/service clients and next/server for in-memory fakes (see scripts/route-test-stubs)
// Nothing here is used by the app or the build.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stub = (name) => pathToFileURL(path.join(root, 'scripts/route-test-stubs', name)).href;
const stubs = {
  '@/lib/supabase/request-auth': stub('request-auth.mjs'),
  '@/lib/supabase/service': stub('service.mjs'),
  'next/server': stub('next-server.mjs'),
  electron: stub('electron.mjs'),
};

export async function resolve(specifier, context, next) {
  if (stubs[specifier]) return { url: stubs[specifier], shortCircuit: true };
  let base = null;
  if (specifier.startsWith('@/')) base = path.join(root, 'src', specifier.slice(2));
  else if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:') && !path.extname(specifier)) base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
  if (base) for (const suffix of ['.ts', '.tsx', '/index.ts']) if (existsSync(base + suffix)) return next(pathToFileURL(base + suffix).href, context);
  return next(specifier, context);
}
