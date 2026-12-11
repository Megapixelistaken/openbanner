import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { REPO_URL } from '../lib/links';

function Article({ title, children }: { title: string; children: React.ReactNode }) {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView());
  }, [hash]);
  return (
    <article className="content prose">
      <h1>{title}</h1>
      {children}
    </article>
  );
}

export const Docs = () => (
  <Article title="Documentation">
    <p><a href="#banners">Banners</a> · <a href="#obs">OBS overlays</a> · <a href="#youtube">YouTube</a> · <a href="#automation">Automatic updates</a> · <a href="#api">API and self-hosting</a></p>
    <h2 id="banners">Make a banner</h2>
    <ol>
      <li>Open the <Link to="/editor/banner">banner studio</Link> and pick a template.</li>
      <li>Under <strong>Subscribers</strong>, enter your current count and goal.</li>
      <li>Move and restyle elements. Keep important content inside the “All devices” guide (1546 × 423).</li>
      <li>Press <strong>Download</strong> for a 2560 × 1440 PNG, then upload it in YouTube Studio under Customization → Profile → Banner image.</li>
    </ol>
    <p>Text can contain <code>{'{current}'}</code>, <code>{'{goal}'}</code>, <code>{'{percent}'}</code>, <code>{'{remaining}'}</code> and <code>{'{title}'}</code>.</p>
    <p>Shortcuts: Ctrl/⌘ Z undo, Ctrl/⌘ Y redo, Ctrl/⌘ D duplicate, Ctrl/⌘ S save, Delete, and arrow keys to nudge (Shift for 10 px). Hold Alt while dragging to turn off snapping.</p>
    <h2 id="obs">Add an overlay to OBS</h2>
    <ol>
      <li>Design it in the <Link to="/editor/overlay">overlay studio</Link> and press <strong>Get OBS URL</strong>.</li>
      <li>In OBS, add a <strong>Browser</strong> source, paste the URL and use the width and height shown.</li>
      <li>Update the numbers from your <Link to="/dashboard">dashboard</Link>. The source refreshes within a minute.</li>
    </ol>
    <p>The address is the only protection, so don’t show it on stream. You can replace or disable it at any time.</p>
    <h2 id="youtube">YouTube connection</h2>
    <p>Publishing uses the official YouTube Data API v3: <code>channelBanners.insert</code> followed by <code>channels.update</code>. The person hosting OpenBanner must create Google OAuth credentials; step-by-step instructions are in the <a href={`${REPO_URL}#google-cloud-and-youtube-setup`}>README</a>. Until their Google app is verified, Google shows a warning and limits who can connect.</p>
    <p>YouTube rounds subscriber counts down to three significant figures. OpenBanner never estimates the hidden digits.</p>
    <h2 id="automation">Automatic updates</h2>
    <p>Follow the <Link to="/setup">setup guide</Link> to run the updater on your own account: GitHub checks every 15 minutes, a Cloudflare Worker every 15 seconds. The rest of this section is about updates run by an OpenBanner server.</p>
    <p>A scheduled task checks your count at the interval you pick and uploads only when the banner would change. It needs server rendering (Cloudflare Browser Run) and <code>APP_URL</code>.</p>
    <p>YouTube’s developer policies restrict figures calculated from API data. Unless this server’s Google project has been approved, automatic updates are refused for designs with a progress bar, <code>{'{percent}'}</code> or <code>{'{remaining}'}</code>. Manual numbers have no such limit.</p>
    <h2 id="api">API and self-hosting</h2>
    <p>The full route list and Cloudflare deployment guide are in the <a href={`${REPO_URL}#readme`}>repository</a>.</p>
  </Article>
);

export const About = () => (
  <Article title="About OpenBanner">
    <p>OpenBanner is a free, open-source alternative to paid dynamic banner services. Design a YouTube banner, put your subscriber goal on it, and carry the same goal into your stream.</p>
    <p>It is a community project, built on Cloudflare Workers and D1, and released under the MIT license. Issues and contributions are welcome on <a href={REPO_URL}>GitHub</a>.</p>
    <p>OpenBanner is not affiliated with or endorsed by YouTube, Google or any paid banner service.</p>
  </Article>
);

export const Privacy = () => (
  <Article title="Privacy policy">
    <p>Last updated 11 December 2026. This describes what the software does. Whoever hosts a copy is responsible for it, and nothing here has been reviewed for legal compliance in any jurisdiction.</p>
    <h2>Without signing in</h2>
    <p>Designs and uploaded images stay in your browser’s storage and are not sent to the server. If you publish an overlay, its design and goal numbers are stored on the server under an anonymous account, identified by a cookie.</p>
    <h2>When you sign in with Google</h2>
    <p>We store your Google account identifier, name and email address, a hashed session token, and the designs, images, goals and overlays you save. No passwords are handled.</p>
    <h2>YouTube data</h2>
    <p>OpenBanner uses YouTube API Services. If you connect a channel we store its ID, title, picture address, rounded subscriber count and OAuth tokens (encrypted). Tokens are never sent to your browser. Counts are deleted after 30 days without a refresh, update history after 30 days, and a revoked connection is removed within 7 days. Disconnecting deletes it immediately and asks Google to revoke access.</p>
    <p>Google’s handling of your data is described in the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>. Revoke access at any time in your <a href="https://myaccount.google.com/permissions">Google account permissions</a>.</p>
    <h2>The self-hosted auto updater</h2>
    <p>It runs in your own GitHub or Cloudflare account and talks to Google directly. Your keys, banner and channel data are never sent to the OpenBanner server. When you connect a channel in the setup guide, the page in your browser reads your key file and talks to Google itself; nothing is saved, and it is forgotten when you close or reload the page.</p>
    <h2>Cookies and logs</h2>
    <p>Only the cookies needed to sign in and stay signed in. No advertising or analytics scripts. The hosting provider, Cloudflare, processes requests and keeps operational logs; your IP address is used for rate limiting. Overlay links are visible to anyone who has them.</p>
    <h2>Sharing</h2>
    <p>Data is not sold or shared, other than what is needed to run the service on Cloudflare and to do what you ask with Google. With server rendering, your design is rendered by Cloudflare’s browser service.</p>
    <h2>Deleting your data</h2>
    <p><Link to="/settings">Settings</Link> deletes your account and everything linked to it. Questions: open an issue on <a href={REPO_URL}>GitHub</a> (don’t include personal information).</p>
  </Article>
);

export const Terms = () => (
  <Article title="Terms of service">
    <p>Last updated 11 December 2026.</p>
    <h2>The service</h2>
    <p>OpenBanner is provided free of charge, as is, without warranty or any promise of availability. It runs on free infrastructure with daily limits. Keep a download of anything you care about.</p>
    <h2>Your content</h2>
    <p>You keep your rights in what you create and upload, and you must have the right to use it. Don’t upload unlawful material, impersonate others, or abuse the service or its API quota.</p>
    <h2>YouTube</h2>
    <p>Using YouTube features means agreeing to the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>. You are responsible for what is published to your channel. Publishing replaces your current banner.</p>
    <h2>Liability and changes</h2>
    <p>To the extent the law allows, the authors and hosts are not liable for lost data or other damage from using the service. Abusive accounts may be removed, and these terms may change.</p>
    <p>The software itself is licensed under the <a href={`${REPO_URL}/blob/main/LICENSE`}>MIT license</a>.</p>
  </Article>
);

export const NotFound = () => (
  <section className="content">
    <h1>Page not found</h1>
    <Link className="btn primary" to="/">Back to the start</Link>
  </section>
);
