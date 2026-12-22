import { isPin, type Pin, type Place, type Spot } from './types';
import type { PlaceStore } from './store';
import type { Globe } from './globe';
import { CREDITS } from './credits';
import { loadCities, searchCities } from './cities';
import { GeocodeError, searchPlaces } from './geocoder';

type Child = Node | string | null | false;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c): c is Node | string => c !== null && c !== false));
  return el;
}

const button = (label: string, className: string, onclick: () => void) =>
  h('button', { type: 'button', className, onclick }, label);

const whereOf = (p: Place) => [p.country, p.city].filter(Boolean).join('・');

export function startUi(root: HTMLElement, globe: Globe, store: PlaceStore) {
  let places: Place[] = [];
  /** 下から出ているシートで開いているピン */
  let openId: string | null = null;

  const undecided = () => places.filter((p) => !isPin(p)).sort((a, b) => b.createdAt - a.createdAt);

  const sheet = h('section', { className: 'sheet', hidden: true });
  const boxButton = button('', 'pill', () => openBox());
  const addButton = button('＋', 'add', () => openForm(null));
  addButton.ariaLabel = '場所を追加';
  const gear = button('', 'gear', () => openSettings());
  gear.ariaLabel = '設定';
  gear.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';
  root.append(gear, h('nav', { className: 'bar' }, boxButton, addButton), sheet);

  store.subscribe((next) => {
    places = next;
    globe.setPins(places.filter(isPin));
    boxButton.textContent = `場所未定（${undecided().length}）`;
  });

  globe.onTap = (pins) => {
    if (pins.length === 0) closeSheet();
    else if (pins.length === 1) openDetail(pins[0]);
    else openChoices(pins);
  };

  function showSheet(...children: Child[]) {
    const close = button('×', 'close', closeSheet);
    close.ariaLabel = '閉じる';
    sheet.replaceChildren(close, ...children.filter((c): c is Node | string => !!c));
    sheet.scrollTop = 0;
    sheet.hidden = false;
  }

  function closeSheet() {
    openId = null;
    sheet.hidden = true;
    globe.select(null);
  }

  function openDetail(pin: Pin) {
    openId = pin.id;
    globe.select(pin.id);
    showSheet(
      h('h2', {}, pin.name),
      whereOf(pin) !== '' && h('p', { className: 'where' }, whereOf(pin)),
      pin.note !== '' && h('p', { className: 'note' }, pin.note),
      h('div', { className: 'actions' },
        button('編集', 'plain', () => openForm(pin)),
        button('削除', 'plain danger', () => confirmDelete(pin))),
    );
  }

  /** 押した範囲に複数のピンがあるとき */
  function openChoices(pins: Pin[]) {
    openId = null;
    globe.select(null);
    showSheet(
      h('h2', {}, 'どの場所を開きますか'),
      h('ul', { className: 'list' }, ...pins.map((p) => h('li', {}, row(p, () => openDetail(p))))),
    );
  }

  function row(p: Place, onclick: () => void) {
    const sub = isPin(p) ? whereOf(p) : p.name ? p.note : '';
    const b = button('', 'row', onclick);
    b.append(h('span', { className: 'row-name' }, p.name || p.note), sub ? h('span', { className: 'row-sub' }, sub) : '');
    return b;
  }

  /** 画面全体に重ねるダイアログ。閉じたら片付ける */
  function openDialog(className: string, title: string, ...children: Child[]) {
    const dialog = h('dialog', { className });
    const close = button('×', 'close', () => dialog.close());
    close.ariaLabel = '閉じる';
    dialog.append(close, h('h2', {}, title), ...children.filter((c): c is Node | string => !!c));
    dialog.addEventListener('close', () => dialog.remove());
    root.append(dialog);
    dialog.showModal();
    return dialog;
  }

  function openBox() {
    closeSheet();
    const items = undecided();
    const dialog = openDialog('page', '場所未定',
      items.length
        ? h('ul', { className: 'list' }, ...items.map((p) => h('li', {}, row(p, () => { dialog.close(); openForm(p); }))))
        : h('p', { className: 'empty' }, 'まだ何もありません。場所がわからないものは、追加画面の「場所未定に入れる」でここに入ります。'));
  }

  function openSettings() {
    openDialog('page', '設定',
      h('h3', {}, '出典'),
      h('ul', { className: 'credits' }, ...CREDITS.map((c) => h('li', {},
        `${c.use}：`, h('a', { href: c.url, target: '_blank', rel: 'noopener' }, c.name)))),
      h('p', { className: 'hint' }, '「検索」を押すと、入力した場所の名前が OpenStreetMap の検索サービスに送られます。'));
  }

  function confirmDelete(place: Place) {
    const error = h('p', { className: 'error', role: 'alert' });
    const dialog = openDialog('confirm', '削除しますか',
      h('p', { className: 'where' }, `「${place.name || place.note}」を削除します。元には戻せません。`),
      error,
      h('div', { className: 'actions' },
        button('やめる', 'plain', () => dialog.close()),
        button('削除する', 'plain danger', async () => {
          try {
            await store.remove(place.id);
          } catch {
            error.textContent = '削除できませんでした。もう一度押してください。';
            return;
          }
          for (const d of root.querySelectorAll('dialog')) d.close();
          closeSheet();
        })));
  }

  /** 追加と編集。place が null なら追加 */
  function openForm(place: Place | null) {
    /** 決まった場所。編集のときは今の場所から始まる */
    let spot: Spot | null = place && isPin(place)
      ? { lat: place.lat, lng: place.lng, city: place.city, country: place.country, precision: place.precision }
      : null;

    const name = h('input', { id: 'name', type: 'text', autocomplete: 'off', enterKeyHint: 'search', value: place?.name ?? '' });
    const search = button('検索', 'plain', () => void runSearch());
    const suggestions = h('div', { className: 'found' });
    const note = h('textarea', { id: 'note', rows: 2, value: place?.note ?? '' });
    const cityInput = h('input', { id: 'city', type: 'text', autocomplete: 'off', placeholder: '例：京都、Paris', enterKeyHint: 'done' });
    const cityList = h('div', { className: 'found' });
    const cityArea = h('div', { hidden: true }, h('label', { htmlFor: 'city' }, 'どの街に置きますか'), cityInput, cityList);
    const cityButton = button('この街に置く', 'plain wide', () => {
      cityArea.hidden = !cityArea.hidden;
      if (!cityArea.hidden) cityInput.focus();
    });
    const chosen = h('p', { className: 'chosen', role: 'status' });
    const error = h('p', { className: 'error', role: 'alert' });

    function choose(next: Spot) {
      spot = next;
      suggestions.replaceChildren();
      cityList.replaceChildren();
      cityInput.value = '';
      cityArea.hidden = true;
      error.textContent = '';
      showChosen();
    }

    function showChosen() {
      const where = spot && [spot.country, spot.city].filter(Boolean).join('・');
      chosen.textContent = !spot ? '' : `場所：${where || '地図上の地点'}${spot.precision === 'city' ? '（街の位置）' : ''}`;
    }

    function resultRow(title: string, sub: string, pick: () => void) {
      const b = button('', 'row', pick);
      b.append(h('span', { className: 'row-name' }, title), h('span', { className: 'row-sub' }, sub));
      return h('li', {}, b);
    }

    /** 同梱の都市データから候補を出す（通信しない） */
    async function suggest(input: HTMLInputElement, list: HTMLElement, limit: number, pick: (cityName: string) => void) {
      const query = input.value;
      const cities = await loadCities().catch(() => null);
      if (input.value !== query) return;
      if (!cities) {
        list.replaceChildren(h('p', { className: 'hint' }, '街の一覧を読み込めませんでした。'));
        return;
      }
      const hits = searchCities(cities, query, limit);
      list.replaceChildren(...(hits.length
        ? [h('ul', { className: 'list' }, ...hits.map((c) => resultRow(c.name, [c.country, c.region].filter(Boolean).join('・'), () => {
          choose({ lat: c.lat, lng: c.lng, city: c.name, country: c.country, precision: 'city' });
          pick(c.name);
        })))]
        : list === cityList && query.trim() ? [h('p', { className: 'hint' }, '見つかりません。近くの大きな街の名前を試してください。')] : []));
    }

    let searching = false;
    async function runSearch() {
      const query = name.value.trim();
      if (searching) return;
      if (!query) {
        error.textContent = '場所の名前を入れてください。';
        name.focus();
        return;
      }
      searching = true;
      search.disabled = true;
      error.textContent = '';
      suggestions.replaceChildren(h('p', { className: 'hint' }, '検索しています…'));
      const fallback = '下の「この街に置く」か「場所未定に入れる」で保存できます。';
      try {
        const hits = await searchPlaces(query);
        if (name.value.trim() !== query) return;
        suggestions.replaceChildren(
          hits.length
            ? h('ul', { className: 'list' }, ...hits.map((r) => resultRow(r.title, r.detail, () => choose(r.spot))))
            : h('p', { className: 'hint' }, `見つかりませんでした。${fallback}`),
          h('p', { className: 'credit' }, h('a', {
            href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener',
          }, '© OpenStreetMap contributors')));
      } catch (e) {
        if (name.value.trim() !== query) return;
        const reason = e instanceof GeocodeError ? e.message : '検索できませんでした。';
        suggestions.replaceChildren(h('p', { className: 'hint' }, `${reason}${fallback}`));
      } finally {
        searching = false;
        search.disabled = false;
      }
    }

    name.addEventListener('input', () => void suggest(name, suggestions, 4, (cityName) => { name.value = cityName; }));
    // 変換を確定する Enter では検索しない
    name.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (!e.isComposing && e.keyCode !== 229) void runSearch();
    });
    cityInput.addEventListener('input', () => void suggest(cityInput, cityList, 6, () => {}));
    cityInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });

    async function submit(asUndecided: boolean) {
      const text = { name: name.value.trim(), note: note.value.trim() };
      if (asUndecided ? !text.name && !text.note : !text.name) {
        error.textContent = asUndecided ? '名前かひとことを入れてください。' : '場所の名前を入れてください。';
        name.focus();
        return;
      }
      if (!asUndecided && !spot) {
        error.textContent = '場所を決めてください。候補か検索結果から選ぶか、「この街に置く」を押してください。';
        return;
      }
      const now = Date.now();
      const base: Place = place ?? {
        id: crypto.randomUUID(), name: '', url: null, note: '', lat: null, lng: null, city: null, country: null,
        precision: 'none', hasPhoto: false, createdAt: now, updatedAt: now,
      };
      const nowhere = { lat: null, lng: null, city: null, country: null, precision: 'none' as const };
      const next: Place = { ...base, ...text, ...(asUndecided || !spot ? nowhere : spot), updatedAt: now };
      try {
        await store.save(next);
      } catch {
        error.textContent = '保存できませんでした。もう一度押してください。';
        return;
      }
      dialog.close();
      if (isPin(next)) {
        openDetail(next);
        globe.flyTo(next.lng, next.lat);
      } else closeSheet();
    }

    const form = h('form', { noValidate: true, onsubmit: (e) => { e.preventDefault(); void submit(false); } },
      h('label', { htmlFor: 'name' }, '場所の名前'),
      h('div', { className: 'with-button' }, name, search),
      suggestions,
      h('label', { htmlFor: 'note' }, 'ひとこと'), note,
      chosen, error,
      h('button', { type: 'submit', className: 'primary' }, '保存する'),
      cityButton, cityArea,
      button('場所未定に入れる', 'plain wide', () => void submit(true)),
      // ピンの削除は詳細から。箱の中のものは詳細がないので、ここに置く
      place !== null && !isPin(place) && button('削除', 'plain wide danger', () => confirmDelete(place)));
    const dialog = openDialog('page', place ? '編集' : '行きたい場所を追加', form);
    showChosen();
    void loadCities().catch(() => {});
    if (!place) name.focus();
  }

  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openId && !root.querySelector('dialog')) closeSheet();
  });
}
