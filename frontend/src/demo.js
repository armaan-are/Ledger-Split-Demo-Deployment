import { roundUpSplit } from './splits.js';

const STORAGE_KEY = 'ledgersplit-demo-v1';

const roommates = [
  { id: 2, name: 'Jo Rivera', email: 'jo@example.com' },
  { id: 3, name: 'Alex Chen', email: 'alex@example.com' },
];

function equalShares(amount, members) {
  const { shareCents } = roundUpSplit(amount, members.length);
  return [...members].sort((a, b) => a.id - b.id)
    .map(({ id }) => ({ user_id: id, share_cents: shareCents }));
}

export function createDemo(storage) {
  function read() {
    const saved = storage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : null;
  }

  function write(state) {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  return {
    get user() {
      const state = read();
      return state?.people.find(person => person.id === state.actor) ?? null;
    },
    get people() { return read()?.people ?? []; },

    start(username, date) {
      const owner = { id: 1, name: username.trim(), email: 'you@example.com' };
      const group = { id: 1, owner_id: owner.id, name: 'Apartment 4B', members: [owner, roommates[0]] };
      const groupExpense = {
        id: 2, paid_by: owner.id, group_id: group.id, amount_cents: 1001, date,
        category: 'Food', note: 'Groceries', splits: equalShares(1001, group.members),
      };
      const personalExpense = {
        id: 1, paid_by: owner.id, group_id: null, amount_cents: 2450, date,
        category: 'Transport', note: 'Train fare', splits: [],
      };
      const previousMonth = new Date(`${date}T12:00:00Z`);
      previousMonth.setUTCDate(0);
      const previousMonthKey = previousMonth.toISOString().slice(0, 7);
      const history = [
        ['03', 'Food', 'Coffee and lunch', 1860, false],
        ['07', 'Utilities', 'Internet', 6000, true],
        ['12', 'Transport', 'Train fare', 2450, false],
        ['18', 'Food', 'Groceries', 4101, true],
        ['24', 'Entertainment', 'Movie tickets', 2600, true],
        ['27', 'School', 'Notebook', 875, false],
      ].map(([day, category, note, amount_cents, shared], index) => ({
        id: index + 3, paid_by: owner.id, date: `${previousMonthKey}-${day}`, category, note, amount_cents,
        group_id: shared ? group.id : null, splits: shared ? equalShares(amount_cents, group.members) : [],
      }));
      write({
        actor: owner.id, people: [owner, ...roommates], groups: [group],
        expenses: [groupExpense, personalExpense, ...history], nextExpense: history.length + 3, nextGroup: 2,
      });
      return owner;
    },

    switchUser(id) {
      const state = read();
      const user = state.people.find(person => person.id === id);
      if (!user) throw new Error('Demo user not found');
      write({ ...state, actor: id });
      return user;
    },

    exit() { storage.removeItem(STORAGE_KEY); },

    async request(path, { method = 'GET', body } = {}) {
      const state = read();
      if (!state) throw new Error('Start a demo first');
      const { actor, expenses, groups, people } = state;
      const data = body ? JSON.parse(body) : {};
      const url = new URL(path, 'https://demo.invalid');
      const [, resource, idParam, action] = url.pathname.split('/');
      const id = Number(idParam);
      const joined = groups.filter(group => group.members.some(member => member.id === actor));
      const visible = expenses.filter(expense => expense.group_id === null
        ? expense.paid_by === actor : joined.some(group => group.id === expense.group_id));
      visible.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

      if (resource === 'dashboard') {
        const month = url.searchParams.get('month');
        const current = visible.filter(expense => expense.date.startsWith(month + '-'));
        const totals = {
          month, personal_spend_cents: 0, shared_spend_cents: 0,
          expense_count: current.length, group_count: joined.length,
        };
        const categories = new Map();
        for (const expense of current) {
          const amount = expense.group_id === null ? expense.amount_cents
            : expense.splits.find(split => split.user_id === actor)?.share_cents ?? 0;
          const key = expense.group_id === null ? 'personal_spend_cents' : 'shared_spend_cents';
          totals[key] += amount;
          categories.set(expense.category, (categories.get(expense.category) ?? 0) + amount);
        }
        return { ...totals, categories: [...categories].map(([category, amount_cents]) => ({ category, amount_cents })) };
      }

      if (resource === 'expenses') {
        const existing = visible.find(expense => expense.id === id);
        if (method === 'GET') {
          if (!idParam) return visible;
          if (!existing) throw new Error('Expense not found');
          return existing;
        }
        if (idParam && !existing) throw new Error('Expense not found');
        if (existing && existing.paid_by !== actor) throw new Error('Only the payer can change an expense');
        if (method === 'DELETE') {
          state.expenses = expenses.filter(expense => expense.id !== id);
          write(state);
          return null;
        }

        const group = joined.find(item => item.id === data.group_id);
        if (data.group_id !== null && !group) throw new Error('Group not found');
        if (!Number.isInteger(data.amount_cents) || data.amount_cents < 1 || data.amount_cents > 100_000_000) {
          throw new Error('Enter an amount between $0.01 and $1,000,000.');
        }
        const date = new Date(data.date);
        if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== data.date || data.date.startsWith('0000-')) {
          throw new Error('Enter a valid date');
        }
        const expense = {
          ...data, id: existing?.id ?? state.nextExpense++, paid_by: actor, note: data.note.trim(),
          splits: group ? equalShares(data.amount_cents, group.members) : [],
        };
        state.expenses = [...expenses.filter(item => item.id !== expense.id), expense];
        write(state);
        return expense;
      }

      if (resource === 'groups') {
        if (method === 'GET' && !idParam) return [...joined].reverse();
        if (method === 'POST' && !idParam) {
          const name = data.name.trim();
          if (!name) throw new Error('Enter a group name');
          const group = { id: state.nextGroup++, owner_id: actor, name, members: [people.find(person => person.id === actor)] };
          groups.push(group);
          write(state);
          return group;
        }

        const group = joined.find(item => item.id === id);
        if (!group) throw new Error('Group not found');
        if (method === 'GET') return group;
        if (action === 'members' && method === 'POST') {
          if (group.owner_id !== actor) throw new Error('Only the group owner can add members');
          const member = people.find(person => person.email === data.email.trim().toLowerCase());
          if (!member) throw new Error('Use one of the sample email addresses in the demo.');
          if (group.members.some(person => person.id === member.id)) throw new Error('User already belongs to the group');
          group.members.push(member);
          group.members.sort((a, b) => a.id - b.id);
          write(state);
          return group;
        }
      }

      throw new Error('Demo action unavailable');
    },
  };
}
