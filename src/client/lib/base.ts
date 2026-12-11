/**
 * The app can also be served under a path on another site (megapixel.is-a.dev/openbanner),
 * which forwards to this server. Every root-relative address the browser builds starts here.
 */
export const BASE = /^\/openbanner(?=\/|$)/.test(location.pathname) ? '/openbanner' : '';
