// Очередь и воркеры сжатия: распределение задач, ошибки, сохранение карточек.
import * as DB from '../db.js';
import {items, st, thumbs} from './state.js';
import {paint} from './cards.js';
import {eff, sigOf} from './settings.js';
import {stats} from './status.js';
import {D} from './util.js';
import {thumb} from './thumbs.js';

const mob =
  /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const DM = navigator.deviceMemory || (mob ? 2 : 4);

const NW = Math.max(
  1,
  Math.min(
    mob ? 2 : Math.max(2, Math.min(navigator.hardwareConcurrency || 4, 8)),
    DM <= 1 ? 1 : DM <= 2 ? 2 : DM <= 4 ? 4 : 8,
  ),
);

// Бюджет размера файлов, обрабатываемых одновременно. На телефоне маленький: крупные фото идут по одному.
const BUD = DM * (mob ? 2 : 32) * 1048576;

const pool = [];

const MEM = /memory|alloc|RangeError|out of|too large|array length|buffer/i;

const NOMEM = 'Не хватило памяти на устройстве. Попробуйте обработать это фото отдельно или уменьшите его.';

function wire(o) {
  const w = (o.w = new Worker(new URL('../worker.js', import.meta.url), {type: 'module'}));
  w.onmessage = e => finish(o, e.data);
  w.onerror = ev => {
    ev.preventDefault && ev.preventDefault();
    const id = o.busy;
    if (!id) return;
    o.busy = null;
    try {
      w.terminate();
    } catch {}
    wire(o);
    const it = items.get(id);
    if (it) softFail(it, NOMEM);
    pump();
  };
}

function spawn() {
  const o = {w: null, busy: null};
  pool.push(o);
  wire(o);
}

const softFail = (it, m) => {
  if (!it.mem) {
    it.mem = 1;
    it.status = 'queued';
    save(it);
    paint(it);
  } else fail(it, m);
};

let pumping = false;

let again = false;

export async function pump() {
  if (st.paused) return stats();
  if (pumping) {
    again = true;
    return;
  }
  pumping = true;
  try {
    do {
      again = false;
      if (!pool.length) for (let i = 0; i < NW; i++) spawn();
      const solo = [...items.values()].some(x => x.mem && (x.status === 'queued' || x.status === 'busy'));
      for (const o of pool) {
        if (o.busy) continue;
        const bs = pool.filter(p => p.busy).map(p => items.get(p.busy)),
          ld = bs.reduce((s, x) => s + (x ? x.size : 0), 0);
        if (solo && bs.length) break;
        const id = st.order.find(i => {
          const x = items.get(i);
          return x.status === 'queued' && !x.wait && (solo ? x.mem : !bs.length || ld + x.size <= BUD);
        });
        if (!id) break;
        const it = items.get(id);
        it.status = 'busy';
        o.busy = id;
        save(it);
        paint(it);
        try {
          const ob = await DB.get('blobs', id + ':o');
          if (!ob) throw new Error('Оригинал не найден');
          const buf = await ob.arrayBuffer();
          it.sent = sigOf(it);
          o.rev = it.rev || 0;
          o.w.postMessage({id, buf, opts: eff(it)}, [buf]);
        } catch (e) {
          o.busy = null;
          fail(it, e.message);
        }
      }
    } while (again);
  } finally {
    pumping = false;
  }
  stats();
}

function fail(it, m) {
  if (!items.has(it.id)) return;
  D.note({ext: it.ext, size: it.size, w: it.w, h: it.h}, m);
  it.status = 'error';
  it.err = m;
  save(it);
  paint(it);
  stats();
}

async function finish(o, m) {
  o.busy = null;
  const it = items.get(m.id),
    rv = o.rev;
  if (m.ok ? m.res.mp > 16e6 : MEM.test(m.error)) {
    try {
      o.w.terminate();
    } catch {}
    wire(o);
  }
  if (it && it.status === 'busy' && rv === (it.rev || 0)) {
    if (!m.ok) {
      if (MEM.test(m.error)) softFail(it, NOMEM);
      else fail(it, m.error);
    } else if (it.sent !== sigOf(it)) {
      it.status = 'queued';
      paint(it);
    } else {
      const r = m.res;
      try {
        await DB.put('blobs', new Blob([r.buf], {type: r.mime}), it.id + ':r');
      } catch (e) {
        fail(it, 'Нет места в хранилище браузера');
        return pump();
      }
      if (!items.has(it.id)) DB.del('blobs', it.id + ':r');
      if (!items.has(it.id) || rv !== (it.rev || 0) || it.status !== 'busy') return pump();
      Object.assign(it, {
        status: 'done',
        mem: 0,
        err: '',
        ext: r.ext,
        resSize: r.buf.byteLength,
        identical: r.identical,
        kept: r.kept,
        note: r.note,
        goal: r.goal,
        reached: r.reached,
        cap: r.cap,
        capMiss: r.capMiss,
        shrunk: r.shrunk,
        gps: r.gps,
        w: r.w,
        h: r.h,
        doneSig: it.sent,
      });
      save(it);
      paint(it);
      if (!thumbs.has(it.id)) {
        const b = await DB.get('blobs', it.id + ':r');
        if (b) thumb(it, b);
      }
      stats();
    }
  }
  pump();
}

const snap = it => ({...it, sent: undefined});

export const save = it => (items.has(it.id) ? DB.put('meta', snap(it)).catch(() => {}) : 0);

// Стоп: останавливает воркеры, недоделанные фото возвращаются в очередь. Готовое не теряется.
export function stopAll() {
  st.paused = true;
  for (const o of pool) {
    const id = o.busy;
    if (!id) continue;
    o.busy = null;
    try {
      o.w.terminate();
    } catch {}
    wire(o);
    const it = items.get(id);
    if (it && it.status === 'busy') {
      it.status = 'queued';
      save(it);
      paint(it);
    }
  }
  stats();
}

export function resume() {
  st.paused = false;
  pump();
}
