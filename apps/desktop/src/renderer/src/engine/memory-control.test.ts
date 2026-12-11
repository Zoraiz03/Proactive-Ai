import assert from 'node:assert/strict';
import test from 'node:test';
import type { MemoryStatus } from '../../../shared/observer-engine.ts';
import { hasStoredRecords, memoryControl } from './memory-view.ts';

const status = (over: Partial<MemoryStatus> = {}): MemoryStatus => ({
  workspaceId: 'w', open: true, paused: true, scanning: false, files: 0, indexedFiles: 0, chunks: 0, symbols: 0, journalBytes: 0,
  excludedFiles: 0, journalRows: 0, webCaptures: 0, databaseBytes: 0, overSizeCap: false, lastScanAt: null, searchMode: 'fts5', ...over,
});

test('the control reads on only when recording is allowed right now', () => {
  assert.deepEqual(memoryControl({ status: status(), error: null, loading: false }, null), { kind: 'off' });
  assert.deepEqual(memoryControl({ status: status({ paused: false }), error: null, loading: false }, null), { kind: 'on', scanning: false });
  assert.deepEqual(memoryControl({ status: null, error: null, loading: true }, null), { kind: 'loading' });
});

test('a failure keeps the control off and says why; a passing error does not flip it', () => {
  assert.deepEqual(memoryControl({ status: null, error: 'Project memory is unavailable.', loading: false }, null), { kind: 'unavailable', message: 'Project memory is unavailable.' });
  assert.deepEqual(memoryControl({ status: null, error: 'Memory edits need resynchronization.', loading: false }, status({ paused: false })), { kind: 'on', scanning: false });
});

test('stored records are detected from any store', () => {
  assert.equal(hasStoredRecords(status()), false);
  for (const field of ['indexedFiles', 'chunks', 'symbols', 'journalRows', 'webCaptures'] as const) assert.equal(hasStoredRecords(status({ [field]: 1 })), true);
});
