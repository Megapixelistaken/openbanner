import { BASE } from '../lib/base';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { OVERLAY_PRESETS, TEMPLATES } from '../../shared/templates';
import type { Design } from '../../shared/types';
import { Plates } from '../components/Plates';
import { DesignPreview } from '../components/ui';
import { REPO_URL } from '../lib/links';

const withGoal = (design: Design, current: number, target: number, title: string): Design => ({ ...design, goal: { title, current, target } });
const template = (id: string) => TEMPLATES.find((t) => t.id === id)!.design;

/** Shows only the strip phones and laptops see, so the examples read at small sizes. */
function SafeCrop({ design, label }: { design: Design; label: string }) {
  return (
    <figure className="safe-crop">
      <div><DesignPreview design={design} label={label} /></div>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

const FAQ = [
  ['Is it really free?', 'Yes. There are no plans, paid templates or export limits. The code is MIT licensed, so you can also host your own copy.'],
  ['Do I need to connect YouTube?', 'Only for automatic updates. Without it, type your count and goal, download the PNG and upload it in YouTube Studio.'],
  ['Is the subscriber count exact?', 'YouTube’s API rounds public counts down to three significant figures, so 12,345 arrives as 12,300. Manual mode shows whatever you type.'],
  ['Will my banner update itself?', 'Yes, with the auto updater. It runs on your own GitHub (every 15 minutes) or Cloudflare (every 15 seconds) account and uploads when the number changes. A progress bar or percentage from YouTube’s numbers also needs YouTube’s approval.'],
  ['Does OpenBanner get my Google keys?', 'No. The setup guide reads your key file inside your browser to connect your channel with Google. Nothing is sent to our server or saved, and you paste the keys into your own GitHub or Cloudflare account.'],
  ['What size is the export?', '2560 × 1440 PNG, with a size check against YouTube’s 6 MB limit.'],
];

export function Landing() {
  // The example count climbs, to show the one thing the updater does.
  const [current, setCurrent] = useState(748);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setCurrent((n) => (n >= 763 ? 748 : n + 3)), 2600);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="landing">
      <section className="hero">
        <h1><span>Your channel.</span> <span>Your goals.</span> <span>Your banner.</span></h1>
        <div className="hero-board">
          <div>
            <Plates value={current} className="hero-count" />
            <p>Subscribers, as an example</p>
          </div>
          <div className="hero-copy">
            <p>A YouTube banner with your subscriber goal that updates itself, plus the studio to design it. Completely free.</p>
            <Link className="btn primary lg" to="/editor/banner">Make a banner</Link>
            <div className="hero-links">
              <Link to="/templates">Templates</Link>
              <Link to="/editor/banner?own">Already have a banner? Add a counter</Link>
            </div>
          </div>
        </div>
        <figure className="hero-art">
          <DesignPreview design={withGoal(template('purple-gradient'), current, 1000, 'Road to 1,000 subscribers')} label="Example banner showing the same subscriber count" />
          <figcaption>An example banner. When the number changes, the updater uploads a new one.</figcaption>
        </figure>
      </section>

      <section className="lineup">
        <h2>It updates itself, two ways</h2>
        <p>A step-by-step guide takes you through every click. It runs on your own free accounts.</p>
        <table className="speeds">
          <thead>
            <tr><th>Runs on</th><th>Checks every</th><th>What it takes</th></tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">GitHub</th>
              <td className="interval">15 minutes</td>
              <td>The easier one. Done entirely in your web browser, with nothing to install.</td>
            </tr>
            <tr>
              <th scope="row">Cloudflare Workers</th>
              <td className="interval">15 seconds</td>
              <td>A few more steps and some terminal commands, for near-live updates.</td>
            </tr>
          </tbody>
        </table>
        <p className="hint">The banner is replaced only when the number changes. YouTube rounds counts to three figures and may take a few minutes to show a new banner.</p>
        <Link className="btn primary lg" to="/setup">Choose one and start</Link>
      </section>

      <section>
        <h2>How it works</h2>
        <ol className="innings">
          <li><Plates value="1" /><h3>Design</h3><p>Start from a template or a blank canvas. Move, resize and restyle anything.</p></li>
          <li><Plates value="2" /><h3>Set a goal</h3><p>Enter your count and target. Bars, percentages and “only 250 to go” stay in step.</p></li>
          <li><Plates value="3" /><h3>Let it run</h3><p>The auto updater keeps the banner current. Or download the PNG yourself, and add the matching overlay to OBS.</p></li>
        </ol>
      </section>

      <section className="split deep">
        <div>
          <h2>A real editor, not a form</h2>
          <p>Layers, safe-area guides, gradients, shadows, nine typefaces, undo and redo. What you see on the canvas is exactly what gets exported.</p>
          <Link className="btn" to="/editor/banner">Open the banner studio</Link>
        </div>
        <img src={`${BASE}/editor-preview.webp`} alt="The OpenBanner banner studio with a template open" width={1600} height={1000} loading="lazy" />
      </section>

      <section>
        <h2>Goals that fit your channel</h2>
        <div className="grid two">
          <SafeCrop design={withGoal(template('minimal-dark'), 87, 100, 'First 100 subscribers')} label="The first hundred" />
          <SafeCrop design={withGoal(template('blue-neon'), 8400, 10000, 'Road to 10K')} label="Chasing 10K" />
          <SafeCrop design={withGoal(template('gaming'), 42300, 50000, 'Level up')} label="Level up at 50K" />
          <SafeCrop design={withGoal(template('minimal-progress'), 610000, 1000000, 'Road to a million')} label="The long road" />
        </div>
      </section>

      <section className="deep">
        <h2>Overlays for your stream</h2>
        <p>A transparent browser source with its own private address. Update the count here and OBS follows.</p>
        <div className="overlay-examples">
          {OVERLAY_PRESETS.map((p) => <DesignPreview key={p.id} design={p.design} animate label={p.name} />)}
        </div>
        <Link className="btn" to="/editor/overlay">Open the overlay studio</Link>
      </section>

      <section>
        <h2>Eight templates to start from</h2>
        <div className="grid four">
          {TEMPLATES.map((t) => (
            <Link key={t.id} to={`/editor/banner?template=${t.id}`} className="thumb">
              <DesignPreview design={t.design} label={t.name} />
              <span>{t.name}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="faq lineup">
        <h2>Questions</h2>
        {FAQ.map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>

      <section className="close deep">
        <h2>Hang up your number</h2>
        <p>
          OpenBanner is free and the <a href={REPO_URL}>source is public</a>, so anyone can run their own. Free tiers have daily limits;
          when one is reached, automatic updates pause while the editor and downloads keep working.
        </p>
        <Link className="btn primary lg" to="/editor/banner">Make a banner</Link>
      </section>
    </div>
  );
}
