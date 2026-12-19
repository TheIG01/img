// Готовые наборы настроек. Имена файлов, ZIP и нумерация не меняются.
import * as DB from '../db.js';
import {$, toast} from './util.js';
import {items, san, st} from './state.js';
import {paint} from './cards.js';
import {requeue, toUI} from './settings.js';

const BASE = {mode: 'visual', pct: 100, fmt: 'auto', meta: false, compat: false, noGps: false, baseline: false, rs: 'side', maxSide: 0, noUp: true, capKb: 0, capTotalMb: 0};

export const BUILTIN = [
  {name: 'Для сайта', note: 'WebP, ширина до 2000 px', set: {fmt: 'webp', rs: 'box', rsW: 2000, rsH: 0}},
  {name: 'Для почты и форм', note: 'JPEG, до 1600 px, до 1 МБ', set: {fmt: 'jpeg', maxSide: 1600, capKb: 1024}},
  {name: 'Для мессенджеров', note: 'JPEG, до 1280 px, до 300 КБ', set: {fmt: 'jpeg', maxSide: 1280, capKb: 300}},
  {name: 'Для печати', note: 'Без потерь, размер и профиль цвета сохранены', set: {mode: 'lossless', meta: true}},
  {
    name: 'Максимум качества',
    note: 'Без потерь, самый маленький формат',
    set: {mode: 'lossless', fmt: 'best', meta: true},
  },
];

const box = $('#quick');

for (const p of BUILTIN) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'qp';
  b.innerHTML = '<b></b><small></small>';
  b.firstChild.textContent = p.name;
  b.lastChild.textContent = p.note;
  b.onclick = () => {
    st.settings = san({...st.settings, ...BASE, ...p.set});
    toUI();
    DB.put('kv', st.settings, 'settings');
    requeue();
    items.forEach(paint);
    toast('Включено: ' + p.name);
  };
  box.append(b);
}
