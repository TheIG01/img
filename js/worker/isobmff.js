// Контейнер AVIF/HEIC (ISOBMFF): чтение цветового профиля и добавление ICC в готовый AVIF.
import {E, cat, str} from './util.js';

const u32 = (u, p) => ((u[p] << 24) | (u[p + 1] << 16) | (u[p + 2] << 8) | u[p + 3]) >>> 0;
const rdN = (u, p, n) => {
  let v = 0;
  for (let i = 0; i < n; i++) v = v * 256 + u[p + i];
  return v;
};
const wrN = (u, p, n, v) => {
  for (let i = n - 1; i >= 0; i--) {
    u[p + i] = v % 256;
    v = Math.floor(v / 256);
  }
};
const put32 = (u, p, v) => wrN(u, p, 4, v);

// Дочерние блоки диапазона [s, e): {t, s (начало), e (конец), h (длина заголовка)}.
function boxes(u, s, e) {
  const out = [];
  while (s + 8 <= e) {
    const sz = u32(u, s);
    if (sz < 8 || s + sz > e) break; // 64-битные и «до конца файла» блоки не поддерживаем
    out.push({t: str(u, s + 4, s + 8), s, e: s + sz, h: 8});
    s += sz;
  }
  return out;
}
const kid = (u, b, t, skip = 0) => boxes(u, b.s + b.h + skip, b.e).find(x => x.t === t);

// Путь meta → iprp → ipco и ipma.
function props(u) {
  const meta = boxes(u, 0, u.length).find(b => b.t === 'meta');
  if (!meta) return null;
  const iprp = kid(u, meta, 'iprp', 4);
  if (!iprp) return null;
  const ipco = kid(u, iprp, 'ipco');
  const ipma = kid(u, iprp, 'ipma');
  return ipco && {meta, iprp, ipco, ipma};
}

// Цвет из контейнера: {icc} (встроенный профиль) или {nclx: {prim, tc}}.
function readColr(u) {
  const r = {};
  try {
    const p = props(u);
    if (!p) return r;
    for (const b of boxes(u, p.ipco.s + 8, p.ipco.e)) {
      if (b.t !== 'colr') continue;
      const kind = str(u, b.s + 8, b.s + 12);
      if ((kind === 'prof' || kind === 'rICC') && !r.icc) r.icc = u.slice(b.s + 12, b.e);
      if (kind === 'nclx' && !r.nclx) r.nclx = {prim: (u[b.s + 12] << 8) | u[b.s + 13], tc: (u[b.s + 14] << 8) | u[b.s + 15]};
    }
  } catch {}
  return r;
}

// ICC для случая, когда в файле только nclx. Нужен лишь Display P3 (iPhone, Android);
// sRGB отдельного профиля не требует.
const s15 = v => {
  const o = new Uint8Array(4);
  new DataView(o.buffer).setInt32(0, Math.round(v * 65536));
  return o;
};
const tagXYZ = (x, y, z) => cat([E.encode('XYZ \x00\x00\x00\x00'), s15(x), s15(y), s15(z)]);
const tagText = s => {
  const t = new Uint8Array(s.length * 2);
  for (let i = 0; i < s.length; i++) t[i * 2 + 1] = s.charCodeAt(i);
  const h = new Uint8Array(28);
  h.set(E.encode('mluc'));
  const dv = new DataView(h.buffer);
  dv.setUint32(8, 1);
  dv.setUint32(12, 12);
  h.set(E.encode('enUS'), 16);
  dv.setUint32(20, t.length);
  dv.setUint32(24, 28);
  return cat([h, t]);
};
function displayP3() {
  // кривая sRGB: параметрическая функция типа 3 (g, a, b, c, d)
  const para = cat([
    E.encode('para\x00\x00\x00\x00\x00\x03\x00\x00'),
    s15(2.4),
    s15(1 / 1.055),
    s15(0.055 / 1.055),
    s15(1 / 12.92),
    s15(0.04045),
  ]);
  const tags = [
    ['desc', tagText('Display P3')],
    ['wtpt', tagXYZ(0.9642, 1, 0.8249)],
    ['rXYZ', tagXYZ(0.5151, 0.2412, -0.0011)],
    ['gXYZ', tagXYZ(0.292, 0.6922, 0.0419)],
    ['bXYZ', tagXYZ(0.1571, 0.0666, 0.7841)],
    ['rTRC', para],
    ['gTRC', para],
    ['bTRC', para],
    ['cprt', tagText('Public Domain')],
  ];
  const pad = n => (n + 3) & ~3;
  let off = 128 + 4 + tags.length * 12;
  const table = new Uint8Array(4 + tags.length * 12),
    dvt = new DataView(table.buffer),
    body = [];
  dvt.setUint32(0, tags.length);
  tags.forEach(([n, d], i) => {
    table.set(E.encode(n), 4 + i * 12);
    dvt.setUint32(8 + i * 12, off);
    dvt.setUint32(12 + i * 12, d.length);
    const b = new Uint8Array(pad(d.length));
    b.set(d);
    body.push(b);
    off += b.length;
  });
  const h = new Uint8Array(128),
    dv = new DataView(h.buffer);
  dv.setUint32(0, off);
  dv.setUint32(8, 0x04300000);
  h.set(E.encode('mntrRGB XYZ '), 12);
  h.set(E.encode('acsp'), 36);
  dv.setInt32(68, Math.round(0.9642 * 65536));
  dv.setInt32(72, 65536);
  dv.setInt32(76, Math.round(0.8249 * 65536));
  return cat([h, table, ...body]);
}
function iccFromNclx(n) {
  return n && n.prim === 12 && [1, 6, 13].includes(n.tc) ? displayP3() : null;
}

// Добавляет в готовый AVIF встроенный профиль ICC (кодек сам их не пишет).
// При любой неожиданности возвращает файл без изменений.
function addIcc(u, icc) {
  try {
    const p = props(u);
    if (!icc || !p || !p.ipma) return u;
    const {meta, iprp, ipco, ipma} = p;
    if (ipma.s < ipco.e) return u;
    if (readColr(u).icc) return u;
    const nProps = boxes(u, ipco.s + 8, ipco.e).length;
    const pitm = kid(u, meta, 'pitm', 4);
    const pid = pitm ? (u[pitm.s + 8] ? rdN(u, pitm.s + 12, 4) : rdN(u, pitm.s + 12, 2)) : null;
    // ассоциации свойств
    const ver = u[ipma.s + 8],
      big = u[ipma.s + 11] & 1,
      idSz = ver ? 4 : 2,
      aSz = big ? 2 : 1;
    if (nProps + 1 > (big ? 32767 : 127)) return u;
    let q = ipma.s + 16,
      target = null;
    for (let i = rdN(u, ipma.s + 12, 4); i > 0 && q < ipma.e; i--) {
      const id = rdN(u, q, idSz),
        n = u[q + idSz];
      if (target === null && (pid === null || id === pid)) target = {cnt: q + idSz, end: q + idSz + 1 + n * aSz};
      q += idSz + 1 + n * aSz;
    }
    if (!target) return u;
    const colr = new Uint8Array(12 + icc.length);
    put32(colr, 0, colr.length);
    colr.set(E.encode('colr'), 4);
    colr.set(E.encode('prof'), 8);
    colr.set(icc, 12);
    const assoc = new Uint8Array(aSz);
    wrN(assoc, 0, aSz, nProps + 1);
    const delta = colr.length + aSz,
      w = u.slice();
    // размеры вложенных блоков
    for (const [b, d] of [[meta, delta], [iprp, delta], [ipco, colr.length], [ipma, aSz]]) put32(w, b.s, u32(u, b.s) + d);
    w[target.cnt]++;
    // смещения данных в iloc сдвигаются, если данные лежат после meta
    const iloc = kid(u, meta, 'iloc', 4);
    if (iloc) {
      const v = u[iloc.s + 8],
        os = u[iloc.s + 12] >> 4,
        ls = u[iloc.s + 12] & 15,
        bs = u[iloc.s + 13] >> 4,
        xs = v && (u[iloc.s + 13] & 15);
      let r = iloc.s + 14;
      const cnt = v < 2 ? rdN(u, r, 2) : rdN(u, r, 4);
      r += v < 2 ? 2 : 4;
      for (let i = 0; i < cnt; i++) {
        r += v < 2 ? 2 : 4;
        let cm = 0;
        if (v) {
          cm = u[r + 1] & 15;
          r += 2;
        }
        r += 2;
        const bo = r;
        r += bs;
        const ec = rdN(u, r, 2);
        r += 2;
        if (cm === 0 && bs && rdN(u, bo, bs) >= meta.e) wrN(w, bo, bs, rdN(u, bo, bs) + delta);
        for (let j = 0; j < ec; j++) {
          r += xs;
          if (cm === 0 && !bs && os && rdN(u, r, os) >= meta.e) wrN(w, r, os, rdN(u, r, os) + delta);
          r += os + ls;
        }
      }
    }
    return cat([w.subarray(0, ipco.e), colr, w.subarray(ipco.e, target.end), assoc, w.subarray(target.end)]);
  } catch {
    return u;
  }
}

export {readColr, iccFromNclx, addIcc};
