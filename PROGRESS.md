# Progress

Last updated 11 December 2026.

## Deployment

- **Live:** https://openbanner.ny348575.workers.dev (Worker `openbanner`, D1 `openbanner`, 15-minute cron).
- Secrets set: `TOKEN_ENCRYPTION_KEY`, `APP_URL`.
- Running in **guest mode**: no Google credentials are configured.

## Completed

- Site redesign: the "hand-hung scoreboard" look across every page and both editors (see `DESIGN.md`).
- Auto updater, the main feature: GitHub mode (`.github/workflows/auto-banner.yml`, every 15 minutes) and Cloudflare mode (`updater/`, Durable Object alarm every 15 seconds), with the step-by-step guide at `/setup`.
- Landing, templates, docs, about, privacy, terms, dashboard, designs, channels, settings pages.
- Banner studio with local saving and 2560×1440 PNG export; eight templates.
- Overlay studio, public overlay page, revoke/regenerate, manual count updates.
- D1 schema, Google sign-in with state and PKCE, per-user isolation, CSRF and rate limiting, account deletion.
- YouTube connect, publish and disconnect code; scheduled updates with change detection, backoff and quota cap.
- CI workflow (passing), tests (`npm test`).
- Source: https://github.com/Megapixelistaken/openbanner (private).

## Verified

- Auto updater with Google faked: GitHub dry run renders `banner.json`; Cloudflare mode run locally checked every 15 s, uploaded once and used real Browser Run.
- 36 automated tests (shared logic; API against local D1 with YouTube and the render browser mocked).
- In a browser: drag, resize, rotate, undo, save, reload, image upload, layers, preview, PNG export, template copy, overlay publishing, phone-width layout.
- On the live site: pages and static files, guest overlay create/update/delete, cross-site write refusal.
- One banner rendered through real Cloudflare Browser Run, with correct fonts.

## Not verified

- Either updater against the real YouTube API, a scheduled run on GitHub, a deployed Cloudflare updater, and the Google console steps in the guide as followed by a person.
- Google sign-in and every call to the real YouTube API (needs credentials).
- A scheduled update running end to end in production.
- Automatic deployment from GitHub Actions (the checks pass; the deploy step is skipped without Cloudflare secrets).
- Importing a link into OBS itself (checked in headless Chromium).
- Firefox and Safari.

## Needed from the maintainer

- Make the repository public: while private, nobody else can fork or clone it, so neither updater mode works for them.
1. Google OAuth client ID and secret (see README), then OAuth verification before public use.
2. YouTube derived-metrics approval before progress bars can update automatically.
3. `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets for automatic deploys.

## Known limits

- Banners cannot update themselves with a progress bar or percentage without YouTube approval.
- Text does not wrap automatically; add line breaks.
- Overlays cannot contain images.
- Guest designs live in one browser; clearing site data removes them.
- Anonymous overlay accounts are never expired automatically.
- Uploaded images that no design uses any more still count toward the 60-image limit until the account is deleted.

## Possible next work

- Text wrapping, multi-select, custom font upload.
- Cleanup of unused images and abandoned anonymous accounts.
- Browser end-to-end tests in CI.
