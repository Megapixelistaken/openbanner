import { BASE } from '../lib/base';
import { LogIn, LogOut, Menu, X } from 'lucide-react';
import { useEffect, useState, type MouseEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useSearchParams } from 'react-router';
import { api, errorMessage } from '../lib/api';
import { REPO_URL } from '../lib/links';
import { useSession } from '../lib/session';
import { useToast } from './ui';

export const Logo = () => (
  <Link to="/" className="logo">
    <img src={`${BASE}/favicon.svg`} alt="" width={26} height={26} />
    OpenBanner
  </Link>
);

function useScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
}

const AUTH_ERRORS: Record<string, string> = {
  state: 'That sign-in attempt expired. Please try again.',
  denied: 'Google access was not granted.',
  google: 'Google did not complete the request. Please try again.',
  nochannel: 'That Google account has no YouTube channel.',
};

/** The one menu, on every page. The order is the order you use it in: design, then automate. */
const MENU = [
  ['/editor/banner', 'Make a banner'],
  ['/templates', 'Templates'],
  ['/editor/overlay', 'Stream overlay'],
  ['/setup', 'Auto updater'],
  ['/dashboard', 'Dashboard'],
  ['/settings', 'Settings'],
  ['/docs', 'Help'],
] as const;

/** `onLeave` lets the studio cancel a click that would drop unsaved work. */
export function SiteHeader({ onLeave }: { onLeave?: (e: MouseEvent) => void }) {
  const { config, user, signedIn, refresh } = useSession();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const toast = useToast();
  useEffect(() => setOpen(false), [pathname]);
  const logout = () => api('/api/auth/logout', { method: 'POST' }).then(refresh).catch((e) => toast(errorMessage(e), 'error'));

  return (
    <header className="site-header" onClickCapture={(e) => (e.target as Element).closest('a') && onLeave?.(e)}>
      <Logo />
      <button className="icon-btn menu-btn" aria-expanded={open} aria-controls="main-menu" aria-label="Menu" onClick={() => setOpen(!open)}>
        {open ? <X size={22} /> : <Menu size={22} />}
      </button>
      <nav id="main-menu" aria-label="Main" className={open ? 'open' : undefined}>
        {MENU.map(([to, label]) => (
          <NavLink key={to} to={to}>{label}</NavLink>
        ))}
        <span className="account">
          {signedIn ? (
            <>
              <span title={user!.email ?? undefined}>{user!.name}</span>
              <button className="icon-btn" aria-label="Sign out" title="Sign out" onClick={() => void logout()}><LogOut size={16} /></button>
            </>
          ) : config.auth ? (
            <a className="btn" href={`${BASE}/api/auth/google`}><LogIn size={16} /> Sign in</a>
          ) : null}
        </span>
      </nav>
    </header>
  );
}

export function SiteLayout() {
  useScrollTop();
  const { online } = useSession();
  const [params, setParams] = useSearchParams();
  const toast = useToast();

  useEffect(() => {
    const error = params.get('error');
    const connected = params.get('connected');
    if (!error && !connected) return;
    if (error) toast(AUTH_ERRORS[error] ?? 'Something went wrong.', 'error');
    else toast('YouTube channel connected.');
    setParams({}, { replace: true });
  }, [params]);

  return (
    <div className="public">
      <SiteHeader />
      <main>
        {!online && <p className="banner-note error">The server can’t be reached. Designing and downloading still work.</p>}
        <Outlet />
      </main>
      <footer className="site-footer">
        <Logo />
        <nav aria-label="Footer">
          <a href={REPO_URL} rel="noreferrer">GitHub</a>
          <Link to="/about">About</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
        </nav>
        <p>MIT licensed. Not affiliated with or endorsed by YouTube or Google.</p>
      </footer>
    </div>
  );
}

const SECTIONS = {
  '/dashboard': [['/dashboard', 'Overview'], ['/dashboard/designs', 'My designs']],
  '/settings': [['/settings', 'Account'], ['/settings/channels', 'Channels'], ['/settings/integrations', 'YouTube connection'], ['/settings/updates', 'Server updates']],
} as const;

/** Dashboard and Settings pages, each with its own row of tabs under the menu. */
export function Section({ name }: { name: keyof typeof SECTIONS }) {
  return (
    <div className="page">
      <nav className="section-tabs" aria-label={name === '/dashboard' ? 'Dashboard' : 'Settings'}>
        {SECTIONS[name].map(([to, label]) => (
          <NavLink key={to} to={to} end>{label}</NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
