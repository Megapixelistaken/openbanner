# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Small YouTube creators chasing a milestone, such as 1,000 subscribers. Mostly not technical: many have never forked a repository, created a Google Cloud project or opened a terminal. They want their channel banner to show their goal without re-making it by hand.

Secondary uses exist (OBS overlays for streamers, self-hosting by technical creators) but do not lead design decisions.

## Product Purpose

Keep a YouTube banner's subscriber goal current without manual work, and give creators the studio to design that banner. Success: a visitor finishes setup and their banner keeps itself current.

## Positioning

Free and open source, and the auto updater runs on the creator's own GitHub or Cloudflare account with their own Google keys. The setup guide uses those keys inside the creator's browser; the OpenBanner server never receives them.

## Operating Context

- Setup spans several sites: the step-by-step guide at `/setup`, Google Cloud Console, a Google sign-in window, then GitHub or Cloudflare. People leave and come back; the guide remembers their place.
- Two updater modes: GitHub (easier, checks every 15 minutes, done in the browser) and Cloudflare Workers (more steps and terminal commands, checks every 15 seconds).
- Banners are designed at 2560×1440 and seen cropped differently on TV, desktop and phone.
- Overlays are used as an OBS browser source.

## Capabilities and Constraints

- The auto updater is the main feature; the studios, templates and overlays support it.
- Banner studio, templates, PNG export, manual-count overlays and guest use need no account.
- The updater uploads only when the banner would look different.
- YouTube rounds subscriber counts to three significant figures. The check interval is not the speed at which the banner changes.
- Progress bars, percentages and "remaining" text built from YouTube data require YouTube's derived-metrics approval. The self-hosted updater draws them by default (the maintainer's choice, 11 December 2026) and the guide warns the creator; the hosted web app still gates them.
- No claim of a published banner unless YouTube's API confirms it. No scraping or unofficial subscriber APIs.
- No paid tiers or paid mandatory dependencies; runs on free plans, which have limits.
- Stack: React, Vite, Cloudflare Workers, D1; plain CSS.
- Not yet verified against the live YouTube API.

## Brand Commitments

- Name: OpenBanner. This is the only fixed part of the identity; colours, type and layout may be replaced.
- Free, MIT licensed, not affiliated with YouTube or Google.

## Evidence on Hand

- Eight built-in banner templates (`src/shared/templates.ts`).
- Studio screenshots (`docs/banner-studio.webp`, `docs/overlay-studio.webp`, `public/editor-preview.webp`).
- Self-hosted OFL fonts (`public/fonts/`).
- Live site: https://openbanner.ny348575.workers.dev
- Source: https://github.com/Megapixelistaken/openbanner (private as of 11 December 2026).
- No users, testimonials, usage numbers or press. Do not invent any. Demo subscriber numbers must read as examples.

## Product Principles

- Updating itself is the promise; everything else leads toward switching it on.
- A first-timer can finish setup: one action at a time, exact things to click and copy, no unexplained jargon.
- Say what really happens, including limits, delays and approvals.
- The creator's keys stay with the creator.
- Free means free: no locked features or upsells.
