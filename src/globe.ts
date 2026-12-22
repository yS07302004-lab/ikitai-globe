import { geoCentroid, geoDistance, geoInterpolate, geoOrthographic, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { MultiPolygon, Polygon, Position } from 'geojson';
import type { City, Pin } from './types';
import coarseTopo from './data/countries-coarse.json';
import fineTopo from './data/countries-fine.json';
import countryLabels from './data/country-labels.json';
import majorCities from './data/major-cities.json';

const RAD = Math.PI / 180;
const MIN_ZOOM = 0.8;
const MAX_ZOOM = 60;
/** この距離より動かなければ「押した」とみなす */
const TAP_SLOP = 8;
/** 指で押したとき、この半径に入るピンを拾う */
const HIT_RADIUS = 24;
const FONT = '-apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif';

interface Piece { shape: Polygon; center: [number, number]; radius: number }
interface Point { x: number; y: number }

/** 国を陸のかたまりごとに分け、画面に入らないものを描かずに済むようにする */
function toPieces(topo: unknown): Piece[] {
  const t = topo as Topology<{ countries: GeometryCollection }>;
  return feature(t, t.objects.countries).features.flatMap(({ geometry }) => {
    const g = geometry as Polygon | MultiPolygon | null;
    if (!g) return [];
    const polygons: Position[][][] = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    return polygons.map((coordinates) => {
      const shape: Polygon = { type: 'Polygon', coordinates };
      const center = geoCentroid(shape);
      let radius = 0;
      for (const p of coordinates[0]) radius = Math.max(radius, geoDistance(center, p as [number, number]));
      return { shape, center, radius };
    });
  });
}

function makeGlow(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,150,50,.85)');
  r.addColorStop(0.25, 'rgba(255,130,30,.38)');
  r.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return c;
}

export class Globe {
  /** ピンのある所を押したら該当ピンすべて、何もない所なら空の配列 */
  onTap: (pins: Pin[]) => void = () => {};

  private ctx: CanvasRenderingContext2D;
  private projection = geoOrthographic();
  private coarse = toPieces(coarseTopo);
  private fine = toPieces(fineTopo);
  private glow = makeGlow();
  private pins: Pin[] = [];
  private selected: string | null = null;
  private lng = 138;
  private lat = 28;
  private zoom = 1;
  private width = 0;
  private height = 0;
  private frame = 0;
  private settleTimer = 0;
  private moving = false;
  private flight = 0;
  private pointers = new Map<number, Point>();
  private travelled = 0;
  private multiTouch = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    this.listen();
  }

  setPins(pins: Pin[]) {
    this.pins = pins;
    this.requestDraw();
  }

  select(id: string | null) {
    this.selected = id;
    this.requestDraw();
  }

  /** 指定した場所が正面に来るまで回す */
  flyTo(lng: number, lat: number) {
    cancelAnimationFrame(this.flight);
    const from: [number, number] = [this.lng, this.lat];
    const path = geoInterpolate(from, [lng, lat]);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = still ? 0 : Math.min(900, 300 + geoDistance(from, [lng, lat]) * 300);
    const start = performance.now();
    const step = (now: number) => {
      const t = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      [this.lng, this.lat] = t === 1 ? [lng, lat] : path(1 - (1 - t) ** 3);
      this.moved();
      if (t < 1) this.flight = requestAnimationFrame(step);
    };
    this.flight = requestAnimationFrame(step);
  }

  private get scale() {
    return (Math.min(this.width, this.height) / 2 - 14) * this.zoom;
  }

  private resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // サイズ変更でキャンバスは消えるので、待たずに描き直す
    this.draw();
  }

  private requestDraw() {
    if (!this.frame) this.frame = requestAnimationFrame(() => this.draw());
  }

  /** 動いている間は粗い地図で描き、止まったら細かい地図に替える */
  private moved() {
    this.moving = true;
    clearTimeout(this.settleTimer);
    this.settleTimer = window.setTimeout(() => {
      this.moving = false;
      this.requestDraw();
    }, 140);
    this.requestDraw();
  }

  private aim() {
    this.projection
      .scale(this.scale)
      .translate([this.width / 2, this.height / 2])
      .rotate([-this.lng, -this.lat]);
  }

  /** 画面に見えている範囲の角度（ラジアン） */
  private get viewAngle() {
    const s = Math.hypot(this.width, this.height) / 2 / this.scale;
    return s >= 1 ? Math.PI / 2 : Math.asin(s);
  }

  private draw() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (!this.width || !this.height) return;
    const { ctx, width, height, projection } = this;
    const view = this.viewAngle;
    this.aim();
    projection.clipAngle(Math.min(90, view / RAD + 1));

    ctx.clearRect(0, 0, width, height);
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, this.scale, 0, Math.PI * 2);
    ctx.fillStyle = '#0b111d';
    ctx.fill();

    const here: [number, number] = [this.lng, this.lat];
    const path = geoPath(projection, ctx);
    ctx.beginPath();
    const rough = this.moving && this.zoom < 3;
    projection.precision(rough ? 0 : 0.5);
    for (const piece of rough ? this.coarse : this.fine) {
      // 1pxに満たない島は、動いている間は省く
      if (rough && piece.radius * this.scale < 1) continue;
      if (geoDistance(here, piece.center) < view + piece.radius + 0.02) path(piece.shape);
    }
    ctx.fillStyle = '#252b36';
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = '#444d5d';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(width / 2, height / 2, this.scale, 0, Math.PI * 2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#2a3446';
    ctx.stroke();

    this.drawLabels();
    this.drawPins();
  }

  /** 正面からの角度の余弦。0以下は地球の裏側 */
  private facing(lng: number, lat: number) {
    return Math.sin(lat * RAD) * Math.sin(this.lat * RAD)
      + Math.cos(lat * RAD) * Math.cos(this.lat * RAD) * Math.cos((lng - this.lng) * RAD);
  }

  private onScreen(lng: number, lat: number, margin: number): (Point & { facing: number }) | null {
    const facing = this.facing(lng, lat);
    if (facing <= 0) return null;
    const dx = Math.cos(lat * RAD) * Math.sin((lng - this.lng) * RAD);
    const dy = Math.sin(lat * RAD) * Math.cos(this.lat * RAD)
      - Math.cos(lat * RAD) * Math.sin(this.lat * RAD) * Math.cos((lng - this.lng) * RAD);
    const x = this.width / 2 + dx * this.scale;
    const y = this.height / 2 - dy * this.scale;
    if (x < -margin || y < -margin || x > this.width + margin || y > this.height + margin) return null;
    return { x, y, facing };
  }

  private drawLabels() {
    const { ctx } = this;
    const taken: [number, number, number, number][] = [];
    const place = (text: string, lng: number, lat: number, size: number, color: string, dot: boolean) => {
      const p = this.onScreen(lng, lat, 0);
      if (!p || p.facing < 0.2) return;
      const w = ctx.measureText(text).width;
      const y = dot ? p.y - size * 0.9 : p.y;
      const box: [number, number, number, number] = [p.x - w / 2 - 5, y - size / 2 - 4, p.x + w / 2 + 5, y + size / 2 + 4];
      if (taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return;
      taken.push(box);
      ctx.globalAlpha = Math.min(1, (p.facing - 0.2) * 4);
      ctx.fillStyle = color;
      ctx.fillText(text, p.x, y);
      if (dot) ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
    };
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const level = 1.8 + Math.log2(Math.max(1, this.zoom)) * 1.1;
    ctx.font = `500 11px ${FONT}`;
    for (const c of countryLabels) {
      if (c.zoom <= level) place(c.name, c.lng, c.lat, 11, '#8a94a6', false);
    }
    const rank = this.zoom < 3.5 ? -1 : this.zoom < 6 ? 0 : this.zoom < 9 ? 1 : this.zoom < 14 ? 2 : 3;
    ctx.font = `400 10px ${FONT}`;
    for (const c of majorCities as City[]) {
      if (c.rank > rank) break;
      place(c.name, c.lng, c.lat, 10, '#646e80', true);
    }
    ctx.globalAlpha = 1;
  }

  private drawPins() {
    const { ctx } = this;
    for (const pin of this.pins) {
      const p = this.onScreen(pin.lng, pin.lat, 30);
      if (!p) continue;
      const on = pin.id === this.selected;
      const glow = on ? 30 : 17;
      ctx.drawImage(this.glow, p.x - glow, p.y - glow, glow * 2, glow * 2);
      ctx.beginPath();
      ctx.arc(p.x, p.y, on ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = on ? '#fff0de' : '#ffb068';
      ctx.fill();
    }
  }

  private pinsAt(x: number, y: number): Pin[] {
    return this.pins
      .map((pin) => {
        const p = this.onScreen(pin.lng, pin.lat, 0);
        return { pin, d: p ? Math.hypot(p.x - x, p.y - y) : Infinity };
      })
      .filter((h) => h.d <= HIT_RADIUS)
      .sort((a, b) => a.d - b.d)
      .map((h) => h.pin);
  }

  private pan(dx: number, dy: number) {
    const perPixel = 1 / this.scale / RAD;
    // 極に近いほど同じ横移動でも多く回す（回りすぎない範囲で）
    this.lng -= (dx * perPixel) / Math.max(0.3, Math.cos(this.lat * RAD));
    this.lng = ((this.lng + 540) % 360) - 180;
    this.lat = Math.max(-89, Math.min(89, this.lat + dy * perPixel));
    this.moved();
  }

  /** 指やカーソルの下の場所を保ったまま拡大縮小する */
  private zoomAt(x: number, y: number, factor: number) {
    const before = this.scale;
    this.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom * factor));
    const dx = x - this.width / 2;
    const dy = y - this.height / 2;
    const ratio = this.scale / before;
    if (Math.hypot(dx, dy) < before) this.pan(dx * (1 - ratio), dy * (1 - ratio));
    else this.moved();
  }

  private listen() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      cancelAnimationFrame(this.flight);
      c.setPointerCapture(e.pointerId);
      if (!this.pointers.size) {
        this.travelled = 0;
        this.multiTouch = false;
      }
      this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (this.pointers.size > 1) this.multiTouch = true;
    });
    c.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const next = { x: e.offsetX, y: e.offsetY };
      const others = [...this.pointers].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
      this.pointers.set(e.pointerId, next);
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      this.travelled += Math.hypot(dx, dy);
      if (!others.length) {
        if (this.multiTouch || this.travelled >= TAP_SLOP) this.pan(dx, dy);
      } else if (others.length === 1) {
        const [o] = others;
        this.pan(dx / 2, dy / 2);
        const was = Math.hypot(prev.x - o.x, prev.y - o.y);
        const now = Math.hypot(next.x - o.x, next.y - o.y);
        if (was > 0 && now > 0) this.zoomAt((next.x + o.x) / 2, (next.y + o.y) / 2, now / was);
      }
    });
    const end = (e: PointerEvent) => {
      if (!this.pointers.delete(e.pointerId)) return;
      if (e.type === 'pointerup' && !this.pointers.size && !this.multiTouch && this.travelled < TAP_SLOP) {
        this.onTap(this.pinsAt(e.offsetX, e.offsetY));
      }
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      cancelAnimationFrame(this.flight);
      this.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.002));
    }, { passive: false });
    // Safari がページごと拡大するのを防ぐ
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }
}
