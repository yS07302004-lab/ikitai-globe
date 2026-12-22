/** 名前, 別名（|区切り）, 国の番号, 都道府県・州, 経度, 緯度 */
type Row = [string, string, number, string, number, number];

export interface CityHit { name: string; country: string; region: string; lng: number; lat: number }
interface Entry extends CityHit { keys: string[] }

/** 表記の揺れをならす：全角半角、大文字小文字、アクセント、カタカナとひらがな、中黒や空白 */
export function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase()
    .replace(/ヴァ/g, 'バ').replace(/ヴィ/g, 'ビ').replace(/ヴェ/g, 'ベ').replace(/ヴォ/g, 'ボ').replace(/ヴ/g, 'ブ')
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .replace(/[\s・･\-.,'’]/g, '');
}

let loading: Promise<Entry[]> | null = null;

/** 最初に使うときだけ読み込む */
export function loadCities(): Promise<Entry[]> {
  loading ??= import('./data/cities.json').then(({ default: data }) =>
    (data.rows as Row[]).map(([name, alts, country, region, lng, lat]) => ({
      name, country: data.countries[country], region, lng, lat,
      keys: [name, ...alts.split('|')].filter(Boolean).map(normalize),
    })));
  loading.catch(() => { loading = null; });
  return loading;
}

/** 完全一致、前方一致の順。同じ順位では人口の多い街が先（データがその順に並んでいる） */
export function searchCities(cities: Entry[], query: string, limit: number): CityHit[] {
  const q = normalize(query);
  if (!q) return [];
  const exact: Entry[] = [];
  const prefix: Entry[] = [];
  for (const c of cities) {
    if (c.keys.includes(q)) exact.push(c);
    else if (prefix.length < limit && c.keys.some((k) => k.startsWith(q))) prefix.push(c);
  }
  return [...exact, ...prefix].slice(0, limit);
}
