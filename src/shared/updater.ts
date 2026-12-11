/**
 * The self-hosted auto updater: read the subscriber count, and replace the banner only
 * when the picture would change. GitHub Actions and the Cloudflare updater both run this.
 */
import { bannerProblem } from './image';
import { usesDerivedMetrics } from './progress';
import { parseDesign } from './schema';
import type { Design } from './types';
import { readChannel, replaceBanner, requestToken, YouTubeError } from './youtube-api';

export interface UpdaterState {
  /** Fingerprint of the banner YouTube last accepted. */
  hash?: string;
  token?: string;
  tokenExpires?: number;
  /** Pacific-time day the unit count belongs to. */
  day?: string;
  units?: number;
  publishedAt?: number;
}

export interface UpdaterSettings {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  /** Whether progress bars and percentages may be drawn from the API's count. */
  allowProgress: boolean;
}

export interface Rendered {
  bytes: Uint8Array<ArrayBuffer>;
  type: 'image/png' | 'image/jpeg';
}

export type Outcome = 'published' | 'unchanged' | 'waiting' | 'quota';

/** Stay under Google's default 10,000 units a day with a little room to spare. */
export const DAILY_BUDGET = 9800;
const PUBLISH_UNITS = 101;
const MIN_PUBLISH_GAP = 60_000;

export const NEEDS_APPROVAL =
  'This banner has a progress bar, percentage or "remaining" text. YouTube only allows those from API numbers with its approval. Remove them, or remove the YOUTUBE_DERIVED_METRICS_APPROVED=false setting.';

export const pacificDay = (now: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(now);

export function loadDesign(json: unknown, allowProgress: boolean): Design {
  if (!json) throw new Error('No banner yet. Download banner.json from the setup page and put it in the updater folder.');
  const design = parseDesign(json);
  if (design.kind !== 'banner') throw new Error('banner.json must be a banner, not an overlay.');
  if (design.elements.some((el) => el.type === 'image' && el.src.startsWith('/')) || design.background.image?.startsWith('/')) {
    throw new Error('banner.json points at images on a server. Download it again from the setup page, which embeds them.');
  }
  if (!allowProgress && usesDerivedMetrics(design.elements)) throw new Error(NEEDS_APPROVAL);
  return design;
}

async function digest(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * One check. `state` is updated in place, including when this throws, so the caller
 * should persist it either way: spent quota must not be forgotten.
 */
export async function checkAndPublish(
  design: Design,
  settings: UpdaterSettings,
  state: UpdaterState,
  render: (design: Design) => Promise<Rendered>,
  now = Date.now(),
): Promise<{ outcome: Outcome; subscribers: number | null }> {
  const day = pacificDay(now);
  if (state.day !== day) Object.assign(state, { day, units: 0 });
  const spend = (units: number) => {
    if ((state.units ?? 0) + units > DAILY_BUDGET) return false;
    state.units = (state.units ?? 0) + units;
    return true;
  };
  if (!spend(1)) return { outcome: 'quota', subscribers: null };

  if (!state.token || (state.tokenExpires ?? 0) < now + 60_000) {
    const token = await requestToken(settings.clientId, settings.clientSecret, { grant_type: 'refresh_token', refresh_token: settings.refreshToken });
    state.token = token.access_token;
    state.tokenExpires = now + token.expires_in * 1000;
  }

  let channel;
  try {
    channel = await readChannel(state.token);
  } catch (error) {
    // A rejected access token is replaced on the next check.
    state.token = undefined;
    throw error;
  }
  const subscribers = channel.subscriberCount;
  if (subscribers === null) throw new YouTubeError('YouTube did not return a subscriber count for this channel.');

  const current = { ...design, goal: { ...design.goal, current: subscribers } };
  const hash = await digest(JSON.stringify(current));
  if (hash === state.hash) return { outcome: 'unchanged', subscribers };
  if (now - (state.publishedAt ?? 0) < MIN_PUBLISH_GAP) return { outcome: 'waiting', subscribers };
  if ((state.units ?? 0) + PUBLISH_UNITS - 1 > DAILY_BUDGET) return { outcome: 'quota', subscribers };

  const image = await render(current);
  const problem = bannerProblem(image.bytes);
  if (problem) throw new Error(problem);
  spend(PUBLISH_UNITS - 1);
  // Set before uploading so a failing upload is not retried every few seconds.
  state.publishedAt = now;
  await replaceBanner(state.token, channel, image.bytes, image.type);
  state.hash = hash;
  return { outcome: 'published', subscribers };
}
