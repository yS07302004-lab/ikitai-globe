// 街の候補データを作る。使い方: npm run cities
// - Natural Earth（パブリックドメイン）
// - GeoNames（CC BY 4.0）: PyPI の geonamescache に入っているものを使う
// - Geolonia 住所データ（CC BY 4.0）: 日本の全市区町村の名前と読み
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';

const VERSION = '3.0.2';
const SHA256 = 'b830e8942f2d58c7e68782dcf4dff2ffe8c4104a35ee881ed1ad4023cefcdba4';
const NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places.geojson';
const GEOLONIA = 'https://raw.githubusercontent.com/geolonia/japanese-addresses/master/data/latest.csv';

await mkdir('.cache', { recursive: true });
async function cached(file, getUrl) {
  if (!existsSync(file)) {
    const res = await fetch(await getUrl());
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
  }
  return readFile(file);
}
const wheel = await cached('.cache/geonamescache.whl', async () =>
  (await (await fetch(`https://pypi.org/pypi/geonamescache/${VERSION}/json`)).json())
    .urls.find((u) => u.packagetype === 'bdist_wheel').url);
if (createHash('sha256').update(wheel).digest('hex') !== SHA256) throw new Error('geonamescache の中身が想定と違います');
const DATA = 'geonamescache/data/cities500.json';
const geonames = Object.values(JSON.parse(strFromU8(unzipSync(wheel, { filter: (f) => f.name === DATA })[DATA])));
const natural = JSON.parse(await cached('.cache/ne_10m_populated_places.json', () => NE)).features.map((f) => f.properties);

const KANA = /[\u3040-\u30ff]/;
const KANJI = /^[\u4e00-\u9fff々ヶケノ\u3040-\u30ff]+$/;
const ASCII = /^[\x20-\x7e]+$/;
const PREFS = '愛知県 秋田県 青森県 千葉県 愛媛県 福井県 福岡県 福島県 岐阜県 群馬県 広島県 北海道 兵庫県 茨城県 石川県 岩手県 香川県 鹿児島県 神奈川県 高知県 熊本県 京都府 三重県 宮城県 宮崎県 長野県 長崎県 奈良県 新潟県 大分県 岡山県 大阪府 佐賀県 埼玉県 滋賀県 島根県 静岡県 栃木県 徳島県 東京都 鳥取県 富山県 和歌山県 山形県 山口県 山梨県 沖縄県'.split(' ');
const COUNTRY = { CN: '中国', HK: '香港', MO: 'マカオ', MM: 'ミャンマー', PS: 'パレスチナ', US: 'アメリカ', KR: '韓国', CD: 'コンゴ民主共和国', CG: 'コンゴ共和国' };
const intl = new Intl.DisplayNames('ja', { type: 'region' });
const countryName = (code) => COUNTRY[code] ?? intl.of(code);

// 日本でふつうに使う漢字（JIS第1水準）。中国語の字体の別名を避けるために使う
const common = new Set();
const sjis = new TextDecoder('shift_jis');
for (let hi = 0x88; hi <= 0x98; hi++) {
  for (let lo = 0x40; lo <= 0xfc; lo++) {
    if (lo === 0x7f || (hi === 0x88 && lo < 0x9f) || (hi === 0x98 && lo > 0x72)) continue;
    common.add(sjis.decode(new Uint8Array([hi, lo])));
  }
}
const japaneseLetters = (s) => [...s].every((c) => common.has(c) || /[々\u3040-\u30ff]/.test(c));

const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const trimCity = (s) => s.replace(/(?<=..)(特別市|広域市|直轄市|市)$/, '').replace(/^東京都$/, '東京');

function japaneseName(c) {
  const alts = c.alternatenames.filter(Boolean);
  if (c.countrycode === 'JP') {
    const kanji = alts.filter((a) => KANJI.test(a) && /[\u4e00-\u9fff]/.test(a));
    const good = kanji.filter(japaneseLetters);
    const pool = good.length ? good : kanji.length ? kanji : alts.filter((a) => /^[\u3040-\u30ff]+$/.test(a));
    // 「箱根」と「箱根町」の両方があれば短いほう
    const base = pool.find((a) => pool.some((b) => b !== a && /^[市町村区]$/.test(b.slice(a.length)) && b.startsWith(a)));
    return trimCity(base ?? pool[0] ?? '');
  }
  const kana = alts.filter((a) => KANA.test(a));
  return trimCity(kana.find((a) => !/[郡区県省州]$/.test(a)) ?? kana[0]?.replace(/(?<=..)[郡区県省州]$/, '') ?? '');
}

const cities = geonames
  .map((c) => ({
    ja: japaneseName(c), en: c.name, alts: c.alternatenames.filter(Boolean), code: c.countrycode,
    region: c.countrycode === 'JP' ? PREFS[Number(c.admin1code) - 1] ?? '' : c.countrycode === 'US' ? c.admin1code : '',
    lng: c.longitude, lat: c.latitude, pop: c.population,
  }))
  .filter((c) => c.ja || c.pop >= 100000);

// 日本の市区町村。政令指定都市の区は市にまとめる
const municipalities = new Map();
const csv = (await cached('.cache/japanese-addresses.csv', () => GEOLONIA)).toString('utf8');
for (const line of csv.split('\n').slice(1)) {
  const f = line.split(',').map((v) => v.replace(/^"|"$/g, ''));
  if (f.length < 14 || !f[12]) continue;
  const ward = /^(.+?市).+区$/.test(f[5]);
  const name = ward ? f[5].match(/^(.+?市).+区$/)[1] : f[5].replace(/^.+?郡(?=.{2,}[町村]$)/, '');
  const key = f[1] + name;
  let m = municipalities.get(key);
  if (!m) {
    const kana = ward ? f[6].replace(/^(.+?シ).+ク$/, '$1') : f[6].replace(/^.+?グン(?=.{2,})/, '');
    const roman = (ward ? f[7].replace(/ SHI .+$/, '') : f[7].replace(/^.+ GUN /, '')).replace(/ (SHI|MACHI|CHO|MURA|SON|KU)$/, '');
    m = { pref: f[1], name, kana, roman: roman[0] + roman.slice(1).toLowerCase(), lats: [], lngs: [] };
    municipalities.set(key, m);
  }
  m.lats.push(Number(f[12]));
  m.lngs.push(Number(f[13]));
}
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const used = new Set();
const official = [...municipalities.values()].map((m) => {
  const short = m.name.replace(/(?<=..)[市町村]$/, '');
  const same = cities.filter((c) => c.code === 'JP' && c.region === m.pref && !used.has(c)
    && [c.ja, ...c.alts].some((a) => a === m.name || a === short)).sort((a, b) => b.pop - a.pop)[0];
  if (same) used.add(same);
  return {
    ja: short, en: m.roman, alts: [m.name, m.kana, ...(same ? [same.en] : [])], code: 'JP', region: m.pref,
    lng: same?.lng ?? median(m.lngs), lat: same?.lat ?? median(m.lats), pop: same?.pop ?? 5000,
  };
});
const names = new Set(official.map((c) => c.region + c.ja));
const rest = cities.filter((c) => c.code !== 'JP' || (!used.has(c) && c.ja && !names.has(c.region + c.ja)));
cities.splice(0, cities.length, ...official, ...rest);

// Natural Earth の日本語名を、近くの同名の街に付ける。なければ街として加える
const grid = new Map();
const cell = (lng, lat) => `${Math.floor(lng)},${Math.floor(lat)}`;
for (const c of cities) {
  const k = cell(c.lng, c.lat);
  grid.set(k, [...(grid.get(k) ?? []), c]);
}
let added = 0;
for (const p of natural) {
  const names = new Set([p.NAMEASCII, p.NAME, p.NAME_EN].filter(Boolean).map(plain));
  const near = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => grid.get(cell(p.LONGITUDE + x, p.LATITUDE + y)) ?? []))
    .filter((c) => Math.hypot(c.lng - p.LONGITUDE, c.lat - p.LATITUDE) < 0.4)
    .filter((c) => [c.en, ...c.alts].some((a) => names.has(plain(a))))
    .sort((a, b) => b.pop - a.pop)[0];
  const ja = trimCity(p.NAME_JA).replace(/(?<=[\u30a0-\u30ff]{2})[郡区県省州]$/, '');
  if (near) {
    if (near.ja) near.alts.push(near.ja);
    near.alts.push(p.NAME_EN);
    near.english = p.NAME_EN;
    if (near.code !== 'JP') near.ja = ja;
  } else {
    const code = /^[A-Z]{2}$/.test(p.ISO_A2) ? p.ISO_A2 : null;
    if (!code || code === 'JP') continue;
    added++;
    cities.push({ ja, en: p.NAME_EN || p.NAME, alts: [], code, region: '', lng: p.LONGITUDE, lat: p.LATITUDE, pop: p.POP_MAX });
  }
}

/** 前方一致で探すので、ほかの名前の先頭と同じものは省く */
function keysOf(c) {
  const all = [...new Set([c.en, ...c.alts].filter((a) => (ASCII.test(a) && /^[A-Z][A-Za-z .-]+$/.test(a)) || KANA.test(a) || (c.code === 'JP' && KANJI.test(a) && japaneseLetters(a))))]
    .filter((a) => a !== c.ja && a.length > 1 && !/^[A-Z]{3}$/.test(a));
  // 英語名は、完全一致で上位に出せるよう必ず残す
  return all.filter((a) => a === c.english || !all.some((b) => b !== a && b.toLowerCase().startsWith(a.toLowerCase())) && !c.ja.startsWith(a));
}

const codes = [...new Set(cities.map((c) => c.code))].sort();
const rows = cities.sort((a, b) => b.pop - a.pop).map((c) => [
  c.ja || c.en, keysOf(c).join('|'), codes.indexOf(c.code), c.region, Number(c.lng.toFixed(4)), Number(c.lat.toFixed(4)),
]);
const text = JSON.stringify({ countries: codes.map(countryName), rows });
await writeFile('src/data/cities.json', text);
console.log(`街 ${rows.length}件（Natural Earth だけにある街 ${added}件）`, `${Math.round(text.length / 1024)}K文字`);
