/** Where Google sends the sign-in window back. It hands the answer to the setup guide and closes. */
import { BASE } from '../lib/base';
import { useEffect, useState } from 'react';
import { CHANNEL } from '../lib/google-connect';

export function Connect() {
  // Read once, before the address is cleared.
  const [query] = useState(() => new URLSearchParams(location.search));
  const ok = query.has('code');

  useEffect(() => {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage({ state: query.get('state'), code: query.get('code'), error: query.get('error') });
    channel.close();
    history.replaceState(null, '', `${BASE}/connect`);
    window.close();
  }, []);

  return (
    <section className="content">
      <h1>{ok ? 'Done with Google' : 'Nothing was connected'}</h1>
      <p>Close this window and go back to the setup guide.</p>
    </section>
  );
}
