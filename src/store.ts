import type { Place } from './types';

/** 保存先の窓口。段階5で Firestore 版に差し替えるため、画面側はこの形だけを使う。 */
export interface PlaceStore {
  /** 登録した時点の一覧と、その後の変更を受け取る */
  subscribe(listener: (places: Place[]) => void): void;
  save(place: Place): Promise<void>;
  remove(id: string): Promise<void>;
}

const KEY = 'ikitai-globe/places';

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

  async save(place: Place) {
    this.commit([...this.places.filter((p) => p.id !== place.id), place]);
  }

  async remove(id: string) {
    this.commit(this.places.filter((p) => p.id !== id));
  }

  private commit(next: Place[]) {
    // 書き込めなければ例外になり、画面側が「保存できませんでした」と出す
    localStorage.setItem(KEY, JSON.stringify(next));
    this.places = next;
    for (const l of this.listeners) l(next);
  }
}
