/** Official Google OAuth and YouTube Data API v3 only. Tokens never leave the Worker. */
import { readChannel, replaceBanner, requestToken, YouTubeError, type ChannelInfo } from '../../shared/youtube-api';
import type { Env } from '../env';
import { decrypt, encrypt } from './crypto';

export const SCOPE_READ = 'https://www.googleapis.com/auth/youtube.readonly';
/** Needed by channels.update; youtube.upload alone cannot set a banner. */
export const SCOPE_PUBLISH = 'https://www.googleapis.com/auth/youtube';

export { YouTubeError };

export const tokenRequest = (env: Env, params: Record<string, string>) => requestToken(env.GOOGLE_CLIENT_ID!, env.GOOGLE_CLIENT_SECRET!, params);

export interface ChannelRow {
  id: string;
  user_id: string;
  youtube_channel_id: string;
  channel_title: string;
  thumbnail_url: string | null;
  encrypted_access_token: string | null;
  encrypted_refresh_token: string | null;
  token_expiry: number | null;
  scopes: string;
  subscriber_count: number | null;
  stats_fetched_at: number | null;
}

export const tokenContext = (row: { user_id: string; youtube_channel_id: string }) => `${row.user_id}:${row.youtube_channel_id}`;
export const canPublish = (row: ChannelRow) => !!row.encrypted_refresh_token && row.scopes.split(' ').includes(SCOPE_PUBLISH);

/** Records that access is gone and drops the data it authorised. */
export const markRevoked = (env: Env, channelId: string) =>
  env.DB.batch([
    env.DB.prepare(
      `UPDATE channels SET encrypted_access_token = NULL, encrypted_refresh_token = NULL, token_expiry = NULL, scopes = '',
       subscriber_count = NULL, stats_fetched_at = NULL, thumbnail_url = NULL, revoked_at = ? WHERE id = ?`,
    ).bind(Date.now(), channelId),
    env.DB.prepare(`UPDATE update_jobs SET enabled = 0, status = 'failed', error_message = 'Google access was revoked.' WHERE channel_id = ?`).bind(channelId),
  ]);

export async function accessToken(env: Env, row: ChannelRow): Promise<string> {
  if (!env.TOKEN_ENCRYPTION_KEY) throw new YouTubeError('YouTube is not configured on this server.');
  if (!row.encrypted_refresh_token) throw new YouTubeError('Reconnect your channel to continue.', true);
  if (row.encrypted_access_token && (row.token_expiry ?? 0) > Date.now() + 60_000) {
    return decrypt(env.TOKEN_ENCRYPTION_KEY, row.encrypted_access_token, tokenContext(row));
  }
  try {
    const token = await tokenRequest(env, {
      grant_type: 'refresh_token',
      refresh_token: await decrypt(env.TOKEN_ENCRYPTION_KEY, row.encrypted_refresh_token, tokenContext(row)),
    });
    await env.DB.prepare('UPDATE channels SET encrypted_access_token = ?, token_expiry = ? WHERE id = ?')
      .bind(await encrypt(env.TOKEN_ENCRYPTION_KEY, token.access_token, tokenContext(row)), Date.now() + token.expires_in * 1000, row.id)
      .run();
    return token.access_token;
  } catch (e) {
    if (e instanceof YouTubeError && e.revoked) await markRevoked(env, row.id);
    throw e;
  }
}

/** Atomically spends daily quota units, or refuses. Days follow Pacific time like Google's reset. */
export async function spendQuota(env: Env, units: number) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
  const cap = Number(env.YOUTUBE_DAILY_QUOTA) || 9000;
  const row = await env.DB.prepare(
    `INSERT INTO quota_usage (day, units) VALUES (?1, ?2)
     ON CONFLICT(day) DO UPDATE SET units = units + ?2 WHERE units + ?2 <= ?3 RETURNING units`,
  )
    .bind(day, units, cap)
    .first<{ units: number }>();
  if (!row) throw new YouTubeError('This server has used its YouTube quota for today. Try again tomorrow.');
}

export async function fetchMyChannel(env: Env, token: string): Promise<ChannelInfo> {
  await spendQuota(env, 1);
  return readChannel(token);
}

export async function refreshStats(env: Env, row: ChannelRow): Promise<ChannelInfo> {
  const info = await fetchMyChannel(env, await accessToken(env, row));
  if (info.id !== row.youtube_channel_id) throw new YouTubeError('Google returned a different channel. Reconnect this one.');
  await env.DB.prepare('UPDATE channels SET channel_title = ?, thumbnail_url = ?, subscriber_count = ?, stats_fetched_at = ? WHERE id = ?')
    .bind(info.title, info.thumbnail, info.subscriberCount, Date.now(), row.id)
    .run();
  return info;
}

/** Resolves only once YouTube has confirmed the upload and the channel update. */
export async function publishBanner(env: Env, row: ChannelRow, image: Uint8Array<ArrayBuffer>, contentType: string) {
  if (!canPublish(row)) throw new YouTubeError('Publishing is not authorised for this channel.');
  const token = await accessToken(env, row);
  const info = await fetchMyChannel(env, token);
  if (info.id !== row.youtube_channel_id) throw new YouTubeError('Google returned a different channel. Reconnect this one.');
  await spendQuota(env, 100);
  await replaceBanner(token, info, image, contentType);
}

export async function revoke(env: Env, row: ChannelRow) {
  const sealed = row.encrypted_refresh_token ?? row.encrypted_access_token;
  if (!sealed || !env.TOKEN_ENCRYPTION_KEY) return true;
  try {
    const token = await decrypt(env.TOKEN_ENCRYPTION_KEY, sealed, tokenContext(row));
    const res = await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export const recordUpdate = (env: Env, row: ChannelRow, source: 'manual' | 'auto', status: 'success' | 'failed', message: string | null) =>
  env.DB.prepare('INSERT INTO update_history (user_id, channel_id, status, source, message, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(row.user_id, row.id, status, source, message, Date.now())
    .run();
