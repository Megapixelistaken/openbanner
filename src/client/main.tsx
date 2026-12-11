import { BASE } from './lib/base';
import { CelebrateProvider } from './components/Celebrate';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { Section, SiteLayout } from './components/Layout';
import { ToastProvider } from './components/ui';
import { SessionProvider } from './lib/session';
import { Dashboard } from './pages/Dashboard';
import { Designs } from './pages/Designs';
import { About, Docs, NotFound, Privacy, Terms } from './pages/Info';
import { Landing } from './pages/Landing';
import { Account, Channels, Integrations, Updates } from './pages/Settings';
import { Connect } from './pages/Connect';
import { Setup } from './pages/Setup';
import { Templates } from './pages/Templates';
import './fonts.css';
import './styles.css';

const Editor = lazy(() => import('./editor/Editor').then((m) => ({ default: m.Editor })));
const studio = (kind: 'banner' | 'overlay') => (
  <Suspense fallback={<div className="editor-loading" aria-busy="true"><div className="skeleton" /></div>}>
    <Editor kind={kind} />
  </Suspense>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionProvider>
      <ToastProvider>
        <CelebrateProvider>
        <BrowserRouter basename={BASE || '/'}>
          <Routes>
            <Route element={<SiteLayout />}>
              <Route index element={<Landing />} />
              <Route path="setup" element={<Setup />} />
              <Route path="connect" element={<Connect />} />
              <Route path="templates" element={<Templates />} />
              <Route path="docs" element={<Docs />} />
              <Route path="about" element={<About />} />
              <Route path="privacy" element={<Privacy />} />
              <Route path="terms" element={<Terms />} />
              <Route element={<Section name="/dashboard" />}>
                <Route path="dashboard" element={<Dashboard />} />
                <Route path="dashboard/designs" element={<Designs />} />
              </Route>
              <Route element={<Section name="/settings" />}>
                <Route path="settings" element={<Account />} />
                <Route path="settings/channels" element={<Channels />} />
                <Route path="settings/integrations" element={<Integrations />} />
                <Route path="settings/updates" element={<Updates />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Route>
            <Route path="editor/banner" element={studio('banner')} />
            <Route path="editor/overlay" element={studio('overlay')} />
          </Routes>
        </BrowserRouter>
        </CelebrateProvider>
      </ToastProvider>
    </SessionProvider>
  </StrictMode>,
);
