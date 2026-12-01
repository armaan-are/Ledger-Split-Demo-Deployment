import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dailySpending } from '../frontend/src/dashboard.js';

test('daily bars use personal amounts and the active user’s recorded split', () => {
  const expenses = [
    { date: '2024-02-29', amount_cents: 1200, group_id: null, splits: [] },
    { date: '2024-02-29', amount_cents: 1001, group_id: 1, splits: [
      { user_id: 1, share_cents: 501 }, { user_id: 2, share_cents: 500 },
    ] },
    { date: '2024-02-24', amount_cents: 2000, group_id: 1, splits: [{ user_id: 2, share_cents: 2000 }] },
    { date: '2024-03-01', amount_cents: 1500, group_id: null, splits: [] },
  ];
  const { days, ticks } = dailySpending('2024-02', expenses, 1);
  assert.equal(days.length, 29);
  assert.deepEqual(days[28], { day: 29, personal: 1200, shared: 501 });
  assert.deepEqual(days[23], { day: 24, personal: 0, shared: 0 });
  assert.ok(ticks[0] >= 1701);
  assert.equal(ticks.at(-1), 0);
});

test('monthly bounds and scale stay valid for empty months and one-cent expenses', () => {
  assert.equal(dailySpending('2026-02', [], 1).days.length, 28);
  assert.equal(dailySpending('2026-12', [], 1).days.length, 31);
  const expense = { date: '2026-01-01', amount_cents: 1, group_id: null, splits: [] };
  assert.deepEqual(dailySpending('2026-01', [expense], 1).ticks, [3, 2, 1, 0]);
});
