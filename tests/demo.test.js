import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDemo } from '../frontend/src/demo.js';
import { charitySetAside } from '../frontend/src/splits.js';

function storage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

function change(demo, path, method, body) {
  return demo.request(path, { method, body: JSON.stringify(body) });
}

test('demo reload restores the workspace and exit discards it', async () => {
  const tab = storage();
  const demo = createDemo(tab);
  const alice = demo.start('Alice / 31', '2026-12-01');
  const expense = await change(demo, '/expenses', 'POST', {
    amount_cents: 750, date: '2026-12-02', category: 'Food', note: 'Lunch', group_id: null,
  });

  const reloaded = createDemo(tab);
  assert.deepEqual(reloaded.user, alice);
  assert.deepEqual(await reloaded.request(`/expenses/${expense.id}`), expense);
  assert.equal(createDemo(storage()).user, null);
  reloaded.exit();
  assert.equal(demo.user, null);
  await assert.rejects(demo.request('/expenses'), /Start a demo first/);
});

test('demo enforces payer and owner permissions and rounds splits to the cent', async () => {
  const demo = createDemo(storage());
  const alice = demo.start('Alice', '2026-12-01');
  const jo = demo.people[1];
  const alex = demo.people[2];
  const group = await change(demo, '/groups', 'POST', { name: 'Test group' });
  const members = `/groups/${group.id}/members`;
  await change(demo, members, 'POST', { email: jo.email });

  const values = { amount_cents: 1001, date: '2026-12-01', category: 'Food', note: 'Shared', group_id: group.id };
  const expense = await change(demo, '/expenses', 'POST', values);
  assert.deepEqual(expense.splits.map(split => split.share_cents), [501, 501]);
  assert.equal(charitySetAside(expense), 1);
  assert.equal((await demo.request('/dashboard?month=2026-12')).shared_spend_cents, 1002);

  demo.switchUser(jo.id);
  assert.equal((await demo.request('/expenses')).some(row => row.group_id === null), false);
  assert.equal((await demo.request('/dashboard?month=2026-12')).shared_spend_cents, 1002);
  await assert.rejects(change(demo, `/expenses/${expense.id}`, 'PUT', values), /Only the payer/);
  await assert.rejects(change(demo, `/expenses/${expense.id}`, 'DELETE'), /Only the payer/);
  await assert.rejects(change(demo, members, 'POST', { email: alex.email }), /Only the group owner/);

  demo.switchUser(alice.id);
  await change(demo, members, 'POST', { email: alex.email });
  assert.deepEqual((await demo.request(`/expenses/${expense.id}`)).splits, expense.splits);
  const updated = await change(demo, `/expenses/${expense.id}`, 'PUT', { ...values, amount_cents: 2003 });
  assert.deepEqual(updated.splits.map(split => split.share_cents), [668, 668, 668]);
  assert.equal(charitySetAside(updated), 1);
  const even = await change(demo, `/expenses/${expense.id}`, 'PUT', { ...values, amount_cents: 2004 });
  assert.equal(charitySetAside(even), 0);
  await change(demo, `/expenses/${expense.id}`, 'DELETE');
  await assert.rejects(demo.request(`/expenses/${expense.id}`), /Expense not found/);
});
