/** Designs live in IndexedDB for guests and in D1 once you are signed in. */
import type { Design } from '../../shared/types';
import { api } from './api';

export interface SavedDesign {
  id: string;
  name: string;
  design: Design;
  updatedAt: number;
}

export interface DesignStore {
  kind: 'local' | 'cloud';
  list(): Promise<SavedDesign[]>;
  get(id: string): Promise<SavedDesign | null>;
  /** Pass no id to create. Returns the stored record. */
  save(input: { id?: string; name: string; design: Design }): Promise<SavedDesign>;
  remove(id: string): Promise<void>;
}

function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('openbanner', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('designs', { keyPath: 'id' });
    open.onerror = () => reject(new Error('This browser is blocking local storage, so designs cannot be saved here.'));
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('designs', mode);
      const request = run(tx.objectStore('designs'));
      tx.oncomplete = () => {
        db.close();
        resolve(request.result as T);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(new Error('Could not write to browser storage. It may be full.'));
      };
    };
  });
}

export const localStore: DesignStore = {
  kind: 'local',
  list: async () => (await idb<SavedDesign[]>('readonly', (s) => s.getAll())).sort((a, b) => b.updatedAt - a.updatedAt),
  get: async (id) => (await idb<SavedDesign | undefined>('readonly', (s) => s.get(id))) ?? null,
  async save({ id, name, design }) {
    const record = { id: id ?? `local-${crypto.randomUUID()}`, name, design, updatedAt: Date.now() };
    await idb('readwrite', (s) => s.put(record));
    return record;
  },
  remove: async (id) => void (await idb('readwrite', (s) => s.delete(id))),
};

/** Moves inline images to server storage so design rows stay small. */
async function uploadImages(design: Design): Promise<Design> {
  const done = new Map<string, string>();
  const upload = async (src: string) => {
    if (!src.startsWith('data:')) return src;
    let url = done.get(src);
    if (!url) {
      const blob = await (await fetch(src)).blob();
      url = (await api<{ url: string }>('/api/assets', { method: 'POST', raw: blob })).url;
      done.set(src, url);
    }
    return url;
  };
  const elements = [];
  for (const el of design.elements) elements.push(el.type === 'image' ? { ...el, src: await upload(el.src) } : el);
  const image = design.background.image ? await upload(design.background.image) : undefined;
  return { ...design, elements, background: { ...design.background, image } };
}

export const cloudStore: DesignStore = {
  kind: 'cloud',
  list: async () => (await api<{ designs: SavedDesign[] }>('/api/designs')).designs,
  get: async (id) => {
    try {
      return await api<SavedDesign>(`/api/designs/${encodeURIComponent(id)}`);
    } catch (e) {
      if ((e as { status?: number }).status === 404) return null;
      throw e;
    }
  },
  async save({ id, name, design }) {
    const body = { name, design: await uploadImages(design) };
    const cloudId = id && !id.startsWith('local-') ? id : undefined;
    return cloudId
      ? api<SavedDesign>(`/api/designs/${encodeURIComponent(cloudId)}`, { method: 'PUT', body })
      : api<SavedDesign>('/api/designs', { method: 'POST', body });
  },
  remove: async (id) => void (await api(`/api/designs/${encodeURIComponent(id)}`, { method: 'DELETE' })),
};

/** Ids say where a design lives, so a bookmarked local design still opens after sign-in. */
export const storeFor = (id: string | undefined, signedIn: boolean): DesignStore =>
  id?.startsWith('local-') || !signedIn ? localStore : cloudStore;
