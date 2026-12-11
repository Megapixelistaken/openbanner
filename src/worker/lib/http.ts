import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ZodType } from 'zod';
import type { AppEnv, UserRow } from '../env';

export const fail = (status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 501 | 502 | 503, message: string): never => {
  throw new HTTPException(status, { message });
};

export async function readJson<T>(c: Context<AppEnv>, schema: ZodType<T>): Promise<T> {
  const text = new TextDecoder().decode(await readBytes(c, 4 * 1024 * 1024));
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail(400, 'Expected a JSON body.');
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    return fail(400, `Invalid input at "${issue.path.join('.') || 'body'}": ${issue.message}`);
  }
  return result.data;
}

/** Reads a request body without ever buffering more than `limit` bytes. */
export async function readBytes(c: Context<AppEnv>, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const tooBig = () => fail(413, `Upload exceeds ${Math.round(limit / 1048576)} MB.`);
  if (Number(c.req.header('content-length') ?? 0) > limit) tooBig();
  const reader = c.req.raw.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      tooBig();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

export function requireUser(c: Context<AppEnv>): UserRow {
  return c.get('user') ?? fail(401, 'Sign in to continue.');
}

/** An account with an identity, not an anonymous overlay-hosting one. */
export function requireIdentity(c: Context<AppEnv>): UserRow {
  const user = requireUser(c);
  return user.google_sub ? user : fail(401, 'Sign in with Google to continue.');
}

export const appUrl = (c: Context<AppEnv>) => (c.env.APP_URL || new URL(c.req.url).origin).replace(/\/$/, '');
