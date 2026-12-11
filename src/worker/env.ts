export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  BROWSER?: BrowserRun;
  UPLOADS?: R2Bucket;
  API_LIMITER?: RateLimit;
  WRITE_LIMITER?: RateLimit;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  TOKEN_ENCRYPTION_KEY?: string;
  APP_URL?: string;
  YOUTUBE_DERIVED_METRICS_APPROVED?: string;
  YOUTUBE_DAILY_QUOTA?: string;
}

export interface UserRow {
  id: string;
  google_sub: string | null;
  email: string | null;
  display_name: string;
}

export type AppEnv = { Bindings: Env; Variables: { user: UserRow | null } };

export const flags = (env: Env) => {
  const auth = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  return {
    auth,
    youtube: auth && !!env.TOKEN_ENCRYPTION_KEY,
    derivedMetricsApproved: env.YOUTUBE_DERIVED_METRICS_APPROVED === 'true',
    serverRender: !!env.BROWSER,
  };
};
