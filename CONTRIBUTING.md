# Contributing

```bash
npm ci
npm run db:migrate:local
npm run dev        # http://localhost:5173
npm run check      # typecheck, tests, production build
```

## Layout

| Path | What lives there |
| --- | --- |
| `src/shared/` | Design model, SVG renderer, templates, validation. Used by browser and Worker. |
| `src/client/` | React app: pages and the editor. |
| `src/overlay/` | The tiny OBS browser-source page. |
| `src/worker/` | API routes, OAuth, YouTube calls, scheduled updates. |
| `migrations/` | D1 schema. Add a new numbered file; never edit an applied one. |
| `tests/` | Unit tests and API tests against a local D1. |

## Ground rules

- `renderSvg` is the only renderer. If it looks different in export than on the canvas, fix it there.
- A new element property must be added to `types.ts` **and** `schema.ts`, or saving will drop or reject it.
- Never report a publish as successful unless YouTube confirmed it.
- Never send tokens or secrets to the browser or to logs.
- Anything computed from YouTube API data must respect `YOUTUBE_DERIVED_METRICS_APPROVED`.
- Module-level code runs in the Worker's global scope: no `crypto` random values, timers or I/O there.

## Adding a template

Add an entry to `src/shared/templates.ts`. Keep text and bars inside the safe area (x 507–2053, y 508–932). A test checks this.

## Pull requests

Keep them focused, run `npm run check`, and include a screenshot for visual changes.
