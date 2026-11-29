import { parseSave, type SaveData } from '../core/save';
import { ALL_SLOTS, saveInfo, type SlotEntry, type SlotId } from '../core/saveSlots';

/** Speicherplätze im Browser: IndexedDB, notfalls localStorage. */
export interface SaveStore {
  list(): Promise<SlotEntry[]>;
  read(slot: SlotId): Promise<SaveData | null>;
  write(slot: SlotId, save: SaveData): Promise<void>;
  remove(slot: SlotId): Promise<void>;
}

interface SlotRecord extends SlotEntry {
  text: string;
}

const DB = 'spanwerk';
const STORE = 'spielstaende';
const PREFIX = 'spanwerk.platz.';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'slot' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Datenbank ist gesperrt.'));
  });
}

class IndexedStore implements SaveStore {
  constructor(private readonly db: IDBDatabase) {}

  private run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  async list(): Promise<SlotEntry[]> {
    const records = await this.run<SlotRecord[]>('readonly', (s) => s.getAll() as IDBRequest<SlotRecord[]>);
    return ALL_SLOTS.flatMap((slot) => records.filter((r) => r.slot === slot).map((r) => ({ slot, info: r.info })));
  }

  async read(slot: SlotId): Promise<SaveData | null> {
    const record = await this.run<SlotRecord | undefined>('readonly', (s) => s.get(slot) as IDBRequest<SlotRecord | undefined>);
    return parseSave(record?.text ?? null);
  }

  async write(slot: SlotId, save: SaveData): Promise<void> {
    const record: SlotRecord = { slot, info: saveInfo(save), text: JSON.stringify(save) };
    await this.run('readwrite', (s) => s.put(record));
  }

  async remove(slot: SlotId): Promise<void> {
    await this.run('readwrite', (s) => s.delete(slot) as IDBRequest<undefined>);
  }
}

/** Ersatz, wenn der Browser keine IndexedDB erlaubt (z. B. privates Fenster) */
class LocalStore implements SaveStore {
  async list(): Promise<SlotEntry[]> {
    const entries: SlotEntry[] = [];
    for (const slot of ALL_SLOTS) {
      const save = await this.read(slot);
      if (save) entries.push({ slot, info: saveInfo(save) });
    }
    return entries;
  }

  async read(slot: SlotId): Promise<SaveData | null> {
    return parseSave(window.localStorage.getItem(PREFIX + slot));
  }

  async write(slot: SlotId, save: SaveData): Promise<void> {
    window.localStorage.setItem(PREFIX + slot, JSON.stringify(save));
  }

  async remove(slot: SlotId): Promise<void> {
    window.localStorage.removeItem(PREFIX + slot);
  }
}

let store: Promise<SaveStore> | null = null;

export function saveStore(): Promise<SaveStore> {
  store ??= (async () => {
    try {
      return new IndexedStore(await open());
    } catch {
      return new LocalStore();
    }
  })();
  return store;
}
