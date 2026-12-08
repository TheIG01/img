// Выбор карточек, массовые действия, удаление с отменой, фильтр, горячие клавиши.
import * as DB from '../db.js';
import {cards, items, sel, st, thumbs} from './state.js';
import {stats, view} from './status.js';
import {$, toast} from './util.js';
import {paint} from './cards.js';
import {pump, save} from './queue.js';
import {sigOf} from './settings.js';

let anchor = null;

let trash = [];

let trT = 0;

let bT = false;

const visible = id => {
  const c = cards.get(id);
  return !!c && !c.r.hidden;
};

function setSel(id, on) {
  const c = cards.get(id);
  if (!c) return;
  on ? sel.add(id) : sel.delete(id);
  c.q('.pick input').checked = on;
  c.r.classList.toggle('sel', on);
}

export function pickSel(id, on, sh) {
  if (sh && anchor && items.has(anchor) && anchor !== id) {
    const x = st.order.indexOf(anchor),
      y = st.order.indexOf(id);
    for (let i = Math.min(x, y); i <= Math.max(x, y); i++) if (visible(st.order[i])) setSel(st.order[i], on);
  } else setSel(id, on);
  anchor = id;
  stats();
}

function selectAll(on) {
  st.order.forEach(id => {
    if (!on || visible(id)) setSel(id, on);
  });
  stats();
}

$('#selAll').onchange = e => selectAll(e.target.checked);

export function softRemove(ids) {
  ids = ids.filter(i => items.has(i));
  if (!ids.length) return;
  const s = new Set(ids);
  for (const id of ids) {
    const c = cards.get(id);
    trash.push({it: items.get(id), c, u: thumbs.get(id)});
    items.delete(id);
    sel.delete(id);
    if (c) c.r.remove();
    cards.delete(id);
    thumbs.delete(id);
  }
  st.order = st.order.filter(x => !s.has(x));
  anchor = null;
  items.forEach(paint);
  view();
  stats();
  clearTimeout(trT);
  trT = setTimeout(commitTrash, 10000);
  toast('Удалено: ' + ids.length, 'Отменить', undo, 10000);
}

function commitTrash() {
  clearTimeout(trT);
  for (const {it, u} of trash) {
    u && URL.revokeObjectURL(u);
    DB.del('meta', it.id);
    DB.del('blobs', it.id + ':o');
    DB.del('blobs', it.id + ':r');
  }
  trash = [];
}

function undo() {
  if (!trash.length) return;
  clearTimeout(trT);
  const back = trash;
  trash = [];
  for (const {it, c, u} of back) {
    if (it.status === 'busy') {
      it.status = 'queued';
      it.rev = (it.rev || 0) + 1;
    }
    items.set(it.id, it);
    st.order.push(it.id);
    cards.set(it.id, c);
    u && thumbs.set(it.id, u);
  }
  st.order.sort((x, y) => items.get(x).seq - items.get(y).seq);
  back.sort((x, y) => x.it.seq - y.it.seq);
  for (const {it, c} of back) {
    const nx = st.order.slice(st.order.indexOf(it.id) + 1).find(x => cards.get(x).r.isConnected);
    nx ? $('#grid').insertBefore(c.r, cards.get(nx).r) : $('#grid').append(c.r);
  }
  back.forEach(({it}) => {
    save(it);
    paint(it);
  });
  items.forEach(paint);
  view();
  stats();
  pump();
  toast('Восстановлено: ' + back.length);
}

$('#flt').onchange = e => {
  st.filter = e.target.value;
  items.forEach(paint);
  stats();
};

$('#btnRetry').onclick = () => {
  items.forEach(it => {
    if (it.status === 'error') {
      it.status = 'queued';
      it.mem = 1;
      save(it);
      paint(it);
    }
  });
  pump();
};

$('#btnDelErr').onclick = () => softRemove(st.order.filter(i => items.get(i).status === 'error'));

$('#btnClear').onclick = () => softRemove([...st.order]);

$('#bDel').onclick = () => softRemove([...sel]);

$('#bFmt').append(...[...$('#fmt').options].map(o => new Option(o.text, o.value)));

$('#bPct').oninput = e => {
  bT = true;
  $('#bO').textContent = e.target.value >= 100 ? 'Максимум' : '−' + e.target.value + '%';
};

const chg = it => {
  if (it.status === 'done') {
    if (it.doneSig !== sigOf(it)) it.status = 'queued';
  } else if (it.status === 'error') it.status = 'queued';
  save(it);
  paint(it);
};

$('#bApply').onclick = () => {
  const f = $('#bFmt').value;
  if (!bT && !f) return toast('Выберите сжатие или формат');
  sel.forEach(id => {
    const it = items.get(id);
    if (!it) return;
    if (bT) it.customPct = +$('#bPct').value;
    if (f) it.customFmt = f;
    chg(it);
  });
  pump();
  toast('Применено к выбранным: ' + sel.size);
};

$('#bReset').onclick = () => {
  sel.forEach(id => {
    const it = items.get(id);
    if (!it) return;
    it.customPct = null;
    it.customFmt = null;
    chg(it);
  });
  bT = false;
  $('#bFmt').value = '';
  $('#bO').textContent = 'общее';
  pump();
  toast('Возвращены общие настройки');
};

addEventListener('keydown', e => {
  if (
    $('#cmp').open ||
    e.target.closest('input[type=text],input[type=number],input:not([type]),select,textarea')
  )
    return;
  const k = e.key.toLowerCase(),
    mod = e.ctrlKey || e.metaKey;
  if (mod && k === 'a') {
    e.preventDefault();
    selectAll(true);
  } else if (mod && k === 'z' && trash.length) {
    e.preventDefault();
    undo();
  } else if (e.key === 'Delete' && sel.size) {
    e.preventDefault();
    softRemove([...sel]);
  } else if (e.key === 'Escape' && sel.size) selectAll(false);
});
