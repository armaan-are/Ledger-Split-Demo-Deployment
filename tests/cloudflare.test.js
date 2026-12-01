import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';

const wrangler = 'node_modules/wrangler/bin/wrangler.js';
const secret = 'integration-test-only-secret-xxxxxxxx';
const targets = [
  {
    name: 'Pages',
    configArgs: [],
    devArgs: ['pages', 'dev', '--binding', `AUTH_PEPPER=${secret}`, '--binding', 'DEMO_LOGIN=false'],
  },
  {
    name: 'Workers',
    configArgs: ['--config', 'wrangler.workers.jsonc'],
    devArgs: ['dev', '--config', 'wrangler.workers.jsonc', '--var', `AUTH_PEPPER:${secret}`, '--var', 'DEMO_LOGIN:false'],
  },
];

for (const target of targets) {
  describe(target.name, () => {
    const state = mkdtempSync(join(tmpdir(), 'ledgersplit-test-'));
    const env = { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false' };
    let server;
    let baseUrl;
    let logs = '';

    before(async () => {
      execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state, ...target.configArgs], {
        env, timeout: 30_000, stdio: 'inherit',
      });

      const socket = createServer();
      await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve));
      const { port } = socket.address();
      await new Promise((resolve) => socket.close(resolve));
      baseUrl = `http://127.0.0.1:${port}`;
      server = spawn(process.execPath, [
        wrangler, ...target.devArgs, '--ip', '127.0.0.1', '--port', String(port),
        '--inspector-port', '0', '--persist-to', state,
      ], { env });
      for (const stream of [server.stdout, server.stderr]) {
        stream.on('data', (chunk) => { logs += chunk; });
      }

      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline && server.exitCode === null) {
        const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1_000) }).catch(() => null);
        if (response?.ok && response.headers.get('content-type')?.includes('application/json')) return;
        await setTimeout(100);
      }
      assert.fail(`${target.name} did not start with working D1 migrations.\n${logs}`);
    });

    after(async () => {
      if (server && server.exitCode === null && server.signalCode === null) {
        const closed = new Promise((resolve) => server.once('close', resolve));
        server.kill();
        await closed;
      }
      rmSync(state, { recursive: true, force: true });
    });

    function client() {
      let cookie = '';
      return {
        get cookie() { return cookie; },
        async request(path, { method = 'GET', body, status = 200, headers = {} } = {}) {
          const response = await fetch(`${baseUrl}${path}`, {
            method,
            headers: { cookie, ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers },
            body: body === undefined ? undefined : JSON.stringify(body),
          });
          const data = response.status === 204 ? null : await response.json();
          assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(data)}\n${logs}`);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          const setCookie = response.headers.get('set-cookie');
          if (setCookie) cookie = setCookie.split(';')[0];
          return { data, setCookie };
        },
      };
    }

    const password = 'correct-password-123';
    const register = (user, name, email) => user.request('/api/auth/register', {
      method: 'POST', body: { name, email, password }, status: 201,
    });
    const expense = (amount_cents, group_id = null) => ({
      date: '2026-11-17', category: 'Food', note: 'Groceries', amount_cents, group_id,
    });

    test('serves the UI, its build assets, and JSON API responses', async () => {
      const home = await fetch(baseUrl);
      assert.equal(home.status, 200);
      const asset = (await home.text()).match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
      assert.ok(asset);
      const script = await fetch(`${baseUrl}${asset}`);
      assert.equal(script.status, 200);
      assert.match(script.headers.get('content-type'), /javascript/);
      assert.deepEqual((await client().request('/api/health')).data, { status: 'ok', service: 'ledgersplit' });
      await client().request('/api', { status: 404 });
      await client().request('/api/unknown/path', { status: 404 });
    });

    test('registration, login, rejection, and server-side logout', async () => {
      const sam = client();
      const stranger = client();
      await stranger.request('/api/auth/me', { status: 401 });
      await sam.request('/api/auth/register', {
        method: 'POST', body: { name: 'Sam', email: 'invalid', password }, status: 422,
      });
      const { data, setCookie } = await register(sam, 'Sam', 'Sam@example.com');
      assert.deepEqual(Object.keys(data).sort(), ['email', 'id', 'name']);
      assert.equal(data.email, 'sam@example.com');
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /SameSite=Lax/i);
      await sam.request('/api/auth/register', {
        method: 'POST', body: { name: 'Sam', email: 'sam@example.com', password }, status: 409,
      });
      assert.deepEqual((await sam.request('/api/auth/me')).data, data);
      await sam.request('/api/auth/logout', {
        method: 'POST', headers: { Origin: 'https://other.example' }, status: 403,
      });
      const previousCookie = sam.cookie;
      await sam.request('/api/auth/logout', { method: 'POST' });
      await sam.request('/api/auth/me', { headers: { cookie: previousCookie }, status: 401 });
      await sam.request('/api/auth/login', {
        method: 'POST', body: { email: 'sam@example.com', password: 'bad-password' }, status: 401,
      });
      await sam.request('/api/auth/login', {
        method: 'POST', body: { email: 'SAM@example.com', password },
      });
      assert.deepEqual((await sam.request('/api/auth/me')).data, data);
      await stranger.request('/api/auth/me', { status: 401 });
    });

    test('expense CRUD keeps personal data private and group split snapshots consistent', async () => {
      const payer = client();
      const roommate = client();
      const newMember = client();
      const { data: sam } = await register(payer, 'Payer', 'payer@example.com');
      const { data: jo } = await register(roommate, 'Roommate', 'roommate@example.com');
      const { data: alex } = await register(newMember, 'New Member', 'new-member@example.com');
      const { data: group } = await payer.request('/api/groups', {
        method: 'POST', body: { name: 'Apartment 4B' }, status: 201,
      });
      assert.deepEqual(group.members, [sam]);
      await roommate.request(`/api/groups/${group.id}`, { status: 404 });
      assert.deepEqual((await roommate.request('/api/groups')).data, []);
      await roommate.request('/api/expenses', { method: 'POST', body: expense(1001, group.id), status: 404 });

      const membersUrl = `/api/groups/${group.id}/members`;
      await payer.request(membersUrl, { method: 'POST', body: { email: 'missing@example.com' }, status: 404 });
      await payer.request(membersUrl, { method: 'POST', body: { email: jo.email } });
      await payer.request(membersUrl, { method: 'POST', body: { email: jo.email }, status: 409 });
      const { data: personal } = await payer.request('/api/expenses', { method: 'POST', body: expense(1234), status: 201 });
      assert.deepEqual(personal.splits, []);
      await roommate.request(`/api/expenses/${personal.id}`, { status: 404 });
      const { data: shared } = await payer.request('/api/expenses', { method: 'POST', body: expense(1001, group.id), status: 201 });
      const sharedUrl = `/api/expenses/${shared.id}`;
      assert.deepEqual(shared.splits, [
        { user_id: sam.id, share_cents: 501 }, { user_id: jo.id, share_cents: 500 },
      ]);
      await payer.request(membersUrl, { method: 'POST', body: { email: alex.email } });
      assert.deepEqual((await newMember.request(sharedUrl)).data.splits, shared.splits);
      assert.deepEqual((await roommate.request('/api/expenses')).data.map((row) => row.id), [shared.id]);
      await roommate.request(sharedUrl, { method: 'PUT', body: expense(2003, group.id), status: 403 });
      await roommate.request(sharedUrl, { method: 'DELETE', status: 403 });
      await roommate.request(membersUrl, { method: 'POST', body: { email: alex.email }, status: 403 });

      const { data: updated } = await payer.request(sharedUrl, { method: 'PUT', body: expense(2003, group.id) });
      assert.deepEqual(updated.splits, [
        { user_id: sam.id, share_cents: 668 }, { user_id: jo.id, share_cents: 668 }, { user_id: alex.id, share_cents: 667 },
      ]);
      await payer.request(sharedUrl, { method: 'PUT', body: expense(100, 999), status: 404 });
      assert.deepEqual((await payer.request(sharedUrl)).data, updated);
      assert.deepEqual((await payer.request('/api/dashboard?month=2026-11')).data, {
        month: '2026-11', personal_spend_cents: 1234, shared_spend_cents: 668, expense_count: 2,
        group_count: 1, categories: [{ category: 'Food', amount_cents: 1902 }],
      });
      assert.equal((await roommate.request('/api/dashboard?month=2026-11')).data.shared_spend_cents, 668);
      assert.deepEqual((await payer.request(sharedUrl, { method: 'PUT', body: expense(2003) })).data.splits, []);
      await roommate.request(sharedUrl, { status: 404 });
      await payer.request(sharedUrl, { method: 'PUT', body: expense(2003, group.id) });
      await payer.request(sharedUrl, { method: 'DELETE', status: 204 });
      await roommate.request(sharedUrl, { status: 404 });
      await payer.request('/api/expenses', { method: 'POST', body: { ...expense(100), date: '2026-02-30' }, status: 422 });
      await payer.request('/api/dashboard?month=2026-13', { status: 422 });
    });
  });
}
