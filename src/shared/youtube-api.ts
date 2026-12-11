/** The raw Google OAuth and YouTube Data API v3 calls, shared by the app and the self-hosted updaters. */
const API = 'https://www.googleapis.com/youtube/v3';
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3';

/** A message that is safe to show the user and to store. */
export class YouTubeError extends Error {
  constructor(message: string, public revoked = false) {
    super(message);
  }
}

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope: string;
  id_token?: string;
}

export interface ChannelInfo {
  id: string;
  title: string;
  thumbnail: string | null;
  subscriberCount: number | null;
  branding: Record<string, unknown>;
  bannerUrl: string | null;
}

async function googleError(res: Response, what: string): Promise<YouTubeError> {
  const body = (await res.json().catch(() => null)) as any;
  const reason: string = body?.error?.errors?.[0]?.reason ?? (typeof body?.error === 'string' ? body.error : '');
  if (reason === 'invalid_grant') return new YouTubeError('Google access was revoked or expired. Reconnect your channel.', true);
  if (reason === 'quotaExceeded' || reason === 'rateLimitExceeded') return new YouTubeError('The YouTube API quota is used up for today. Try again tomorrow.');
  if (reason === 'accessNotConfigured') return new YouTubeError('The YouTube Data API v3 is not turned on for your Google project. Turn it on, wait a few minutes, then try again.');
  // Reason codes are short identifiers; never echo response bodies.
  return new YouTubeError(`${what} failed (HTTP ${res.status}${/^[A-Za-z_]{1,60}$/.test(reason) ? `, ${reason}` : ''}).`);
}

export async function requestToken(clientId: string, clientSecret: string, params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }),
  });
  if (!res.ok) throw await googleError(res, 'Google sign-in');
  return (await res.json()) as TokenResponse;
}

export async function readChannel(token: string): Promise<ChannelInfo> {
  const res = await fetch(`${API}/channels?part=snippet,statistics,brandingSettings&mine=true`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw await googleError(res, 'Reading your channel');
  const item = ((await res.json()) as any).items?.[0];
  if (!item) throw new YouTubeError('That Google account has no YouTube channel.');
  return {
    id: item.id,
    title: item.snippet?.title ?? 'YouTube channel',
    thumbnail: item.snippet?.thumbnails?.default?.url ?? null,
    subscriberCount: item.statistics?.subscriberCount != null ? Number(item.statistics.subscriberCount) : null,
    branding: item.brandingSettings?.channel ?? {},
    bannerUrl: item.brandingSettings?.image?.bannerExternalUrl ?? null,
  };
}

/**
 * channelBanners.insert followed by channels.update. channels.update overwrites every
 * writable brandingSettings.channel field, so the current ones are sent back unchanged.
 * Resolves only once the API has confirmed both calls.
 */
export async function replaceBanner(token: string, channel: ChannelInfo, image: Uint8Array<ArrayBuffer>, contentType: string) {
  const auth = { Authorization: `Bearer ${token}` };
  const upload = await fetch(`${UPLOAD}/channelBanners/insert?uploadType=media`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': contentType },
    body: image,
  });
  if (!upload.ok) throw await googleError(upload, 'Uploading the banner');
  const { url } = (await upload.json()) as { url?: string };
  if (!url) throw new YouTubeError('YouTube did not return a banner address.');

  const update = await fetch(`${API}/channels?part=brandingSettings`, {
    method: 'PUT',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: channel.id, brandingSettings: { channel: channel.branding, image: { bannerExternalUrl: url } } }),
  });
  if (!update.ok) throw await googleError(update, 'Applying the banner');
  if (((await update.json()) as { id?: string }).id !== channel.id) throw new YouTubeError('YouTube did not confirm the change.');
}
