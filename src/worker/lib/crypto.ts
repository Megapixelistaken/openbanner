const enc = new TextEncoder();

export const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
export const base64Url = (bytes: Uint8Array) => base64(bytes).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

/** URL-safe random identifier; 24 bytes = 192 bits. */
export const randomToken = (bytes = 24) => base64Url(crypto.getRandomValues(new Uint8Array(bytes)));

export async function sha256(data: string | Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data);
  return base64Url(new Uint8Array(digest));
}

function keyBytes(secret: string): Uint8Array<ArrayBuffer> {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = fromBase64(secret.trim());
  } catch {
    bytes = new Uint8Array();
  }
  if (bytes.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes, base64 encoded.');
  return bytes;
}

const aesKey = (secret: string) => crypto.subtle.importKey('raw', keyBytes(secret), 'AES-GCM', false, ['encrypt', 'decrypt']);

/** `context` is authenticated, so a ciphertext copied to another row will not decrypt. */
export async function encrypt(secret: string, plaintext: string, context: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(context) }, await aesKey(secret), enc.encode(plaintext));
  return `v1.${base64(iv)}.${base64(new Uint8Array(data))}`;
}

export async function decrypt(secret: string, sealed: string, context: string): Promise<string> {
  const [version, iv, data] = sealed.split('.');
  if (version !== 'v1' || !iv || !data) throw new Error('Unknown token format.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv), additionalData: enc.encode(context) }, await aesKey(secret), fromBase64(data));
  return new TextDecoder().decode(plain);
}

export async function sign(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', keyBytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return base64Url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message))));
}

/** Constant-time comparison for equal-length signatures. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
