# OpenBanner

A free, open-source YouTube banner that updates itself with your subscriber goal, plus the studio to design it and matching OBS overlays.

No subscriptions, no paid templates, no export limits. MIT licensed. Not affiliated with YouTube or Google.

![The banner studio](docs/banner-studio.webp)
![The overlay studio](docs/overlay-studio.webp)

**Already have a banner?** In the studio, *Use my own banner* takes an uploaded picture, or the one on your channel, and puts a subscriber counter on it.

## Auto updater

**Automatic setup:** in the guide, paste a GitHub token (classic, `repo` and `workflow`) and press one button. Your browser forks the repository, commits your banner, stores your keys as encrypted Actions secrets, runs a test and switches the updater on. Cloudflare mode also takes an *Edit Cloudflare Workers* API token, and your copy deploys the Worker with `.github/workflows/deploy-updater.yml`. The manual steps below still work. The repository must be public for other people to fork it.

Runs on your own accounts, with your own Google keys and YouTube quota. It replaces your banner only when the picture would change. The step-by-step guide is at [/setup](https://openbanner.ny348575.workers.dev/setup).

| Mode | Checks every | You need |
| --- | --- | --- |
| **GitHub** (easier) | 15 minutes | A fork of this repository, done entirely in the browser |
| **Cloudflare Workers** | 15 seconds | A free Cloudflare account, Node 22+ and a terminal |

In short:

1. Create a Google Cloud project, enable YouTube Data API v3 and **publish** the OAuth app (in "Testing" the connection expires after 7 days).
2. Create a *Web application* OAuth client with redirect URI `https://openbanner.ny348575.workers.dev/connect` (your own site's `/connect` if you host it) and download its JSON file.
3. In the guide, upload that file and press **Sign in with Google**. This happens in your browser: the file and the keys are never sent to the OpenBanner server. The guide then gives you copy buttons for the three values.
4. Save your banner as `updater/banner.json` (the guide produces it).
5. **GitHub:** add secrets `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, enable Actions, then run **Auto banner**.
   **Cloudflare on Windows:** download the ZIP, replace `updater/banner.json`, double-click `deploy-windows.cmd`, then add the three secrets in the Cloudflare dashboard.
   **Cloudflare on Linux or Mac:** `npm ci`, `npm run updater:deploy`, then `npx wrangler secret put <NAME> -c updater/wrangler.jsonc` for each of the three.

Limits: keep your copy public (a fork is), because a private repository would use more than GitHub's 2,000 free Actions minutes a month at this schedule. GitHub often runs schedules late and disables them after 60 days without repository activity. YouTube rounds counts to three significant figures, so a banner changes only when the rounded number does. Close to the daily quota the Cloudflare mode slows to one check a minute. The updater draws progress bars and percentages by default. YouTube's [derived metrics](#derived-metrics) policy requires its approval for those; without it, set `YOUTUBE_DERIVED_METRICS_APPROVED` to `false` (a repository variable on GitHub, or in `updater/wrangler.jsonc`) and remove them from your banner.

## Features

- **Banner studio**: drag, resize, rotate and snap; text, images, shapes, gradients, shadows; layers with lock and hide; undo/redo; safe-area guides; device previews.
- **Subscriber goals**: live `{current}`, `{goal}`, `{percent}`, `{remaining}`, `{title}` tokens and a configurable progress bar.
- **Export**: 2560×1440 PNG rendered in your browser, checked against YouTube's 6 MB limit.
- **Eight templates**, all editable.
- **OBS overlays**: transparent browser source at a random, revocable address; counts update without touching OBS.
- **Guest mode**: everything above works with no account and no Google credentials.
- **With Google configured on the server**: cloud saving, YouTube connection, direct publishing and hosted updates.

## What needs setup or approval

This table is about the hosted web app. The auto updater above needs only your own Google keys.

| Capability | Needs |
| --- | --- |
| Editor, export, templates, overlays | Nothing |
| Sign-in, cloud designs | Google OAuth client |
| Connect YouTube, publish | OAuth client, `TOKEN_ENCRYPTION_KEY`, YouTube Data API enabled |
| Use by people other than your test users | Google OAuth app verification |
| Automatic updates (count and goal text) | The above, Browser Run, `APP_URL` |
| Automatic updates with a **progress bar or percentage** | YouTube's derived-metrics amendment, then `YOUTUBE_DERIVED_METRICS_APPROVED=true` |

The YouTube integration is covered by tests against a mocked API. It has **not** yet been exercised against the live API.

## Stack

TypeScript, React 19, Vite, Hono, Zod, Cloudflare Workers + Static Assets, D1, Cron Triggers, Browser Run, rate limiting bindings. Fonts are self-hosted (OFL).

```
Browser ── React app ── renderSvg() ── PNG download
   │
Worker ── /api/* (Hono) ── D1
   │        └── Google OAuth + YouTube Data API v3
   ├── /overlay/:token ── tiny static page, polls every 60 s
   └── Cron (15 min) ── Browser Run renders the same SVG ── publish
```

Design decisions: templates are code (cacheable, no database reads); uploaded images live in D1 by default so no payment method is needed for R2; banner rendering happens in the browser, and Browser Run is used only for unattended updates because the Workers free plan allows 10 ms of CPU per request.

## Local setup

Requires Node 22+.

```bash
npm ci
npm run db:migrate:local
npm run dev
```

Open http://localhost:5173. For sign-in, copy `.dev.vars.example` to `.dev.vars` and fill it in.

```bash
npm run check   # typecheck, tests, build
```

## Cloudflare setup and deployment

```bash
npx wrangler login
npx wrangler d1 create openbanner
```

Put the printed `database_id` into `wrangler.jsonc`, then:

```bash
npm run db:migrate:remote
```

```bash
npm run deploy
```

Set secrets (each command prompts or reads stdin, so values stay out of your shell history):

```bash
openssl rand -base64 32 | npx wrangler secret put TOKEN_ENCRYPTION_KEY
```

```bash
npx wrangler secret put APP_URL
```

`APP_URL` is the public origin, such as `https://openbanner.<subdomain>.workers.dev`.

### R2 (optional)

To store images in R2 instead of D1, run `npx wrangler r2 bucket create openbanner-uploads` and uncomment `r2_buckets` in `wrangler.jsonc`.

## GitHub setup

`.github/workflows/ci.yml` typechecks, tests and builds every push and pull request. To also deploy `main`, add repository secrets `CLOUDFLARE_API_TOKEN` (permissions: Workers Scripts edit, D1 edit) and `CLOUDFLARE_ACCOUNT_ID`. Without them the deploy job does nothing.

## Google Cloud and YouTube setup

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable **YouTube Data API v3**.
2. Configure the **OAuth consent screen**: app name, support contact, your domain, privacy policy (`/privacy`) and terms (`/terms`). While in testing mode, add yourself as a test user.
3. Create **Credentials → OAuth client ID → Web application** with redirect URIs `http://localhost:5173/api/auth/google/callback` and `<APP_URL>/api/auth/google/callback`.
4. Set the secrets:

```bash
npx wrangler secret put GOOGLE_CLIENT_ID
```

```bash
npx wrangler secret put GOOGLE_CLIENT_SECRET
```

5. Before opening to the public, submit the app for OAuth verification. Review the [YouTube API Services Developer Policies](https://developers.google.com/youtube/terms/developer-policies).

### Scopes requested

| When | Scope |
| --- | --- |
| Sign in | `openid email profile` |
| Connect (read only) | `youtube.readonly` |
| Allow publishing | `youtube` (required by `channels.update`) |

### Derived metrics

YouTube's [derived metrics policy](https://developers.google.com/youtube/terms/derived-metrics-policy) restricts figures calculated from API data, which includes a percentage toward a goal. Until your project has accepted the amendment (and your use qualifies), leave `YOUTUBE_DERIVED_METRICS_APPROVED` as `false`. OpenBanner then refuses to auto-publish designs with progress elements and hides them on overlays fed by the API. Numbers you type yourself are not API data.

### Quota

A publish costs about 101 units (`channelBanners.insert` 50, `channels.update` 50, `channels.list` 1) out of a default 10,000 per day: roughly 99 publishes daily across all users. `YOUTUBE_DAILY_QUOTA` caps spending. Scheduled runs process up to three due jobs every 15 minutes (at most 288 checks a day) and upload only when the banner changes. Browser Run's free plan allows 10 browser-minutes a day.

## Environment variables

| Name | Kind | Purpose |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | secret | OAuth |
| `TOKEN_ENCRYPTION_KEY` | secret | 32 bytes base64; encrypts tokens (AES-GCM) and signs render links |
| `APP_URL` | secret or var | Public origin; required for scheduled updates |
| `YOUTUBE_DERIVED_METRICS_APPROVED` | var | `"true"` only after approval |
| `YOUTUBE_DAILY_QUOTA` | var | Daily unit cap, default 9000 |

## API

Errors are `{ "error": "message" }`. Writes require a same-origin `Origin` header and `X-OpenBanner: 1`. Auth is a `HttpOnly` session cookie.

| Route | Auth | Notes |
| --- | --- | --- |
| `GET /api/config`, `GET /api/me`, `GET /api/usage` | none | Feature flags, current user, limits |
| `GET /api/auth/google`, `GET /api/auth/google/callback` | none | OAuth with state and PKCE |
| `POST /api/auth/logout`, `DELETE /api/account` | session | |
| `GET /api/channels`, `POST /api/channels/connect`, `POST /api/channels/:id/refresh`, `DELETE /api/channels/:id` | Google | |
| `GET/POST /api/designs`, `GET/PUT/DELETE /api/designs/:id` | Google | |
| `POST /api/assets`, `GET /api/assets/:id` | owner | Raw image body, 1 MB |
| `GET /api/templates` | none | Cached |
| `POST /api/banners/render`, `POST /api/banners/download` | Google | `{ design }`; server render |
| `POST /api/banners/publish?channel=ID` | Google | Raw PNG/JPEG body |
| `GET/POST /api/overlays`, `GET/PUT/DELETE /api/overlays/:id`, `POST /api/overlays/:id/regenerate` | session (POST creates a guest one) | |
| `GET /api/public/overlays/:token` | token | ETag; used by `/overlay/:token` |
| `GET/POST /api/goals`, `PUT /api/goals/:id` | session | |
| `GET/PUT /api/automations`, `POST /api/automations/:id/run`, `DELETE /api/automations/:id`, `GET /api/updates` | Google | |

## Free-tier limits

OpenBanner cannot promise unlimited capacity. Workers free: 100,000 requests a day (an open OBS overlay uses about 1,440). D1 free: 5 M rows read, 100 k written a day, 500 MB per database. When a limit is hit, server features return an error while the editor, local saving and downloads keep working. Per account: 100 designs, 20 overlays, 60 images.

## Troubleshooting

- **"Cross-site request refused"**: `APP_URL` or the address you are using differs from the page origin.
- **`redirect_uri_mismatch`**: the redirect URI in Google must match `APP_URL` exactly, including scheme.
- **"Access blocked" from Google**: add the account as a test user, or finish verification.
- **Automatic updates greyed out**: needs `APP_URL`, Google secrets, the `BROWSER` binding and a channel with publishing allowed.
- **`no such table`**: run the D1 migration for that environment.
- **Overlay frozen in a hidden browser tab**: browsers pause animations in background tabs; OBS is unaffected while the source is active.

See [CONTRIBUTING.md](CONTRIBUTING.md) and [PROGRESS.md](PROGRESS.md).
