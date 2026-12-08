// Окно сравнения «до/после»: масштаб, перемещение, разделитель.
import * as DB from '../db.js';
import {$, fb, pc, toast} from './util.js';
import {stemOf} from './names.js';
import {stats} from './status.js';
import {items, st} from './state.js';

const stage = $('#stage');

const zm = $('#zoom');

const bf = $('#bf');

const af = $('#af');

const hd = $('#hd');

let Vw = {z: 1, x: 0, y: 0, p: 0.5, bw: 1, bh: 1};

let urls = [];

function applyV() {
  hd.setAttribute('aria-valuenow', Math.round(Vw.p * 100));
  zm.style.width = Vw.bw + 'px';
  zm.style.height = Vw.bh + 'px';
  zm.style.transform = `translate(${Vw.x}px,${Vw.y}px) scale(${Vw.z})`;
  af.style.clipPath = `inset(0 0 0 ${Vw.p * 100}%)`;
  hd.style.transform = `translateX(${Vw.x + Vw.p * Vw.bw * Vw.z}px)`;
}

function fit() {
  const sw = stage.clientWidth,
    sh = stage.clientHeight,
    nw = bf.naturalWidth || af.naturalWidth || 1,
    nh = bf.naturalHeight || af.naturalHeight || 1,
    k = Math.min(sw / nw, sh / nh);
  Vw.bw = nw * k;
  Vw.bh = nh * k;
  Vw.z = 1;
  Vw.x = (sw - Vw.bw) / 2;
  Vw.y = (sh - Vw.bh) / 2;
  applyV();
}

function zoomAt(cx, cy, f) {
  const nz = Math.min(40, Math.max(1, Vw.z * f)),
    r = nz / Vw.z;
  Vw.x = cx - (cx - Vw.x) * r;
  Vw.y = cy - (cy - Vw.y) * r;
  Vw.z = nz;
  applyV();
}

let curId = null;

export async function openCmp(it) {
  curId = it.id;
  urls.forEach(u => URL.revokeObjectURL(u));
  const [o, r] = await Promise.all([DB.get('blobs', it.id + ':o'), DB.get('blobs', it.id + ':r')]);
  if (!r || !o) return toast('Результат ещё не готов');
  const ou = URL.createObjectURL(
      /\.svg$/i.test(it.name) && o.type !== 'image/svg+xml' ? new Blob([o], {type: 'image/svg+xml'}) : o,
    ),
    ru = URL.createObjectURL(r);
  urls = [ou, ru];
  const sv = it.size - it.resSize;
  $('#cInfo').innerHTML =
    `<b>${stemOf(it)}.${it.ext}</b> · до ${fb(it.size)} → после <b>${fb(it.resSize)}</b> · экономия <span class="gain">${sv > 0 ? fb(sv) + ' (−' + pc(it.size, it.resSize) + '%)' : 'нет'}</span>`;
  $('#cNote').hidden = true;
  Vw.p = 0.5;
  let n = 0;
  const go = () => {
    if (++n === 2) fit();
  };
  af.onload = go;
  bf.onload = go;
  bf.onerror = () => {
    $('#cNote').hidden = false;
    Vw.p = 0;
    bf.onerror = null;
    bf.src = ru;
  };
  af.onerror = () => {};
  bf.src = ou;
  af.src = ru;
  if (!$('#cmp').open) $('#cmp').showModal();
  requestAnimationFrame(() => {
    if (bf.complete && af.complete) fit();
  });
}

$('#cx').onclick = () => $('#cmp').close();

$('#cmp').addEventListener('close', () => {
  urls.forEach(u => URL.revokeObjectURL(u));
  urls = [];
  bf.removeAttribute('src');
  af.removeAttribute('src');
  stats();
});

$('#cmp').addEventListener('click', e => {
  if (e.target.id === 'cmp') $('#cmp').close();
});

$('#zi').onclick = () => zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 1.5);

$('#zo').onclick = () => zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 1 / 1.5);

$('#zr').onclick = fit;

stage.addEventListener(
  'wheel',
  e => {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0018));
  },
  {passive: false},
);

stage.addEventListener('dblclick', fit);

addEventListener('resize', () => {
  if ($('#cmp').open) fit();
});

const ptr = new Map();

let mode = null;

let pd0 = 0;

stage.addEventListener('pointerdown', e => {
  stage.setPointerCapture(e.pointerId);
  ptr.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (ptr.size === 2) {
    const [a, b] = [...ptr.values()];
    pd0 = Math.hypot(a.x - b.x, a.y - b.y);
    mode = 'pinch';
  } else
    mode =
      e.target.closest('#hd') ||
      Math.abs(e.clientX - stage.getBoundingClientRect().left - (Vw.x + Vw.p * Vw.bw * Vw.z)) < 24
        ? 'div'
        : 'pan';
  if (mode === 'div') mv(e);
});

function mv(e) {
  const r = stage.getBoundingClientRect();
  Vw.p = Math.min(1, Math.max(0, (e.clientX - r.left - Vw.x) / (Vw.bw * Vw.z)));
  applyV();
}

stage.addEventListener('pointermove', e => {
  const p = ptr.get(e.pointerId);
  if (!p) return;
  if (mode === 'pinch' && ptr.size === 2) {
    ptr.set(e.pointerId, {x: e.clientX, y: e.clientY});
    const [a, b] = [...ptr.values()],
      d = Math.hypot(a.x - b.x, a.y - b.y),
      r = stage.getBoundingClientRect();
    if (pd0) zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / pd0);
    pd0 = d;
    return;
  }
  if (mode === 'div') mv(e);
  else if (mode === 'pan') {
    Vw.x += e.clientX - p.x;
    Vw.y += e.clientY - p.y;
    applyV();
  }
  ptr.set(e.pointerId, {x: e.clientX, y: e.clientY});
});

['pointerup', 'pointercancel'].forEach(v =>
  stage.addEventListener(v, e => {
    ptr.delete(e.pointerId);
    if (!ptr.size) mode = null;
  }),
);

$('#cmp').addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft') {
    Vw.p = Math.max(0, Vw.p - 0.02);
    applyV();
  }
  if (e.key === 'ArrowRight') {
    Vw.p = Math.min(1, Vw.p + 0.02);
    applyV();
  }
});

const cgo = d => {
  const ids = st.order.filter(i => items.get(i).status === 'done'),
    t = ids[ids.indexOf(curId) + d];
  if (t) openCmp(items.get(t));
};

$('#cPrev').onclick = () => cgo(-1);

$('#cNext').onclick = () => cgo(1);

$('#cmp').addEventListener('keydown', e => {
  const k = e.key,
    cx = stage.clientWidth / 2,
    cy = stage.clientHeight / 2;
  if (k === 'ArrowUp' || k === 'PageUp') {
    e.preventDefault();
    cgo(-1);
  } else if (k === 'ArrowDown' || k === 'PageDown') {
    e.preventDefault();
    cgo(1);
  } else if (k === '+' || k === '=') {
    zoomAt(cx, cy, 1.5);
  } else if (k === '-') {
    zoomAt(cx, cy, 1 / 1.5);
  } else if (k === '0') fit();
});
