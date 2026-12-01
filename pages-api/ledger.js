import { HTTPException } from 'hono/http-exception';
import { boundedString, emailAddress, expenseValues, invalid, readBody, routeId } from './input.js';

const visibleExpense = `(
  (e.group_id IS NULL AND e.paid_by = ?1) OR
  e.group_id IN (SELECT group_id FROM memberships WHERE user_id = ?1)
)`;

const expenseSelect = `
  SELECT e.*, (
    SELECT json_group_array(json_object('user_id', s.user_id, 'share_cents', s.share_cents) ORDER BY s.user_id)
    FROM splits s WHERE s.expense_id = e.id
  ) AS splits FROM expenses e
`;

const groupSelect = `
  SELECT g.*, (
    SELECT json_group_array(json_object('id', u.id, 'name', u.name, 'email', u.email) ORDER BY u.id)
    FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.group_id = g.id
  ) AS members FROM groups g
`;

function expenseOutput(row) {
  return { ...row, splits: JSON.parse(row.splits) };
}

function groupOutput(row) {
  return { ...row, members: JSON.parse(row.members) };
}

async function requireMembership(db, groupId, userId) {
  const membership = await db.prepare('SELECT 1 FROM memberships WHERE group_id = ? AND user_id = ?')
    .bind(groupId, userId).first();
  if (!membership) throw new HTTPException(404, { message: 'Group not found' });
}

async function requireExpense(db, expenseId, userId) {
  const expense = await db.prepare(`${expenseSelect} WHERE ${visibleExpense} AND e.id = ?2`)
    .bind(userId, expenseId).first();
  if (!expense) throw new HTTPException(404, { message: 'Expense not found' });
  return expense;
}

export async function listExpenses(c) {
  const { results } = await c.env.DB.prepare(`
    ${expenseSelect} WHERE ${visibleExpense} ORDER BY e.date DESC, e.id DESC
  `).bind(c.get('user').id).all();
  return c.json(results.map(expenseOutput));
}

export async function readExpense(c) {
  const expense = await requireExpense(c.env.DB, routeId(c.req.param('id')), c.get('user').id);
  return c.json(expenseOutput(expense));
}

export async function createExpense(c) {
  const db = c.env.DB;
  const userId = c.get('user').id;
  const { amount, date, category, note, groupId } = expenseValues(await readBody(c));
  if (groupId !== null) await requireMembership(db, groupId, userId);
  const [, { results: [expense] }] = await db.batch([
    db.prepare(`
      INSERT INTO expenses (amount_cents, date, category, note, group_id, paid_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(amount, date, category, note, groupId, userId),
    db.prepare(`${expenseSelect} WHERE e.id = last_insert_rowid()`),
  ]);
  return c.json(expenseOutput(expense), 201);
}

export async function updateExpense(c) {
  const db = c.env.DB;
  const userId = c.get('user').id;
  const id = routeId(c.req.param('id'));
  const current = await requireExpense(db, id, userId);
  if (current.paid_by !== userId) throw new HTTPException(403, { message: 'Only the payer can edit an expense' });
  const { amount, date, category, note, groupId } = expenseValues(await readBody(c));
  if (groupId !== null) await requireMembership(db, groupId, userId);
  const [, { results: [expense] }] = await db.batch([
    db.prepare(`
      UPDATE expenses SET amount_cents = ?, date = ?, category = ?, note = ?, group_id = ?
      WHERE id = ? AND paid_by = ?
    `).bind(amount, date, category, note, groupId, id, userId),
    db.prepare(`${expenseSelect} WHERE e.id = ? AND e.paid_by = ?`).bind(id, userId),
  ]);
  if (!expense) throw new HTTPException(404, { message: 'Expense not found' });
  return c.json(expenseOutput(expense));
}

export async function deleteExpense(c) {
  const db = c.env.DB;
  const userId = c.get('user').id;
  const id = routeId(c.req.param('id'));
  const expense = await requireExpense(db, id, userId);
  if (expense.paid_by !== userId) throw new HTTPException(403, { message: 'Only the payer can delete an expense' });
  const { meta } = await db.prepare('DELETE FROM expenses WHERE id = ? AND paid_by = ?').bind(id, userId).run();
  if (!meta.changes) throw new HTTPException(404, { message: 'Expense not found' });
  return c.body(null, 204);
}

export async function listGroups(c) {
  const { results } = await c.env.DB.prepare(`
    ${groupSelect} WHERE g.id IN (SELECT group_id FROM memberships WHERE user_id = ?)
    ORDER BY g.id DESC
  `).bind(c.get('user').id).all();
  return c.json(results.map(groupOutput));
}

export async function readGroup(c) {
  const db = c.env.DB;
  const id = routeId(c.req.param('id'));
  await requireMembership(db, id, c.get('user').id);
  const group = await db.prepare(`${groupSelect} WHERE g.id = ?`).bind(id).first();
  return c.json(groupOutput(group));
}

export async function createGroup(c) {
  const data = await readBody(c);
  const name = boundedString(data.name, 'Group name', 1, 120).trim();
  if (!name) invalid('Group name cannot be blank');
  const user = c.get('user');
  const group = await c.env.DB.prepare(`
    INSERT INTO groups (name, owner_id) VALUES (?, ?) RETURNING id, name, owner_id
  `).bind(name, user.id).first();
  return c.json({ ...group, members: [user] }, 201);
}

export async function addMember(c) {
  const db = c.env.DB;
  const id = routeId(c.req.param('id'));
  const userId = c.get('user').id;
  await requireMembership(db, id, userId);
  const group = await db.prepare('SELECT owner_id FROM groups WHERE id = ?').bind(id).first();
  if (group.owner_id !== userId) throw new HTTPException(403, { message: 'Only the group owner can add members' });
  const email = emailAddress((await readBody(c)).email);
  const user = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (!user) throw new HTTPException(404, { message: 'User must register before joining' });
  const [{ meta }, { results: [updated] }] = await db.batch([
    db.prepare('INSERT INTO memberships (group_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(id, user.id),
    db.prepare(`${groupSelect} WHERE g.id = ?`).bind(id),
  ]);
  if (!meta.changes) throw new HTTPException(409, { message: 'User already belongs to the group' });
  return c.json(groupOutput(updated));
}

export async function dashboard(c) {
  const month = c.req.query('month') ?? new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith('0000')) invalid('Invalid month');
  const db = c.env.DB;
  const userId = c.get('user').id;
  const [{ results }, { results: [{ group_count }] }] = await db.batch([
    db.prepare(`
      SELECT e.category, COUNT(*) AS count,
        SUM(CASE WHEN e.group_id IS NULL THEN e.amount_cents ELSE 0 END) AS personal,
        SUM(COALESCE(s.share_cents, 0)) AS shared
      FROM expenses e LEFT JOIN splits s ON s.expense_id = e.id AND s.user_id = ?1
      WHERE ${visibleExpense} AND e.date BETWEEN ?2 AND ?3
      GROUP BY e.category ORDER BY e.category
    `).bind(userId, `${month}-01`, `${month}-31`),
    db.prepare('SELECT COUNT(*) AS group_count FROM memberships WHERE user_id = ?').bind(userId),
  ]);
  const totals = { month, personal_spend_cents: 0, shared_spend_cents: 0, expense_count: 0, group_count, categories: [] };
  for (const { category, count, personal, shared } of results) {
    totals.personal_spend_cents += personal;
    totals.shared_spend_cents += shared;
    totals.expense_count += count;
    totals.categories.push({ category, amount_cents: personal + shared });
  }
  return c.json(totals);
}
