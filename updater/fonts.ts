/** Fonts bundled into the Cloudflare updater, which has no web server of its own. */
import b400 from '../public/fonts/bebas-neue-400.woff2';
import i400 from '../public/fonts/inter-400.woff2';
import i700 from '../public/fonts/inter-700.woff2';
import j400 from '../public/fonts/jetbrains-mono-400.woff2';
import j700 from '../public/fonts/jetbrains-mono-700.woff2';
import m400 from '../public/fonts/montserrat-400.woff2';
import m700 from '../public/fonts/montserrat-700.woff2';
import m800 from '../public/fonts/montserrat-800.woff2';
import o400 from '../public/fonts/oswald-400.woff2';
import o700 from '../public/fonts/oswald-700.woff2';
import f400 from '../public/fonts/playfair-display-400.woff2';
import f700 from '../public/fonts/playfair-display-700.woff2';
import p400 from '../public/fonts/poppins-400.woff2';
import p700 from '../public/fonts/poppins-700.woff2';
import r400 from '../public/fonts/press-start-2p-400.woff2';
import s400 from '../public/fonts/space-grotesk-400.woff2';
import s700 from '../public/fonts/space-grotesk-700.woff2';

const FILES: Record<string, ArrayBuffer> = {
  'bebas-neue-400': b400,
  'inter-400': i400,
  'inter-700': i700,
  'jetbrains-mono-400': j400,
  'jetbrains-mono-700': j700,
  'montserrat-400': m400,
  'montserrat-700': m700,
  'montserrat-800': m800,
  'oswald-400': o400,
  'oswald-700': o700,
  'playfair-display-400': f400,
  'playfair-display-700': f700,
  'poppins-400': p400,
  'poppins-700': p700,
  'press-start-2p-400': r400,
  'space-grotesk-400': s400,
  'space-grotesk-700': s700,
};

export function fontDataUrl(slug: string, weight: number): string {
  const bytes = new Uint8Array(FILES[`${slug}-${weight}`]!);
  let binary = '';
  for (let at = 0; at < bytes.length; at += 8192) binary += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return `data:font/woff2;base64,${btoa(binary)}`;
}
