import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { authenticate, login, logout, register } from './auth.js';
import {
  addMember, createExpense, createGroup, dashboard, deleteExpense, listExpenses,
  listGroups, readExpense, readGroup, updateExpense,
} from './ledger.js';

export const app = new Hono({ strict: false }).basePath('/api');

app.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  const origin = c.req.header('Origin');
  if (origin && !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && origin !== new URL(c.req.url).origin) {
    throw new HTTPException(403, { message: 'Cross-origin requests are not allowed' });
  }
  await next();
});

app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ detail: error.message }, error.status);
  console.error(error);
  return c.json({ detail: 'Internal server error' }, 500);
});
app.notFound((c) => c.json({ detail: 'Not Found' }, 404));

app.get('/health', async (c) => {
  await c.env.DB.prepare('SELECT id FROM users LIMIT 1').first();
  return c.json({ status: 'ok', service: 'ledgersplit' });
});
app.post('/auth/register', register);
app.post('/auth/login', login);
app.post('/auth/logout', logout);
app.get('/auth/me', authenticate, (c) => c.json(c.get('user')));

app.get('/expenses', authenticate, listExpenses);
app.post('/expenses', authenticate, createExpense);
app.get('/expenses/:id', authenticate, readExpense);
app.put('/expenses/:id', authenticate, updateExpense);
app.delete('/expenses/:id', authenticate, deleteExpense);
app.get('/groups', authenticate, listGroups);
app.post('/groups', authenticate, createGroup);
app.get('/groups/:id', authenticate, readGroup);
app.post('/groups/:id/members', authenticate, addMember);
app.get('/dashboard', authenticate, dashboard);
