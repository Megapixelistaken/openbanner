import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv, Env } from './env';
import { flags } from './env';
import { runScheduled } from './lib/automation';
import { userFromRequest } from './lib/session';
import { auth } from './routes/auth';
import { designs, LIMITS } from './routes/designs';
import { overlays } from './routes/overlays';
import { youtube } from './routes/youtube';

const api = new Hono<AppEnv>().basePath('/api');

api.use('*', async (c, next) => {
  const ip = c.req.header('cf-connecting-ip') ?? 'local';
  const write = !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method);
  const limiter = write ? c.env.WRITE_LIMITER : c.env.API_LIMITER;
  if (limiter && !(await limiter.limit({ key: ip })).success) {
    return c.json({ error: 'Too many requests. Wait a minute and try again.' }, 429, { 'Retry-After': '60' });
  }
  // CSRF: writes must come from our own pages (same origin plus a non-simple header).
  if (write && (c.req.header('origin') !== new URL(c.req.url).origin || c.req.header('x-openbanner') !== '1')) {
    return c.json({ error: 'Cross-site request refused.' }, 403);
  }
  // Feature flags need no database, so guest mode still loads if D1 is unavailable.
  c.set('user', c.req.path === '/api/config' ? null : await userFromRequest(c));
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
});

api.get('/config', (c) => c.json(flags(c.env)));
api.get('/me', (c) => {
  const user = c.get('user');
  return c.json({ user: user ? { id: user.id, name: user.display_name, email: user.email, guest: !user.google_sub } : null });
});

api.get('/usage', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ usage: null });
  const row = await c.env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM designs WHERE user_id = ?1) AS designs, (SELECT COUNT(*) FROM overlays WHERE user_id = ?1) AS overlays,
            (SELECT COUNT(*) FROM assets WHERE user_id = ?1) AS images`,
  )
    .bind(user.id)
    .first<{ designs: number; overlays: number; images: number }>();
  return c.json({ usage: { ...row, limits: { designs: LIMITS.designs, overlays: 20, images: LIMITS.assets } } });
});

api.route('/', auth);
api.route('/', designs);
api.route('/', overlays);
api.route('/', youtube);

api.all('*', (c) => c.json({ error: 'Not found.' }, 404));

api.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
  console.error('request failed', c.req.method, new URL(c.req.url).pathname, error.message);
  // Most often a free-tier allowance (D1 or Workers) being exhausted.
  return c.json({ error: 'The server could not complete that. Your local editor and downloads still work.' }, 503);
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return api.fetch(request, env, ctx);
    if (url.pathname.startsWith('/overlay/')) {
      // Any token serves the same static shell; the data request decides what is visible.
      const page = await env.ASSETS.fetch(new Request(new URL('/overlay', url), { headers: request.headers }));
      const response = new Response(page.body, page);
      response.headers.set('X-Robots-Tag', 'noindex, nofollow');
      response.headers.set('Referrer-Policy', 'no-referrer');
      return response;
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduled(env));
  },
} satisfies ExportedHandler<Env>;
