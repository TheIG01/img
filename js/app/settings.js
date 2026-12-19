// Настройки: панель, пресеты, экспорт/импорт, очистка данных.
import * as DB from '../db.js';
import {$, D, ask, clean, dlBlob, toast} from './util.js';
import {items, san, st} from './state.js';
import {paint} from './cards.js';
import {pump, save} from './queue.js';
import {tplExample} from './names.js';

// Потолок размера для фото в байтах (0 — без ограничения). Общий лимит делится по долям исходных размеров
// и округляется вниз ступенями ~10%, чтобы добавление одного фото не пересжимало всю очередь.
const capOf = it => {
  const s = st.settings;
  let c = s.capKb > 0 ? s.capKb * 1024 : 0;
  if (s.capTotalMb > 0 && st.total > 0) {
    const share = (s.capTotalMb * 1048576 * it.size) / st.total,
      step = Math.pow(1.1, Math.floor(Math.log(Math.max(share, 1)) / Math.log(1.1)));
    c = c ? Math.min(c, step) : step;
  }
  return Math.floor(c);
};

// Правило изменения размера для воркера: одно из side / pct / w+h (0 — не менять)
const rsOf = () => {
  const s = st.settings;
  if (s.rs === 'pct') return {pct: s.rsPct};
  if (s.rs === 'box') return {w: s.rsW, h: s.rsH};
  return {side: +s.maxSide || 0};
};

export const eff = it => ({
  mode: st.settings.mode,
  fmt: it.customFmt || st.settings.fmt,
  keep: !!st.settings.meta,
  compat: !!st.settings.compat,
  noGps: !!st.settings.meta && !!st.settings.noGps,
  rs: rsOf(),
  noUp: !!st.settings.noUp,
  baseline: !!st.settings.baseline,
  effort: st.settings.effort,
  strict: st.settings.strict,
  pct: it.customPct ?? st.settings.pct,
  cap: st.settings.mode === 'lossless' ? 0 : capOf(it),
});

export const sigOf = it => {
  const e = eff(it);
  return JSON.stringify([e.mode, e.fmt, e.keep, e.compat, e.noGps, e.rs, e.noUp, e.baseline, e.effort, e.strict, e.mode === 'lossless' ? 0 : e.pct, e.cap]);
};

export function toUI() {
  $(`input[name=mode][value=${st.settings.mode}]`).checked = true;
  $('#pct').value = st.settings.pct;
  $('#fmt').value = st.settings.fmt;
  $('#rs').value = st.settings.rs;
  $('#maxSide').value = st.settings.maxSide || '';
  $('#rsPct').value = st.settings.rsPct;
  $('#rsW').value = st.settings.rsW || '';
  $('#rsH').value = st.settings.rsH || '';
  $('#noUp').checked = !!st.settings.noUp;
  $('#capKb').value = st.settings.capKb || '';
  $('#capTotalMb').value = st.settings.capTotalMb || '';
  $('#meta').checked = !!st.settings.meta;
  $('#compat').checked = !!st.settings.compat;
  $('#noGps').checked = !!st.settings.noGps;
  $('#baseline').checked = !!st.settings.baseline;
  $('#effort').value = st.settings.effort;
  $('#strict').value = st.settings.strict;
  $('#tpl').value = st.settings.tpl;
  $('#start').value = st.settings.start;
  $('#pad').value = st.settings.pad;
  $('#zipName').value = st.settings.zipName;
  $('#flat').checked = !!st.settings.flat;
  uiPct();
}

// Простые уровни сжатия: настройки и подсветка активного.
// Кнопки уровней сбрасывают уменьшение размера и потолки веса: иначе старый набор (например «до 2000 px»)
// молча портил длинные страницы, и кнопки казались неработающими.
const NOLIM = {rs: 'side', maxSide: 0, capKb: 0, capTotalMb: 0};
const LVL = {
  max: {mode: 'visual', pct: 100, strict: 0, ...NOLIM},
  mid: {mode: 'visual', pct: 50, strict: 1, ...NOLIM},
  page: {mode: 'visual', pct: 100, strict: 2, fmt: 'auto', ...NOLIM},
  lossless: {mode: 'lossless', ...NOLIM},
};

const lvlOf = () =>
  st.settings.mode === 'lossless'
    ? 'lossless'
    : st.settings.pct >= 100
      ? st.settings.strict === 2
        ? 'page'
        : st.settings.strict === 0
          ? 'max'
          : ''
      : st.settings.pct === 50 && st.settings.strict === 1
        ? 'mid'
        : '';

function lvlUI() {
  const cur = lvlOf();
  document.querySelectorAll('#lvl .qp').forEach(b => {
    b.classList.toggle('on', b.dataset.lvl === cur);
    b.setAttribute('aria-pressed', b.dataset.lvl === cur);
  });
}

document.querySelectorAll('#lvl .qp').forEach(b => {
  b.onclick = () => {
    st.settings = san({...st.settings, ...LVL[b.dataset.lvl]});
    toUI();
    DB.put('kv', st.settings, 'settings');
    requeue();
    items.forEach(paint);
  };
});

function uiPct() {
  lvlUI();
  $('#tplPrev').textContent = tplExample(items.get(st.order[0])) + '.' + ((items.get(st.order[0]) || {}).ext || 'jpg');
  const m = st.settings.rs;
  $('#rowSide').hidden = m !== 'side';
  $('#rowPct').hidden = m !== 'pct';
  $('#rowBox').hidden = m !== 'box';
  $('#rowNoUp').hidden = m === 'side';
  $('#oEffort').textContent = ['быстрее', 'обычно', 'сильнее сжать'][st.settings.effort];
  $('#oPct').textContent = st.settings.pct >= 100 ? 'Максимум' : '−' + st.settings.pct + '%';
  for (const id of ['#pct', '#capKb', '#capTotalMb']) {
    $(id).disabled = st.settings.mode === 'lossless';
    $(id).closest('.f').style.opacity = st.settings.mode === 'lossless' ? 0.45 : 1;
  }
  items.forEach(paint);
}

function fromUI() {
  st.settings = {
    mode: $('input[name=mode]:checked').value,
    pct: +$('#pct').value,
    fmt: $('#fmt').value,
    meta: $('#meta').checked,
    compat: $('#compat').checked,
    noGps: $('#noGps').checked,
    baseline: $('#baseline').checked,
    effort: +$('#effort').value,
    strict: +$('#strict').value,
    rs: $('#rs').value,
    maxSide: Math.max(0, +$('#maxSide').value || 0),
    rsPct: Math.min(400, Math.max(1, Math.round(+$('#rsPct').value) || 50)),
    rsW: Math.max(0, Math.round(+$('#rsW').value) || 0),
    rsH: Math.max(0, Math.round(+$('#rsH').value) || 0),
    noUp: $('#noUp').checked,
    capKb: Math.max(0, Math.round(+$('#capKb').value) || 0),
    capTotalMb: Math.max(0, Math.round(+$('#capTotalMb').value * 10) / 10 || 0),
    tpl: $('#tpl').value,
    start: Math.max(0, +$('#start').value || 0),
    pad: Math.min(8, Math.max(1, +$('#pad').value || 1)),
    zipName: clean($('#zipName').value) || 'IG-img',
    flat: $('#flat').checked,
  };
}

let st1;

$('#panel').addEventListener('input', () => {
  fromUI();
  uiPct();
  clearTimeout(st1);
  st1 = setTimeout(() => {
    DB.put('kv', st.settings, 'settings');
    requeue();
  }, 500);
  items.forEach(paint);
});

export function requeue() {
  let n = 0;
  items.forEach(it => {
    if (it.status === 'done' && it.doneSig !== sigOf(it)) {
      it.status = 'queued';
      n++;
      save(it);
    }
  });
  if (n) {
    items.forEach(paint);
    pump();
  }
}

export function presetsUI() {
  const s = $('#preset');
  s.replaceChildren(...Object.keys(st.presets).map(k => new Option(k, k)));
  if (!s.options.length) s.append(new Option('— нет пресетов —', ''));
}

$('#pSave').onclick = async () => {
  const n = (await ask('Название пресета:', {input: true, ok: 'Сохранить'})) || '';
  if (!n) return;
  st.presets[n] = {...st.settings};
  DB.put('kv', st.presets, 'presets');
  presetsUI();
  $('#preset').value = n;
  toast('Пресет сохранён');
};

$('#pApply').onclick = () => {
  const p = st.presets[$('#preset').value];
  if (!p) return;
  st.settings = san(p);
  toUI();
  DB.put('kv', st.settings, 'settings');
  requeue();
  items.forEach(paint);
  toast('Пресет применён');
};

$('#pDel').onclick = async () => {
  const k = $('#preset').value;
  if (k && st.presets[k] && (await ask('Удалить пресет «' + k + '»?', {ok: 'Удалить', danger: true}))) {
    delete st.presets[k];
    DB.put('kv', st.presets, 'presets');
    presetsUI();
  }
};

$('#sExp').onclick = () =>
  dlBlob(
    new Blob([JSON.stringify({igimg: 1, settings: st.settings, presets: st.presets}, null, 1)], {
      type: 'application/json',
    }),
    'igimg-настройки.json',
  );

$('#sImp').onclick = () => $('#fImp').click();

$('#fImp').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!j.igimg) throw 0;
    if (j.settings) st.settings = san(j.settings);
    if (j.presets && typeof j.presets === 'object')
      for (const k in j.presets)
        if (k !== '__proto__' && j.presets[k] && typeof j.presets[k] === 'object')
          st.presets[k] = san(j.presets[k]);
    toUI();
    presetsUI();
    DB.put('kv', st.settings, 'settings');
    DB.put('kv', st.presets, 'presets');
    requeue();
    items.forEach(paint);
    toast('Настройки импортированы');
  } catch {
    toast('Это не файл настроек IG img');
  }
};

async function wipeAll() {
  if (
    !(await ask('Стереть все данные? Очередь фото, настройки и пресеты будут удалены без возможности восстановления.', {
      ok: 'Стереть',
      danger: true,
    }))
  )
    return;
  try {
    await DB.wipe('meta');
    await DB.wipe('blobs');
    await DB.wipe('kv');
  } catch {}
  location.reload();
}

$('#wipeAll').onclick = wipeAll;

$('#repErr').onclick = () => D.copy();

D.ctx = () => ({
  settings: st.settings,
  count: items.size,
  errors: [...items.values()].filter(i => i.status === 'error').length,
});
