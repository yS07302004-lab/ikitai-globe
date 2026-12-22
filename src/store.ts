import type { Place } from './types';

/** 保存先の窓口。段階5で Firestore 版に差し替えるため、画面側はこの形だけを使う。 */
export interface PlaceStore {
  /** 登録した時点の一覧と、その後の変更を受け取る */
  subscribe(listener: (places: Place[]) => void): void;
  /** photo は、省略で変更なし、null で削除、Blob で差し替え。hasPhoto はここで合わせる */
  save(place: Place, photo?: Blob | null): Promise<void>;
  /** 写真も一緒に消す */
  remove(id: string): Promise<void>;
  /** 写真は必要になったときだけ読む */
  photo(id: string): Promise<Blob | null>;
}

const KEY = 'ikitai-globe/places';

function openPhotos(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const req = indexedDB.open('ikitai-globe', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('photos');
    req.onsuccess = () => done(req.result);
    req.onerror = () => fail(req.error);
  });
}

async function photos<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openPhotos();
  try {
    return await new Promise((done, fail) => {
      const tx = db.transaction('photos', mode);
      const req = run(tx.objectStore('photos'));
      tx.oncomplete = () => done(req.result);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  } finally {
    db.close();
  }
}

/** この端末の中だけに保存する版 */
export class LocalStore implements PlaceStore {
  private places: Place[];
  private listeners: ((places: Place[]) => void)[] = [];

  constructor(samples: Place[]) {
    this.places = samples;
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) this.places = JSON.parse(saved) as Place[];
    } catch {
      // 読めないときは見本だけで始める
    }
  }

  subscribe(listener: (places: Place[]) => void) {
    this.listeners.push(listener);
    listener(this.places);
  }

  async save(place: Place, photo?: Blob | null) {
    // 写真を先に書く。失敗したら場所も保存せず、画面側に知らせる
    if (photo) {
      const bytes = await photo.arrayBuffer();
      await photos('readwrite', (s) => s.put(bytes, place.id));
    }
    const hasPhoto = photo === undefined ? place.hasPhoto : photo !== null;
    this.commit([...this.places.filter((p) => p.id !== place.id), { ...place, hasPhoto }]);
    if (photo === null) await this.dropPhoto(place.id);
  }

  async remove(id: string) {
    const had = this.places.find((p) => p.id === id)?.hasPhoto;
    this.commit(this.places.filter((p) => p.id !== id));
    if (had) await this.dropPhoto(id);
  }

  async photo(id: string) {
    const bytes = await photos<ArrayBuffer | undefined>('readonly', (s) => s.get(id));
    return bytes ? new Blob([bytes], { type: 'image/jpeg' }) : null;
  }

  private async dropPhoto(id: string) {
    // 場所のほうはもう消えているので、ここで失敗しても画面には影響しない
    await photos('readwrite', (s) => s.delete(id)).catch(() => {});
  }

  private commit(next: Place[]) {
    // 書き込めなければ例外になり、画面側が「保存できませんでした」と出す
    localStorage.setItem(KEY, JSON.stringify(next));
    this.places = next;
    for (const l of this.listeners) l(next);
  }
}
