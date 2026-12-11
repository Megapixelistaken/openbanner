/**
 * GitHub mode: one check per run, from .github/workflows/auto-banner.yml.
 * `DRY_RUN=true` only renders banner.json to updater/preview.png, without touching YouTube.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { MAX_BANNER_BYTES, type Design } from '../src/shared/types';
import { bannerHtml, fontCss, imagesUsed } from '../src/shared/render';
import { checkAndPublish, loadDesign, type Rendered, type UpdaterState } from '../src/shared/updater';

const file = (name: string) => new URL(name, import.meta.url);

async function render(design: Design): Promise<Rendered> {
  const css = fontCss(design, (slug, weight) => `data:font/woff2;base64,${readFileSync(file(`../public/fonts/${slug}-${weight}.woff2`)).toString('base64')}`);
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: design.width, height: design.height } });
    await page.setContent(bannerHtml(design, css), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const png = new Uint8Array(await page.screenshot({ type: 'png' }));
    // Photographs can push a PNG past YouTube's limit.
    if (png.length <= MAX_BANNER_BYTES || !imagesUsed(design).length) return { bytes: png, type: 'image/png' };
    return { bytes: new Uint8Array(await page.screenshot({ type: 'jpeg', quality: 92 })), type: 'image/jpeg' };
  } finally {
    await browser.close();
  }
}

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`The secret ${name} is not set (repository Settings → Secrets and variables → Actions).`);
  return value;
}

async function main() {
  const allowProgress = String(process.env.YOUTUBE_DERIVED_METRICS_APPROVED) !== 'false';
  const json = JSON.parse(readFileSync(file('banner.json'), 'utf8'));

  if (process.env.DRY_RUN === 'true') {
    // Numbers come from the file itself, so nothing here is YouTube data.
    const image = await render(loadDesign(json, true));
    writeFileSync(file('preview.png'), image.bytes);
    console.log(`Dry run: rendered updater/preview.png (${(image.bytes.length / 1048576).toFixed(2)} MB). YouTube was not contacted.`);
    return;
  }

  // A fresh copy has no keys yet; a scheduled run then has nothing to do and is not a failure.
  if (process.env.GITHUB_EVENT_NAME === 'schedule' && !process.env.GOOGLE_REFRESH_TOKEN) {
    console.log('Not set up yet: add your secrets to start updating.');
    return;
  }

  const design = loadDesign(json, allowProgress);
  const settings = {
    clientId: required('GOOGLE_CLIENT_ID'),
    clientSecret: required('GOOGLE_CLIENT_SECRET'),
    refreshToken: required('GOOGLE_REFRESH_TOKEN'),
    allowProgress,
  };
  let state: UpdaterState = {};
  try {
    state = JSON.parse(readFileSync(file('state.json'), 'utf8'));
  } catch {
    // First run.
  }
  try {
    const { outcome } = await checkAndPublish(design, settings, state, render);
    // Run logs can be public, so the count is not printed.
    console.log(
      {
        published: 'YouTube confirmed the new banner.',
        unchanged: 'No change since the last upload.',
        waiting: 'Changed, but a banner was uploaded moments ago. The next run will try again.',
        quota: "Today's YouTube quota budget is used up.",
      }[outcome],
    );
  } finally {
    // The cache can be read by other workflows, so the access token is never saved.
    const { token: _token, tokenExpires: _expires, ...safe } = state;
    writeFileSync(file('state.json'), JSON.stringify(safe));
  }
}

main().catch((error) => {
  console.error(`::error::${error instanceof Error ? error.message : 'Update failed.'}`);
  process.exitCode = 1;
});
