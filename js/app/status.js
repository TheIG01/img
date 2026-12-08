// Статус-строка, сводка, прогресс и защита экрана от засыпания.
import {$, fb, pc, toast} from './util.js';
import {cards, items, sel, st} from './state.js';
import {stemOf} from './names.js';
import {requeue} from './settings.js';
import {resume, stopAll} from './queue.js';

export function view() {
  const has = st.order.length > 0;
  $('#hero').hidden = has;
  $('#work').hidden = !has;
}

export function stats() {
  let n = 0,
    d = 0,
    e = 0,
    o = 0,
    r = 0,
    b = 0;
  let tot = 0;
  items.forEach(it => {
    tot += it.size;
    n++;
    if (it.status === 'done') {
      d++;
      o += it.size;
      r += it.resSize;
    } else if (it.status === 'error') e++;
    else b++;
  });
  const moved = tot !== st.total;
  st.total = tot;
  if (moved && st.settings.capTotalMb > 0 && st.settings.mode !== 'lossless') requeue();
  $('#stat').innerHTML = !n
    ? 'Добавьте фото'
    : b && st.paused
      ? `Остановлено: готово <b>${d}</b> из ${n}`
      : b
      ? `Обработано <b>${d}</b> из ${n}` + (e ? ` · ошибок: ${e}` : '')
      : `<b>${n}</b> фото · ${fb(o)} → <b>${fb(r)}</b> · экономия <b>${pc(o, r) > 0 ? '−' + pc(o, r) + '%' : '0%'}</b>` +
        (e ? ` · ошибок: ${e}` : '');
  $('#pgi').style.transform = `scaleX(${n ? (d + e) / n : 0})`;
  $('#dlAll').disabled = !d || st.zipping;
  $('#btnRetry').hidden = !e;
  $('#btnDelErr').hidden = !e;
  extra(n, d, e, o, r, b);
  $('#btnStop').hidden = !b;
  $('#btnStop').textContent = st.paused ? 'Продолжить' : 'Стоп';
  storage();
  if ($('#srt').value) {
    clearTimeout(srtT);
    srtT = setTimeout(applySort, 250);
  }
  const ss = [...sel].filter(i => items.get(i) && items.get(i).status === 'done').length;
  $('#dlSel').hidden = !sel.size;
  $('#dlSel').textContent = 'Скачать выбранные (' + ss + ')';
  $('#dlSel').disabled = !ss || st.zipping;
  $('#selAll').checked = n > 0 && sel.size === n;
  if (st.needReload && !b && !st.zipping && !$('#cmp').open) location.reload();
}

let prevB = 0;

let busyN = 0;

let wl = null;

let wlP = false;

const T0 = document.title;

const wake = async on => {
  try {
    if (on && !wl && !wlP && navigator.wakeLock) {
      wlP = true;
      try {
        wl = await navigator.wakeLock.request('screen');
        wl.addEventListener('release', () => (wl = null));
      } finally {
        wlP = false;
      }
    } else if (!on && wl) {
      const x = wl;
      wl = null;
      x.release();
    }
  } catch {
    wl = null;
  }
};

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && busyN) wake(true);
});

function extra(n, d, e, o, r, b) {
  $('#sum').innerHTML = n
    ? `<span class="chip ok">Готово: <b>${d}</b></span><span class="chip">В очереди: <b>${b}</b></span><span class="chip${e ? ' er' : ''}">Ошибок: <b>${e}</b></span><span class="chip sv">Сэкономлено: <b>${fb(Math.max(0, o - r))}</b>${o ? ' (−' + Math.max(0, pc(o, r)) + '%)' : ''}</span>`
    : '';
  $('#bulk').hidden = !sel.size;
  $('#bN').textContent = 'Выбрано: ' + sel.size;
  $('#selAll').indeterminate = sel.size > 0 && sel.size < n;
  $('.pg').setAttribute('aria-valuenow', n ? Math.round(((d + e) / n) * 100) : 0);
  $('#dlDir').disabled = $('#shAll').disabled = !d || st.zipping;
  busyN = b;
  wake(b > 0 && !st.paused);
  document.title = b ? `(${d + e}/${n}) IG img` : T0;
  if (prevB > 0 && !b && n && !st.paused)
    toast(
      'Готово: ' + d + ' из ' + n + (o > r ? '. Сэкономлено ' + fb(o - r) + ' (−' + pc(o, r) + '%)' : ''),
      null,
      null,
      5000,
    );
  prevB = b;
}

$('#btnStop').onclick = () => (st.paused ? resume() : stopAll());

// Индикатор хранилища браузера и предупреждение до переполнения.
let stT = 0;

let warned = false;

async function storage() {
  if (!navigator.storage || !navigator.storage.estimate || Date.now() - stT < 4000) return;
  stT = Date.now();
  try {
    const {usage = 0, quota = 0} = await navigator.storage.estimate();
    if (!quota) return;
    const p = usage / quota;
    $('#store').textContent = `Хранилище: занято ${fb(usage)} из ${fb(quota)}`;
    if (p > 0.85 && !warned) {
      warned = true;
      toast('Хранилище почти заполнено. Скачайте готовые фото и нажмите «Очистить всё».', null, null, 7000);
    } else if (p < 0.7) warned = false;
  } catch {}
}
storage();

// Порядок показа карточек (только вид на экране; номера в именах не меняются)
let srtT = 0;

export function applySort() {
  const m = $('#srt').value,
    ids = [...st.order];
  if (m === 'name') ids.sort((a, b) => stemOf(items.get(a)).localeCompare(stemOf(items.get(b)), 'ru', {numeric: true}));
  else if (m === 'size') ids.sort((a, b) => items.get(b).size - items.get(a).size);
  else if (m === 'gain') {
    const g = i => (i.status === 'done' ? i.size - i.resSize : -1);
    ids.sort((a, b) => g(items.get(b)) - g(items.get(a)));
  }
  ids.forEach((id, k) => {
    const c = cards.get(id);
    if (c) c.r.style.order = m ? k + 1 : '';
  });
}

$('#srt').onchange = applySort;
