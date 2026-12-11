/** Scheduled banner updates and retention. Runs from the Cron Trigger. */
import { bannerProblem } from '../../shared/image';
import { usesDerivedMetrics } from '../../shared/progress';
import { parseDesign } from '../../shared/schema';
import type { Env } from '../env';
import { flags } from '../env';
import { renderOnServer } from './assets';
import { sha256 } from './crypto';
import { publishBanner, recordUpdate, refreshStats, type ChannelRow, YouTubeError } from './youtube';

const MINUTE = 60_000;
const DAY = 86_400_000;
const MAX_FAILURES = 5;
export const NEEDS_APPROVAL =
  'This design shows progress or a percentage. YouTube treats that as a derived metric, so automatic updates for it stay off until this server’s API project is approved. Remove those elements or update manually.';

export interface JobRow {
  id: string;
  user_id: string;
  channel_id: string;
  design_id: string;
  interval_minutes: number;
  failures: number;
  last_hash: string | null;
}

export async function runJob(env: Env, job: JobRow, origin: string): Promise<'published' | 'unchanged' | 'failed'> {
  const now = Date.now();
  const next = now + job.interval_minutes * MINUTE;
  const channel = await env.DB.prepare('SELECT * FROM channels WHERE id = ? AND user_id = ?').bind(job.channel_id, job.user_id).first<ChannelRow>();
  const row = await env.DB.prepare('SELECT design_json FROM designs WHERE id = ? AND user_id = ?').bind(job.design_id, job.user_id).first<{ design_json: string }>();
  if (!channel || !row) return 'failed';
  try {
    const design = parseDesign(JSON.parse(row.design_json));
    if (usesDerivedMetrics(design.elements) && !flags(env).derivedMetricsApproved) {
      await env.DB.prepare(`UPDATE update_jobs SET enabled = 0, status = 'blocked', error_message = ?, last_attempt = ? WHERE id = ?`)
        .bind(NEEDS_APPROVAL, now, job.id)
        .run();
      return 'failed';
    }
    const info = await refreshStats(env, channel);
    if (info.subscriberCount === null) throw new YouTubeError('YouTube did not return a subscriber count for this channel.');
    const rendered = { ...design, goal: { ...design.goal, current: info.subscriberCount } };

    const hash = await sha256(JSON.stringify(rendered));
    if (hash === job.last_hash) {
      await env.DB.prepare(`UPDATE update_jobs SET status = 'unchanged', last_attempt = ?, next_run_at = ?, failures = 0, error_message = NULL WHERE id = ?`)
        .bind(now, next, job.id)
        .run();
      return 'unchanged';
    }

    const { bytes, type } = await renderOnServer(env, rendered, origin);
    const problem = bannerProblem(bytes);
    if (problem) throw new Error(problem);
    await publishBanner(env, channel, bytes, type);
    await env.DB.prepare(
      `UPDATE update_jobs SET status = 'ok', last_attempt = ?, last_success = ?, next_run_at = ?, failures = 0, error_message = NULL, last_hash = ? WHERE id = ?`,
    )
      .bind(now, Date.now(), next, hash, job.id)
      .run();
    await recordUpdate(env, channel, 'auto', 'success', null);
    return 'published';
  } catch (e) {
    const message = e instanceof Error ? e.message.slice(0, 300) : 'Update failed.';
    const failures = job.failures + 1;
    const backoff = Math.min(DAY, 15 * MINUTE * 2 ** failures);
    await env.DB.prepare(
      `UPDATE update_jobs SET status = 'failed', last_attempt = ?, next_run_at = ?, failures = ?, error_message = ?,
       enabled = CASE WHEN ? >= ${MAX_FAILURES} THEN 0 ELSE enabled END WHERE id = ?`,
    )
      .bind(now, now + backoff, failures, message, failures, job.id)
      .run();
    await recordUpdate(env, channel, 'auto', 'failed', message);
    console.error('update job failed', job.id, message);
    return 'failed';
  }
}

export async function purgeExpired(env: Env, now = Date.now()) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM oauth_states WHERE expires_at < ?').bind(now),
    // YouTube API data is not kept past 30 days, and revoked channels go within 7.
    env.DB.prepare('UPDATE channels SET subscriber_count = NULL, stats_fetched_at = NULL WHERE stats_fetched_at < ?').bind(now - 30 * DAY),
    env.DB.prepare('DELETE FROM channels WHERE revoked_at < ?').bind(now - 6 * DAY),
    env.DB.prepare('DELETE FROM update_history WHERE created_at < ?').bind(now - 30 * DAY),
  ]);
}

export async function runScheduled(env: Env) {
  await purgeExpired(env);
  const ready = flags(env);
  // Cron has no request URL, so the public origin must be configured.
  if (!ready.youtube || !ready.serverRender || !env.APP_URL) return;
  const { results } = await env.DB.prepare('SELECT * FROM update_jobs WHERE enabled = 1 AND next_run_at <= ? ORDER BY next_run_at LIMIT 3')
    .bind(Date.now())
    .all<JobRow>();
  for (const [i, job] of results.entries()) {
    // Free plan allows one render every ten seconds.
    if (i) await new Promise((resolve) => setTimeout(resolve, 11_000));
    await runJob(env, job, env.APP_URL.replace(/\/$/, ''));
  }
}
