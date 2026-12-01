import { HTTPException } from 'hono/http-exception';

export function invalid(message) {
  throw new HTTPException(422, { message });
}

export async function readBody(c) {
  const data = await c.req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    invalid('Expected a JSON object');
  }
  return data;
}

export function boundedString(value, label, min, max) {
  const length = typeof value === 'string' ? [...value].length : -1;
  if (length < min || length > max) {
    invalid(`${label} must have ${min} to ${max} characters`);
  }
  return value;
}

export function emailAddress(value) {
  const email = boundedString(value, 'Email', 3, 255).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(email)) invalid('Enter a valid email address');
  return email;
}

export function routeId(value) {
  const id = Number(value);
  if (!/^-?\d+$/.test(value) || !Number.isSafeInteger(id)) invalid('Invalid ID');
  return id;
}

export function expenseValues(data) {
  const { amount_cents, date, category, note = '', group_id = null } = data;
  if (!Number.isInteger(amount_cents) || amount_cents < 1 || amount_cents > 100_000_000) {
    invalid('Amount must be between 1 and 100,000,000 cents');
  }
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000-')) {
    invalid('Enter a valid date');
  }
  const parsed = new Date(date);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    invalid('Enter a valid date');
  }
  const cleanCategory = boundedString(category, 'Category', 1, 60).trim();
  if (!cleanCategory) invalid('Category cannot be blank');
  if (group_id !== null && !Number.isSafeInteger(group_id)) invalid('Invalid group ID');
  return {
    amount: amount_cents,
    date,
    category: cleanCategory,
    note: boundedString(note, 'Note', 0, 500).trim(),
    groupId: group_id,
  };
}
