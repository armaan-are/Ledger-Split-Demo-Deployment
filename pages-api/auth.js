import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import { boundedString, emailAddress, invalid, readBody } from './input.js';

const COOKIE = 'ledgersplit_session';
const SESSION_SECONDS = 3600;
const ITERATIONS = 100_000;
const encoder = new TextEncoder();

function hex(bytes) {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function passwordHash(password, pepper, salt = hex(crypto.getRandomValues(new Uint8Array(16)))) {
  if (!pepper || pepper.length < 32) {
    throw new Error('Set AUTH_PEPPER to a stable secret of at least 32 characters');
  }
  const pepperKey = await crypto.subtle.importKey(
    'raw', encoder.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const peppered = await crypto.subtle.sign('HMAC', pepperKey, encoder.encode(password));
  const key = await crypto.subtle.importKey('raw', peppered, 'PBKDF2', false, ['deriveBits']);
  // Workers caps native PBKDF2 at 100,000 iterations.
  const hash = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: ITERATIONS,
  }, key, 256);
  return `pbkdf2-sha256$${ITERATIONS}$${salt}$${hex(hash)}`;
}

function tokenHash(token) {
  return crypto.subtle.digest('SHA-256', encoder.encode(token)).then(hex);
}

function sessionToken(c) {
  const token = getCookie(c, COOKIE);
  return token && /^[0-9a-f]{64}$/.test(token) ? token : null;
}

function cookieOptions(c) {
  return {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: new URL(c.req.url).protocol === 'https:',
  };
}

async function startSession(c, userId) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const now = Math.floor(Date.now() / 1000);
  const db = c.env.DB;
  const statements = [
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(await tokenHash(token), userId, now + SESSION_SECONDS),
  ];
  const previous = sessionToken(c);
  if (previous) statements.push(db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await tokenHash(previous)));
  await db.batch(statements);
  setCookie(c, COOKIE, token, { ...cookieOptions(c), maxAge: SESSION_SECONDS });
}

async function insertUser(db, name, email, hash) {
  return db.prepare(`
    INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)
    ON CONFLICT(email) DO NOTHING RETURNING id, name, email
  `).bind(name, email, hash).first();
}

export async function authenticate(c, next) {
  const token = sessionToken(c);
  const user = token && await c.env.DB.prepare(`
    SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).bind(await tokenHash(token), Math.floor(Date.now() / 1000)).first();
  if (!user) throw new HTTPException(401, { message: 'Authentication required' });
  c.set('user', user);
  await next();
}

export async function register(c) {
  const data = await readBody(c);
  const name = boundedString(data.name, 'Name', 1, 120).trim();
  if (!name) invalid('Name must not be blank');
  const email = emailAddress(data.email);
  const password = boundedString(data.password, 'Password', 8, 128);
  const user = await insertUser(c.env.DB, name, email, await passwordHash(password, c.env.AUTH_PEPPER));
  if (!user) throw new HTTPException(409, { message: 'Email already registered' });
  await startSession(c, user.id);
  return c.json(user, 201);
}

export async function login(c) {
  const data = await readBody(c);
  let email = boundedString(data.email, 'Email', 1, 255).trim().toLowerCase();
  const password = boundedString(data.password ?? '', 'Password', 0, 128);
  const url = new URL(c.req.url);
  const demo = c.env.DEMO_LOGIN === 'true' && url.protocol === 'http:'
    && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (demo && !email.includes('@')) email = `${email.replaceAll(' ', '.')}@uconn.edu`;
  const db = c.env.DB;
  const lookup = db.prepare('SELECT id, name, email, password_hash FROM users WHERE email = ?').bind(email);
  let user = await lookup.first();
  if (demo) {
    if (!user) {
      emailAddress(email);
      const name = email.split('@')[0].replace(/[._]/g, ' ')
        .replace(/\b\w/g, (letter) => letter.toUpperCase()).slice(0, 120) || 'Demo User';
      const hash = await passwordHash(password || 'demo', c.env.AUTH_PEPPER);
      user = await insertUser(db, name, email, hash) || await lookup.first();
    }
  } else {
    const stored = user?.password_hash ?? '';
    const salt = stored.split('$')[2] || '00000000000000000000000000000000';
    const candidate = await passwordHash(password, c.env.AUTH_PEPPER, salt);
    if (!user || candidate.length !== stored.length ||
        !crypto.subtle.timingSafeEqual(encoder.encode(candidate), encoder.encode(stored))) {
      throw new HTTPException(401, { message: 'Invalid email or password' });
    }
  }
  await startSession(c, user.id);
  return c.json({ id: user.id, name: user.name, email: user.email });
}

export async function logout(c) {
  const token = sessionToken(c);
  if (token) {
    await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await tokenHash(token)).run();
  }
  deleteCookie(c, COOKIE, cookieOptions(c));
  return c.json({ message: 'Logged out' });
}
