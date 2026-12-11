import { Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { DesignPreview, Empty, Skeletons, useToast } from '../components/ui';
import { errorMessage } from '../lib/api';
import { useSession } from '../lib/session';
import { cloudStore, localStore, type DesignStore, type SavedDesign } from '../lib/storage';
import { useLoad, when } from './data';

export type Listed = SavedDesign & { store: DesignStore };

/** Account designs first, then any still only in this browser. */
export async function listAllDesigns(signedIn: boolean): Promise<Listed[]> {
  const stores = signedIn ? [cloudStore, localStore] : [localStore];
  const lists = await Promise.all(stores.map(async (store) => (await store.list()).map((d) => ({ ...d, store }))));
  return lists.flat();
}

export function DesignCards({ designs, onChange }: { designs: Listed[]; onChange: () => void }) {
  const toast = useToast();
  const { signedIn } = useSession();
  const act = async (task: () => Promise<unknown>, done: string) => {
    try {
      await task();
      toast(done);
      onChange();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  return (
    <div className="grid">
      {designs.map((d) => {
        const to = `/editor/${d.design.kind}?id=${d.id}`;
        return (
          <article key={d.id} className="card">
            <Link className="card-art" to={to} aria-label={`Edit ${d.name}`}><DesignPreview design={d.design} label={d.name} /></Link>
            <h3>{d.name}</h3>
            <p>
              {d.design.kind === 'banner' ? 'Banner' : 'Overlay'} · {when(d.updatedAt)}
              {signedIn && d.store.kind === 'local' && ' · this browser only'}
            </p>
            <div className="button-row">
              <Link className="btn" to={to}><Pencil size={15} /> Edit</Link>
              <button className="icon-btn" aria-label={`Duplicate ${d.name}`} title="Duplicate" onClick={() => void act(() => d.store.save({ name: `${d.name} copy`.slice(0, 80), design: d.design }), 'Duplicated.')}><Copy size={15} /></button>
              <button className="icon-btn danger" aria-label={`Delete ${d.name}`} title="Delete" onClick={() => confirm(`Delete “${d.name}”? This cannot be undone.`) && void act(() => d.store.remove(d.id), 'Deleted.')}><Trash2 size={15} /></button>
              {signedIn && d.store.kind === 'local' && (
                <button className="btn" onClick={() => void act(async () => { await cloudStore.save({ name: d.name, design: d.design }); await localStore.remove(d.id); }, 'Moved to your account.')}>Move to account</button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function Designs() {
  const { signedIn, loading: sessionLoading } = useSession();
  const { data, error, loading, reload } = useLoad(() => listAllDesigns(signedIn), [signedIn]);
  return (
    <>
      <div className="page-head">
        <h1>Saved designs</h1>
        <Link className="btn primary" to="/editor/banner"><Plus size={16} /> New banner</Link>
      </div>
      {error && <p className="banner-note error">{error}</p>}
      {loading || sessionLoading ? (
        <Skeletons />
      ) : data?.length ? (
        <DesignCards designs={data} onChange={reload} />
      ) : (
        <Empty title="No designs yet" action={<Link className="btn primary" to="/editor/banner">Create your first banner</Link>}>
          Create your first banner to get started.
        </Empty>
      )}
    </>
  );
}
