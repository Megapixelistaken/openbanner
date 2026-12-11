import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { TEMPLATES, type Template } from '../../shared/templates';
import { DesignPreview, Modal, useToast } from '../components/ui';
import { errorMessage } from '../lib/api';
import { useSession } from '../lib/session';
import { storeFor } from '../lib/storage';

const CATEGORIES = ['All', ...new Set(TEMPLATES.map((t) => t.category))];

export function Templates() {
  const [category, setCategory] = useState('All');
  const [open, setOpen] = useState<Template | null>(null);
  const { signedIn } = useSession();
  const navigate = useNavigate();
  const toast = useToast();

  async function saveCopy(t: Template) {
    try {
      await storeFor(undefined, signedIn).save({ name: t.name, design: structuredClone(t.design) });
      toast(`“${t.name}” saved to your designs.`);
      navigate('/dashboard/designs');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  return (
    <section className="content">
      <h1>Templates</h1>
      <p className="lead">Every element is editable. Your goal numbers carry across when you switch.</p>
      <div className="chips" role="group" aria-label="Filter by category">
        {CATEGORIES.map((c) => (
          <button key={c} className={c === category ? 'active' : ''} aria-pressed={c === category} onClick={() => setCategory(c)}>{c}</button>
        ))}
      </div>
      <div className="grid">
        {TEMPLATES.filter((t) => category === 'All' || t.category === category).map((t) => (
          <article key={t.id} className="card">
            <button className="card-art" onClick={() => setOpen(t)} aria-label={`Preview ${t.name}`}>
              <DesignPreview design={t.design} label={t.name} />
            </button>
            <h2>{t.name}</h2>
            <p>{t.description}</p>
            <div className="button-row">
              <Link className="btn primary" to={`/editor/banner?template=${t.id}`}>Use template</Link>
              <button className="btn" onClick={() => setOpen(t)}>Preview</button>
            </div>
          </article>
        ))}
      </div>
      {open && (
        <Modal title={open.name} onClose={() => setOpen(null)} wide>
          <DesignPreview design={open.design} animate label={open.name} />
          <div className="button-row">
            <Link className="btn primary" to={`/editor/banner?template=${open.id}`}>Customize</Link>
            <button className="btn" onClick={() => void saveCopy(open)}>Save to my designs</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
