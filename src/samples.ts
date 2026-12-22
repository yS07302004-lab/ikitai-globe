import type { Place } from './types';

const sample = (id: string, name: string, city: string, country: string, lat: number, lng: number): Place => ({
  id: `sample-${id}`, name, city, country, lat, lng,
  url: null, note: '見本のピンです', precision: 'exact', hasPhoto: false, createdAt: 0, updatedAt: 0,
});

/** 動作確認用の見本。段階5で外す。 */
export const samples: Place[] = [
  sample('kiyomizu', '清水寺', '京都', '日本', 34.9949, 135.785),
  sample('eiffel', 'エッフェル塔', 'パリ', 'フランス', 48.8584, 2.2945),
  sample('machu', 'マチュピチュ', 'クスコ', 'ペルー', -13.1631, -72.545),
];
