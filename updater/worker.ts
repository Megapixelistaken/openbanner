/**
 * Cloudflare mode: a Durable Object alarm checks your channel every 15 seconds.
 * Cron only runs once a minute, so it is just the watchdog that (re)starts the alarm.
 */
import { DurableObject } from 'cloudflare:workers';
import { bannerHtml, fontCss, imagesUsed } from '../src/shared/render';
import type { Design } from '../src/shared/types';
import { checkAndPublish, DAILY_BUDGET, loadDesign, type Rendered, type UpdaterState } from '../src/shared/updater';
import banner from './banner.json';
import { fontDataUrl } from './fonts';

interface Env {
  UPDATER: DurableObjectNamespace<Updater>;
  BROWSER: BrowserRun;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REFRESH_TOKEN?: string;
  INTERVAL_SECONDS?: string;
  YOUTUBE_DERIVED_METRICS_APPROVED?: string;
}

interface Status {
  lastCheck?: string;
  result?: string;
  lastPublished?: string;
  error?: string;
  failures: number;
}

export class Updater extends DurableObject<Env> {
  async ensure() {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now());
  }

  async status(): Promise<Status> {
    return (await this.ctx.storage.get<Status>('status')) ?? { failures: 0 };
  }

  async alarm() {
    const interval = Math.max(15, Number(this.env.INTERVAL_SECONDS) || 15);
    // Book the next check first, so nothing below can stop the loop.
    await this.ctx.storage.setAlarm(Date.now() + interval * 1000);

    const state = (await this.ctx.storage.get<UpdaterState>('state')) ?? {};
    const status = await this.status();
    status.lastCheck = new Date().toISOString();
    try {
      const allowProgress = this.env.YOUTUBE_DERIVED_METRICS_APPROVED !== 'false';
      const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, GOOGLE_REFRESH_TOKEN: refreshToken } = this.env;
      if (!clientId || !clientSecret || !refreshToken) throw new Error('Set the three GOOGLE_ secrets with `wrangler secret put`.');
      const { outcome } = await checkAndPublish(
        loadDesign(banner, allowProgress),
        { clientId, clientSecret, refreshToken, allowProgress },
        state,
        (design) => this.render(design),
      );
      Object.assign(status, { result: outcome, error: undefined, failures: 0 });
      if (outcome === 'published') status.lastPublished = status.lastCheck;
      // Close to the daily quota, check less often instead of stopping.
      if ((state.units ?? 0) > DAILY_BUDGET - 2000) await this.ctx.storage.setAlarm(Date.now() + 60_000);
    } catch (error) {
      status.failures += 1;
      status.result = 'failed';
      status.error = error instanceof Error ? error.message.slice(0, 300) : 'Update failed.';
      console.error(status.error);
      const wait = Math.min(900, interval * 2 ** Math.min(status.failures, 6));
      await this.ctx.storage.setAlarm(Date.now() + wait * 1000);
    }
    await this.ctx.storage.put({ state, status });
  }

  private async render(design: Design): Promise<Rendered> {
    const jpeg = imagesUsed(design).length > 0;
    const res = await this.env.BROWSER.quickAction('screenshot', {
      html: bannerHtml(design, fontCss(design, fontDataUrl)),
      viewport: { width: design.width, height: design.height },
      gotoOptions: { waitUntil: 'networkidle0' },
      screenshotOptions: jpeg ? { type: 'jpeg', quality: 92 } : { type: 'png' },
    });
    if (!res.ok) throw new Error(res.status === 429 ? "Browser Run is busy or out of today's free minutes." : 'Browser Run could not render the banner.');
    return { bytes: new Uint8Array(await res.arrayBuffer()), type: jpeg ? 'image/jpeg' : 'image/png' };
  }
}

const updater = (env: Env) => env.UPDATER.get(env.UPDATER.idFromName('main'));

export default {
  /** A health page. It never includes tokens or counts. */
  async fetch(_request: Request, env: Env): Promise<Response> {
    // Starts the loop on the first visit instead of waiting for the first cron run.
    await updater(env).ensure();
    return Response.json(await updater(env).status(), { headers: { 'Cache-Control': 'no-store' } });
  },
  async scheduled(_controller: ScheduledController, env: Env) {
    await updater(env).ensure();
  },
} satisfies ExportedHandler<Env>;
