import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { flags } from '../env';
import { encrypt, randomToken, sha256 } from '../lib/crypto';
import { appUrl, fail, readJson, requireIdentity, requireUser } from '../lib/http';
import { createUser, endSession, mergeUser, secureCookie, startSession } from '../lib/session';
import { fetchMyChannel, revoke, SCOPE_PUBLISH, SCOPE_READ, tokenContext, tokenRequest, YouTubeError, type ChannelRow } from '../lib/youtube';

export const auth = new Hono<AppEnv>();
const STATE_COOKIE = 'ob_oauth';

/** Starts an authorisation-code flow with PKCE and a single-use state bound to this browser. */
async function authorizeUrl(c: Context<AppEnv>, purpose: 'login' | 'youtube', scope: string, userId: string | null) {
  const state = randomToken();
  const verifier = randomToken(32);
  await c.env.DB.prepare('INSERT INTO oauth_states (state_hash, verifier, purpose, user_id, expires_at) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(state), verifier, purpose, userId, Date.now() + 600_000)
    .run();
  setCookie(c, STATE_COOKIE, state, { httpOnly: true, secure: secureCookie(c), sameSite: 'Lax', path: '/api/auth', maxAge: 600 });
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID!,
    redirect_uri: `${appUrl(c)}/api/auth/google/callback`,
    response_type: 'code',
    scope,
    state,
    code_challenge: await sha256(verifier),
    code_challenge_method: 'S256',
    ...(purpose === 'youtube' ? { access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' } : { prompt: 'select_account' }),
  }).toString();
  return url.toString();
}

auth.get('/auth/google', async (c) => {
  if (!flags(c.env).auth) fail(501, 'Google sign-in is not configured on this server.');
  return c.redirect(await authorizeUrl(c, 'login', 'openid email profile', null));
});

/** The ID token arrives straight from Google over TLS, so claims are checked without re-verifying the signature. */
function identity(idToken: string, clientId: string) {
  const part = idToken.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/');
  const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (ch) => ch.charCodeAt(0))));
  const issuer = ['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss);
  if (!issuer || claims.aud !== clientId || claims.exp * 1000 < Date.now() || !claims.sub) throw new Error('Invalid identity token.');
  return { sub: String(claims.sub), email: claims.email_verified ? String(claims.email) : undefined, name: String(claims.name || 'Creator') };
}

auth.get('/auth/google/callback', async (c) => {
  const state = c.req.query('state') ?? '';
  const cookie = getCookie(c, STATE_COOKIE);
  deleteCookie(c, STATE_COOKIE, { path: '/api/auth' });
  if (!flags(c.env).auth) fail(501, 'Google sign-in is not configured on this server.');
  if (!state || state !== cookie) return c.redirect('/dashboard?error=state');
  const pending = await c.env.DB.prepare('DELETE FROM oauth_states WHERE state_hash = ? AND expires_at > ? RETURNING verifier, purpose, user_id')
    .bind(await sha256(state), Date.now())
    .first<{ verifier: string; purpose: 'login' | 'youtube'; user_id: string | null }>();
  if (!pending) return c.redirect('/dashboard?error=state');
  const back = pending.purpose === 'youtube' ? '/settings/integrations' : '/dashboard';
  const code = c.req.query('code');
  if (!code) return c.redirect(`${back}?error=denied`);

  try {
    const token = await tokenRequest(c.env, {
      grant_type: 'authorization_code',
      code,
      code_verifier: pending.verifier,
      redirect_uri: `${appUrl(c)}/api/auth/google/callback`,
    });
    const current = c.get('user');

    if (pending.purpose === 'login') {
      const who = identity(token.id_token ?? '', c.env.GOOGLE_CLIENT_ID!);
      const existing = await c.env.DB.prepare('SELECT id FROM users WHERE google_sub = ?').bind(who.sub).first<{ id: string }>();
      const userId = existing?.id ?? (await createUser(c.env, { googleSub: who.sub, email: who.email, name: who.name }));
      if (current && !current.google_sub) await mergeUser(c.env, current.id, userId);
      await endSession(c);
      await startSession(c, userId, 30);
      return c.redirect('/dashboard');
    }

    // Channel connection must finish in the same account that started it.
    if (!current || current.id !== pending.user_id) return c.redirect(`${back}?error=state`);
    const info = await fetchMyChannel(c.env, token.access_token);
    const context = tokenContext({ user_id: current.id, youtube_channel_id: info.id });
    const key = c.env.TOKEN_ENCRYPTION_KEY!;
    await c.env.DB.prepare(
      `INSERT INTO channels (id, user_id, youtube_channel_id, channel_title, thumbnail_url, encrypted_access_token, encrypted_refresh_token,
         token_expiry, scopes, subscriber_count, stats_fetched_at, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)
       ON CONFLICT(user_id, youtube_channel_id) DO UPDATE SET channel_title = ?4, thumbnail_url = ?5, encrypted_access_token = ?6,
         encrypted_refresh_token = COALESCE(?7, encrypted_refresh_token), token_expiry = ?8, scopes = ?9, subscriber_count = ?10,
         stats_fetched_at = ?11, revoked_at = NULL`,
    )
      .bind(
        crypto.randomUUID(), current.id, info.id, info.title, info.thumbnail,
        await encrypt(key, token.access_token, context),
        token.refresh_token ? await encrypt(key, token.refresh_token, context) : null,
        Date.now() + token.expires_in * 1000, token.scope, info.subscriberCount, Date.now(),
      )
      .run();
    return c.redirect(`${back}?connected=1`);
  } catch (e) {
    console.error('oauth callback failed', e instanceof Error ? e.message : 'unknown');
    return c.redirect(`${back}?error=${e instanceof YouTubeError && /no YouTube channel/.test(e.message) ? 'nochannel' : 'google'}`);
  }
});

auth.post('/auth/logout', async (c) => {
  await endSession(c);
  return c.json({ ok: true });
});

auth.post('/channels/connect', async (c) => {
  if (!flags(c.env).youtube) fail(501, 'YouTube is not configured on this server.');
  const user = requireIdentity(c);
  const { publish } = await readJson(c, z.object({ publish: z.boolean() }));
  // Ask for write access only when the user wants publishing.
  return c.json({ url: await authorizeUrl(c, 'youtube', publish ? SCOPE_PUBLISH : SCOPE_READ, user.id) });
});

auth.delete('/account', async (c) => {
  const user = requireUser(c);
  const { results: channels } = await c.env.DB.prepare('SELECT * FROM channels WHERE user_id = ?').bind(user.id).all<ChannelRow>();
  for (const channel of channels) await revoke(c.env, channel);
  if (c.env.UPLOADS) {
    const { results } = await c.env.DB.prepare('SELECT id FROM assets WHERE user_id = ? AND data IS NULL').bind(user.id).all<{ id: string }>();
    if (results.length) await c.env.UPLOADS.delete(results.map((r) => r.id));
  }
  await endSession(c);
  await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id).run();
  return c.json({ ok: true });
});
