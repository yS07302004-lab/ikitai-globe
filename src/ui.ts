import { isPin, type City, type Pin, type Place } from './types';
import type { PlaceStore } from './store';
import type { Globe } from './globe';
import majorCities from './data/major-cities.json';

// 段階3で都市の候補検索に置き換えるまでの、仮の選択肢
const TRIAL = ['東京', '京都', '札幌', 'パリ', 'ローマ', 'ロンドン', 'ニューヨーク', 'バンコク', 'シドニー'];
const trialCities = TRIAL.map((n) => (majorCities as City[]).find((c) => c.name === n)).filter((c) => c !== undefined);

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
      h('p', { className: 'where' }, '地図・都市データ：Natural Earth（パブリックドメイン）'));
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
    const name = h('input', { id: 'name', type: 'text', autocomplete: 'off', enterKeyHint: 'done', value: place?.name ?? '' });
    const note = h('textarea', { id: 'note', rows: 2, value: place?.note ?? '' });
    const city = h('select', { id: 'city' },
      h('option', { value: '' }, place && isPin(place) ? 'いまの場所のまま' : '街を選ぶ'),
      ...trialCities.map((c, i) => h('option', { value: String(i) }, `${c.name}（${c.country}）`)));
    const error = h('p', { className: 'error', role: 'alert' });

    async function submit(asUndecided: boolean) {
      const picked = city.value === '' ? null : trialCities[Number(city.value)];
      const text = { name: name.value.trim(), note: note.value.trim() };
      const keeps = place !== null && isPin(place);
      if (asUndecided ? !text.name && !text.note : !text.name) {
        error.textContent = asUndecided ? '名前かひとことを入れてください。' : '場所の名前を入れてください。';
        name.focus();
        return;
      }
      if (!asUndecided && !picked && !keeps) {
        error.textContent = '街を選んでください。わからなければ「場所未定に入れる」を押してください。';
        return;
      }
      const now = Date.now();
      const base: Place = place ?? {
        id: crypto.randomUUID(), name: '', url: null, note: '', lat: null, lng: null, city: null, country: null,
        precision: 'none', hasPhoto: false, createdAt: now, updatedAt: now,
      };
      const next: Place = { ...base, ...text, updatedAt: now };
      if (asUndecided) Object.assign(next, { lat: null, lng: null, city: null, country: null, precision: 'none' });
      else if (picked) {
        Object.assign(next, { lat: picked.lat, lng: picked.lng, city: picked.name, country: picked.country, precision: 'city' });
      }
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
      h('label', { htmlFor: 'name' }, '場所の名前'), name,
      h('label', { htmlFor: 'note' }, 'ひとこと'), note,
      h('label', { htmlFor: 'city' }, '街'), city,
      h('p', { className: 'hint' }, '街はまだ見本だけです。次の段階で検索できるようになります。'),
      error,
      h('button', { type: 'submit', className: 'primary' }, place && isPin(place) ? '保存する' : 'この街に置く'),
      button('場所未定に入れる', 'plain wide', () => void submit(true)),
      // ピンの削除は詳細から。箱の中のものは詳細がないので、ここに置く
      place !== null && !isPin(place) && button('削除', 'plain wide danger', () => confirmDelete(place)));
    const dialog = openDialog('page', place ? '編集' : '行きたい場所を追加', form);
    if (!place) name.focus();
  }

  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openId && !root.querySelector('dialog')) closeSheet();
  });
}
