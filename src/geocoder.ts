import type { Spot } from './types';

// Nominatim の利用規約：https://operations.osmfoundation.org/policies/nominatim/
// - 利用者が「検索」を押したときだけ呼ぶ（入力中の自動検索は禁止）
// - 1秒に1回まで。同じ検索は保存した結果を使う
// - 接続先は、アプリを更新せずに切り替え・停止できるようにする

export interface GeocoderConfig { enabled: boolean; endpoint: string }

/** 段階5で Firestore の config/geocoder から読むまでの仮の設定 */
let config: GeocoderConfig = { enabled: true, endpoint: 'https://nominatim.openstreetmap.org/search' };
export const setGeocoderConfig = (next: GeocoderConfig) => { config = next; };

export interface PlaceHit { title: string; detail: string; spot: Spot }

/** message はそのまま画面に出す */
export class GeocodeError extends Error {}

interface NominatimResult {
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  address?: Record<string, string | undefined>;
}

const CACHE_KEY = 'ikitai-globe/search';
const CACHE_LIMIT = 100;
const INTERVAL = 1100;
let last = 0;

type Cache = [query: string, hits: PlaceHit[]][];

function readCache(): Cache {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]') as Cache;
  } catch {
    return [];
  }
}

function toHit(r: NominatimResult): PlaceHit {
  const a = r.address ?? {};
  const city = a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? a.state ?? null;
  const country = a.country ?? null;
  const where = [country, city].filter(Boolean).join('・');
  return {
    title: r.name || r.display_name.split(',')[0],
    // 住所は長いと末尾の国名が切れるので、国と街を先に出す
    detail: where ? `${where}（${r.display_name}）` : r.display_name,
    spot: {
      lat: Number(r.lat), lng: Number(r.lon), precision: 'exact', city, country,
    },
  };
}

export async function searchPlaces(input: string): Promise<PlaceHit[]> {
  const query = input.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (!config.enabled) throw new GeocodeError('検索はいま停止しています。');
  const cache = readCache();
  const saved = cache.find(([q]) => q === query);
  if (saved) return saved[1];

  const wait = last + INTERVAL - Date.now();
  if (wait > 0) await new Promise((done) => setTimeout(done, wait));
  last = Date.now();

  const url = new URL(config.endpoint);
  url.search = new URLSearchParams({
    q: query, format: 'jsonv2', addressdetails: '1', limit: '5', 'accept-language': 'ja',
  }).toString();
  let hits: PlaceHit[];
  try {
    // アプリの識別は、ブラウザが付ける Referer（公開先のURL）で行う
    const res = await fetch(url, { signal: AbortSignal.timeout(10000), referrerPolicy: 'strict-origin-when-cross-origin' });
    if (!res.ok) throw new Error(String(res.status));
    hits = ((await res.json()) as NominatimResult[]).map(toHit)
      .filter((h) => Number.isFinite(h.spot.lat) && Number.isFinite(h.spot.lng));
  } catch {
    throw new GeocodeError(navigator.onLine ? '検索サービスにつながりませんでした。' : '圏外のため検索できません。');
  }
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify([[query, hits], ...cache].slice(0, CACHE_LIMIT)));
  } catch {
    // 保存できなくても、検索結果は使える
  }
  return hits;
}
