/**
 * Google sign-in with the creator's own OAuth client, done entirely in their browser.
 * Nothing here is sent to the OpenBanner server or written to storage.
 */
import { BASE } from './base';
import { readChannel, requestToken } from '../../shared/youtube-api';

export const CHANNEL = 'openbanner-connect';
export const redirectUri = () => `${location.origin}${BASE}/connect`;

export interface Client {
  clientId: string;
  clientSecret: string;
  /** False when the key file does not list this site as a redirect address. */
  listsRedirect: boolean;
}

export interface Connection {
  refreshToken: string;
  channelTitle: string;
  bannerUrl: string | null;
  subscribers: number | null;
}

export function parseKeyFile(text: string): Client {
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('That is not a JSON file. Choose the file downloaded from Google, named client_secret_….json.');
  }
  if (json?.installed) throw new Error('That key is for a desktop app. Create a new client of type “Web application” and download its file.');
  const web = json?.web;
  if (typeof web?.client_id !== 'string' || typeof web?.client_secret !== 'string') {
    throw new Error('That file has no Client ID and secret. Choose the file downloaded from Google, named client_secret_….json.');
  }
  const uris: unknown = web.redirect_uris;
  return { clientId: web.client_id, clientSecret: web.client_secret, listsRedirect: Array.isArray(uris) && uris.includes(redirectUri()) };
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/**
 * Opens Google in a separate window and resolves once the channel is connected.
 * Must be called straight from a click, or the window is blocked.
 */
export function connect(client: Client, signal: AbortSignal): Promise<Connection> {
  const popup = window.open('', 'openbanner-google', 'width=520,height=700');
  if (!popup) return Promise.reject(new Error('Your browser blocked the Google window. Allow pop-ups for this site and try again.'));

  const state = random();
  const verifier = random();
  // Google's pages cut the link to the window that opened them, so the answer comes back on a channel.
  const channel = new BroadcastChannel(CHANNEL);
  const answer = new Promise<string>((resolve, reject) => {
    channel.onmessage = ({ data }) => {
      if (data?.state !== state) return;
      if (data.code) resolve(data.code);
      else reject(new Error(data.error === 'access_denied' ? 'You did not allow access, so nothing was connected.' : 'Google did not complete the sign-in.'));
    };
    signal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')));
  });

  const run = async () => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const query = new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: redirectUri(),
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/youtube',
      access_type: 'offline',
      prompt: 'consent',
      state,
      code_challenge: base64url(new Uint8Array(digest)),
      code_challenge_method: 'S256',
    });
    popup.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${query}`;
    const code = await answer;
    const token = await requestToken(client.clientId, client.clientSecret, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri(),
      code_verifier: verifier,
    });
    if (!token.refresh_token) throw new Error('Google did not return a lasting key. Try again.');
    const info = await readChannel(token.access_token);
    return { refreshToken: token.refresh_token, channelTitle: info.title, bannerUrl: info.bannerUrl, subscribers: info.subscriberCount };
  };
  return run().finally(() => channel.close());
}
