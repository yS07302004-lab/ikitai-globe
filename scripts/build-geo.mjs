// Natural Earth（パブリックドメイン）から、必要な項目だけを取り出して src/data に書き出す。
// 使い方: npm run geo
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { topology } from 'topojson-server';
import { presimplify, quantile, simplify, filter, filterWeight } from 'topojson-simplify';
import { quantize } from 'topojson-client';

const BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson';

async function load(name) {
  await mkdir('.cache', { recursive: true });
  const file = `.cache/${name}.json`;
  if (!existsSync(file)) {
    const res = await fetch(`${BASE}/${name}.geojson`);
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    await writeFile(file, await res.text());
  }
  return JSON.parse(await readFile(file, 'utf8'));
}

// 正式名や長い名前を、ふだん使う呼び名にする
const SHORT = {
  USA: 'アメリカ', CHN: '中国', TWN: '台湾', KOR: '韓国', PRK: '北朝鮮', THA: 'タイ',
  ZAF: '南アフリカ', MNG: 'モンゴル', MLI: 'マリ', KOS: 'コソボ', CYN: '北キプロス',
  ATA: '南極', FSM: 'ミクロネシア', CAF: '中央アフリカ', DOM: 'ドミニカ共和国',
};
const round = (n, d) => Number(n.toFixed(d));

const raw = await load('ne_50m_admin_0_countries');
const countries = {
  type: 'FeatureCollection',
  features: raw.features.map((f) => ({ type: 'Feature', properties: {}, geometry: f.geometry })),
};
const topo = presimplify(topology({ countries }));
const write = async (name, data) => {
  const text = JSON.stringify(data);
  await writeFile(`src/data/${name}.json`, text);
  console.log(name, `${Math.round(text.length / 1024)}KB`);
};
const strip = (t) => ({ type: t.type, transform: t.transform, objects: t.objects, arcs: t.arcs });

await mkdir('src/data', { recursive: true });
await write('countries-fine', strip(quantize(simplify(topo, 0), 1e5)));
// 重要な点から順に約1割だけ残す
const min = quantile(topo, 0.12);
await write('countries-coarse', strip(quantize(filter(simplify(topo, min), filterWeight(topo, min * 4)), 1e4)));

await write('country-labels', raw.features
  .map(({ properties: p }) => ({
    name: SHORT[p.ADM0_A3] ?? p.NAME_JA, lng: round(p.LABEL_X, 2), lat: round(p.LABEL_Y, 2), zoom: p.MIN_LABEL,
  }))
  .sort((a, b) => a.zoom - b.zoom));

const nameOf = Object.fromEntries(raw.features.map(({ properties: p }) => [p.ADM0_A3, SHORT[p.ADM0_A3] ?? p.NAME_JA]));
const places = await load('ne_10m_populated_places');
await write('major-cities', places.features
  .map((f) => f.properties)
  // 日本の街はデータ上の順位が低めなので、1段階広く入れる
  .filter((p) => p.SCALERANK <= (p.ADM0_A3 === 'JPN' ? 4 : 3))
  .sort((a, b) => a.SCALERANK - b.SCALERANK || b.POP_MAX - a.POP_MAX)
  .map((p) => ({
    name: p.NAME_JA.replace(/^東京都$/, '東京').replace(/(?<=..)(特別市|広域市|市)$/, ''),
    country: nameOf[p.ADM0_A3 === 'SSD' ? 'SDS' : p.ADM0_A3] ?? '', lng: round(p.LONGITUDE, 3), lat: round(p.LATITUDE, 3), rank: Math.min(p.SCALERANK, 3),
  })));
