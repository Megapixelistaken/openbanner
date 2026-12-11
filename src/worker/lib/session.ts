import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppEnv, Env, UserRow } from '../env';
import { randomToken, sha256 } from './crypto';

const COOKIE = 'ob_session';
const DAY = 86_400_000;

export const secureCookie = (c: Context<AppEnv>) => new URL(c.req.url).protocol === 'https:';

export async function userFromRequest(c: Context<AppEnv>): Promise<UserRow | null> {
  const token = getCookie(c, COOKIE);
  if (!token) return null;
  return c.env.DB.prepare(
    `SELECT u.id, u.google_sub, u.email, u.display_name FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id_hash = ? AND s.expires_at > ?`,
  )
    .bind(await sha256(token), Date.now())
    .first<UserRow>();
}

export async function startSession(c: Context<AppEnv>, userId: string, days: number) {
  const token = randomToken(32);
  await c.env.DB.prepare('INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256(token), userId, Date.now() + days * DAY)
    .run();
  setCookie(c, COOKIE, token, { httpOnly: true, secure: secureCookie(c), sameSite: 'Lax', path: '/', maxAge: days * 86400 });
}

export async function endSession(c: Context<AppEnv>) {
  const token = getCookie(c, COOKIE);
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(await sha256(token)).run();
  deleteCookie(c, COOKIE, { path: '/', secure: secureCookie(c) });
}

export async function createUser(env: Env, fields: { googleSub?: string; email?: string; name: string }): Promise<string> {
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO users (id, google_sub, email, display_name, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, fields.googleSub ?? null, fields.email ?? null, fields.name, Date.now())
    .run();
  return id;
}

/** Moves an anonymous account's work onto the signed-in account. */
export async function mergeUser(env: Env, from: string, to: string) {
  const move = (table: string) => env.DB.prepare(`UPDATE ${table} SET user_id = ? WHERE user_id = ?`).bind(to, from);
  await env.DB.batch([
    move('designs'),
    move('goals'),
    move('overlays'),
    // Identical uploads already on the target account stay with it.
    env.DB.prepare('UPDATE OR IGNORE assets SET user_id = ? WHERE user_id = ?').bind(to, from),
    env.DB.prepare('DELETE FROM users WHERE id = ? AND google_sub IS NULL').bind(from),
  ]);
}
