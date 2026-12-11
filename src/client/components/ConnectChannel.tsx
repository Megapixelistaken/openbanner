import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../lib/api';
import { connect, parseKeyFile, redirectUri, type Client, type Connection } from '../lib/google-connect';

export interface Keys {
  client?: Client;
  connection?: Connection;
}

/** A Client ID starts with its project's number, which opens the switch for the right project. */
function apiPage(clientId = '') {
  const project = /^(\d+)-/.exec(clientId)?.[1];
  return `https://console.cloud.google.com/apis/library/youtube.googleapis.com${project ? `?project=${project}` : ''}`;
}

export function ConnectChannel({ keys, onChange, next = 'Press Next.' }: { keys: Keys; onChange: (keys: Keys) => void; next?: string }) {
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(false);
  const abort = useRef<AbortController>(null);
  useEffect(() => () => abort.current?.abort(), []);

  async function read(file: File | undefined) {
    if (!file) return;
    setError('');
    try {
      onChange({ client: parseKeyFile(await file.text()) });
    } catch (e) {
      onChange({});
      setError(errorMessage(e));
    }
  }

  function signIn() {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setError('');
    setWaiting(true);
    connect(keys.client!, controller.signal).then(
      (connection) => {
        setWaiting(false);
        onChange({ ...keys, connection });
      },
      (e) => {
        if (controller.signal.aborted) return;
        setWaiting(false);
        setError(errorMessage(e));
      },
    );
  }

  return (
    <div className="connect">
      <label className="field">
        Your key file (client_secret_….json)
        <input type="file" accept=".json,application/json" onChange={(e) => void read(e.target.files?.[0])} />
      </label>
      {keys.client && !keys.client.listsRedirect && (
        <p className="banner-note">
          This file doesn’t list <code>{redirectUri()}</code>. If Google says <em>redirect_uri_mismatch</em>, add that address to your client and try again.
        </p>
      )}
      {keys.client && (
        <div className="button-row">
          <button className="btn primary lg" onClick={signIn}>
            {keys.connection ? 'Connect a different channel' : waiting ? 'Open the Google window again' : 'Sign in with Google'}
          </button>
          {waiting && (
            <button className="btn" onClick={() => { abort.current?.abort(); setWaiting(false); }}>Cancel</button>
          )}
        </div>
      )}
      <div role="status">
        {waiting && <p className="hint">Waiting for you to finish in the Google window.</p>}
        {!waiting && keys.connection && <p className="ok-text">Connected to <strong>{keys.connection.channelTitle}</strong>. {next}</p>}
        {error && <p className="error-text">{error}</p>}
        {error.includes('YouTube Data API v3') && (
          <p>
            <a href={apiPage(keys.client?.clientId)} target="_blank" rel="noreferrer">Open the YouTube Data API v3 page for this project</a>, press <strong>Enable</strong>, then sign in again.
          </p>
        )}
      </div>
    </div>
  );
}
