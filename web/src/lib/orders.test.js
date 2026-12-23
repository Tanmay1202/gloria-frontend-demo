import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchAllRows, mergeOrders, syncSince } from './orders.js';

const o = (id, created, updated, extra = {}) => ({ id, created_at: created, updated_at: updated, ...extra });

test('changed orders replace the old copy, newest first', () => {
  const prev = [o('b', '2026-12-23T02:00:00Z', '1'), o('a', '2026-12-23T01:00:00Z', '1', { status: 'pending' })];
  const next = mergeOrders(prev, [
    o('a', '2026-12-23T01:00:00Z', '2', { status: 'ready' }),
    o('c', '2026-12-23T03:00:00Z', '2'),
  ]);
  assert.deepEqual(next.map((x) => x.id), ['c', 'b', 'a']);
  assert.equal(next[2].status, 'ready');
});

test('a late, older copy never overwrites a newer one', () => {
  const prev = [o('a', '2026-12-23T01:00:00Z', '2026-12-23T01:10:00Z', { status: 'ready' })];
  const next = mergeOrders(prev, [o('a', '2026-12-23T01:00:00Z', '2026-12-23T01:05:00Z', { status: 'pending' })]);
  assert.equal(next[0].status, 'ready');
});

test('nothing new keeps the same list, so the page does not redraw', () => {
  const prev = [o('a', '2026-12-23T01:00:00Z', '2026-12-23T01:10:00Z')];
  assert.equal(mergeOrders(prev, []), prev);
  assert.equal(mergeOrders(prev, [{ ...prev[0] }]), prev);
});

test('the next check starts a minute before the newest change', () => {
  assert.equal(syncSince([]), null);
  assert.equal(
    syncSince([o('a', '', '2026-12-23T01:00:00.1+00:00'), o('b', '', '2026-12-23T01:00:00.2+00:00')]),
    '2026-12-23T00:59:00.200Z'
  );
});

test('an export includes every order, not only the first 1000', async () => {
  const all = Array.from({ length: 2500 }, (_, id) => ({ id }));
  const rows = await fetchAllRows(async (from, to) => ({ data: all.slice(from, to + 1), error: null }));
  assert.equal(rows.length, 2500);
});

test('an export that fails halfway is refused', async () => {
  const full = Array.from({ length: 1000 }, (_, id) => ({ id }));
  await assert.rejects(
    fetchAllRows(async (from) => (from === 0 ? { data: full } : { error: new Error('offline') }))
  );
});
