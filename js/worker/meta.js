// Метаданные: чтение ICC/EXIF/качества и вставка их обратно в результат.
import {lib, E, cat, be, str} from './util.js';
import {readColr, iccFromNclx} from './isobmff.js';
const crcT = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc = u => {
  let c = -1;
  for (let i = 0; i < u.length; i++) c = crcT[(c ^ u[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const isSrgb = p => p.length < 4300 && /sRGB/.test(str(p, 0, Math.min(p.length, 600)));
async function readMeta(u, k, strip, noGps) {
  const m = {icc: null, tiff: null, q: null, gps: false};
  try {
    if (k === 'jpeg') {
      const parts = [];
      let p = 2;
      while (p + 4 < u.length && u[p] === 255) {
        const t = u[p + 1];
        if (t === 0xda) break;
        if (t === 0xd8 || t === 1 || (t >= 0xd0 && t <= 0xd7)) {
          p += 2;
          continue;
        }
        const l = (u[p + 2] << 8) | u[p + 3],
          s = u.subarray(p, p + 2 + l);
        if (t === 0xdb && m.q == null && s[4] >> 4 === 0) {
          let sum = 0;
          for (let i = 5; i < 69; i++) sum += s[i];
          const sc = (sum / 3688) * 100;
          m.q = Math.round(Math.max(1, Math.min(100, sc <= 100 ? (200 - sc) / 2 : 5000 / sc)));
        }
        if (t === 0xe2 && str(s, 4, 15) === 'ICC_PROFILE') parts.push([s[16], s.slice(18)]);
        if (t === 0xe1 && !strip && str(s, 4, 8) === 'Exif') m.tiff = s.slice(10);
        p += 2 + l;
      }
      if (parts.length) m.icc = cat(parts.sort((a, b) => a[0] - b[0]).map(x => x[1]));
    } else if (k === 'png') {
      let p = 8;
      while (p < u.length) {
        const l = be(u, p),
          t = str(u, p + 4, p + 8);
        if (t === 'iCCP') {
          let i = p + 8;
          while (u[i]) i++;
          m.icc = (await lib('fflate')).unzlibSync(u.subarray(i + 2, p + 8 + l));
        }
        if (t === 'IDAT') break;
        p += 12 + l;
      }
    } else if (k === 'heic' || k === 'avif') {
      const c = readColr(u);
      m.icc = c.icc || iccFromNclx(c.nclx);
    } else if (k === 'webp') {
      let p = 12;
      while (p + 8 <= u.length) {
        const t = str(u, p, p + 4),
          l = u[p + 4] | (u[p + 5] << 8) | (u[p + 6] << 16) | (u[p + 7] << 24);
        if (t === 'ICCP') m.icc = u.slice(p + 8, p + 8 + l);
        if (t === 'EXIF' && !strip) m.tiff = u.slice(p + 8, p + 8 + l);
        p += 8 + l + (l & 1);
      }
    }
  } catch {}
  if (!strip && noGps && m.tiff) {
    try {
      m.gps = stripGps(m.tiff);
    } catch {
      m.tiff = null; // повреждённый EXIF: безопаснее убрать целиком
      m.gps = true;
    }
  }
  return m;
}
// Для JPEG без пересжатия пиксели не поворачиваются, поэтому ориентация EXIF должна остаться в файле,
// даже если остальные метаданные убираем.
function exifOf(u) {
  let p = 2;
  while (p + 4 < u.length && u[p] === 255) {
    const t = u[p + 1];
    if (t === 0xda) break;
    const l = (u[p + 2] << 8) | u[p + 3];
    if (t === 0xe1 && str(u, p + 4, p + 8) === 'Exif') return u.slice(p + 10, p + 2 + l);
    p += 2 + l;
  }
  return null;
}
function orientOf(t) {
  try {
    const le = t[0] === 0x49,
      g = (o, n) => {
        let v = 0;
        for (let i = 0; i < n; i++) v |= t[o + (le ? i : n - 1 - i)] << (8 * i);
        return v >>> 0;
      };
    const o = g(4, 4),
      n = g(o, 2);
    for (let i = 0; i < n; i++) if (g(o + 2 + i * 12, 2) === 0x112) return g(o + 2 + i * 12 + 8, 2);
  } catch {}
  return 1;
}
const orientTiff = o =>
  new Uint8Array([0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, o, 0, 0, 0, 0, 0, 0, 0]);
function fixOrient(t) {
  try {
    const le = t[0] === 0x49,
      g = (o, n) => {
        let v = 0;
        for (let i = 0; i < n; i++) v |= t[o + (le ? i : n - 1 - i)] << (8 * i);
        return v >>> 0;
      };
    const o = g(4, 4),
      n = g(o, 2);
    for (let i = 0; i < n; i++) {
      const e = o + 2 + i * 12;
      if (g(e, 2) === 0x112) {
        t[e + 8] = le ? 1 : 0;
        t[e + 9] = le ? 0 : 1;
      }
    }
  } catch {}
}
// Геопозиция: удаляем запись GPS из EXIF и затираем нулями сами координаты (таблица GPS и её значения).
// Остальные теги остаются на местах: смещения в EXIF абсолютные, поэтому длина данных не меняется.
// Возвращает true, если геопозиция была; при повреждённых данных бросает ошибку.
const TYPE_SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
function stripGps(t) {
  const le = t[0] === 0x49,
    g = (o, n) => {
      if (o < 0 || o + n > t.length) throw new Error('EXIF');
      let v = 0;
      for (let i = 0; i < n; i++) v |= t[o + (le ? i : n - 1 - i)] << (8 * i);
      return v >>> 0;
    },
    put2 = (o, v) => {
      t[o] = le ? v & 255 : v >> 8;
      t[o + 1] = le ? v >> 8 : v & 255;
    };
  const o = g(4, 4),
    n = g(o, 2);
  for (let i = 0; i < n; i++) {
    const e = o + 2 + i * 12;
    if (g(e, 2) !== 0x8825) continue;
    const go = g(e + 8, 4),
      gn = g(go, 2);
    for (let k = 0; k < gn; k++) {
      const ge = go + 2 + k * 12,
        size = (TYPE_SIZE[g(ge + 2, 2)] || 0) * g(ge + 4, 4);
      if (size > 4) {
        const vo = g(ge + 8, 4);
        g(vo, size);
        t.fill(0, vo, vo + size);
      }
    }
    t.fill(0, go, go + 2 + gn * 12 + 4);
    // убираем запись из IFD0: сдвигаем следующие записи и указатель на следующий IFD
    const tail = o + 2 + n * 12 + 4;
    t.copyWithin(e, e + 12, tail);
    t.fill(0, tail - 12, tail);
    put2(o, n - 1);
    return true;
  }
  return false;
}
// То же прямо в готовом файле (JPEG или WebP); длина файла не меняется.
function noGpsInPlace(u, kind) {
  let ex = null;
  if (kind === 'jpeg') {
    let p = 2;
    while (p + 4 < u.length && u[p] === 255) {
      const t = u[p + 1];
      if (t === 0xda) break;
      const l = (u[p + 2] << 8) | u[p + 3];
      if (t === 0xe1 && str(u, p + 4, p + 8) === 'Exif') ex = u.subarray(p + 10, p + 2 + l);
      p += 2 + l;
    }
  } else if (kind === 'webp') {
    let p = 12;
    while (p + 8 <= u.length) {
      const l = u[p + 4] | (u[p + 5] << 8) | (u[p + 6] << 16) | (u[p + 7] << 24);
      if (str(u, p, p + 4) === 'EXIF') ex = u.subarray(p + 8, p + 8 + l);
      p += 8 + l + (l & 1);
    }
  }
  return ex ? stripGps(ex) : false;
}
const seg = (m, pl) => {
  const o = new Uint8Array(4 + pl.length);
  o[0] = 255;
  o[1] = m;
  o[2] = (pl.length + 2) >> 8;
  o[3] = (pl.length + 2) & 255;
  o.set(pl, 4);
  return o;
};
function jpegMeta(u, icc, tiff, keepOrient) {
  const s = [];
  if (tiff) {
    if (!keepOrient) fixOrient(tiff);
    const pl = cat([E.encode('Exif\0\0'), tiff]);
    if (pl.length < 65530) s.push(seg(0xe1, pl));
  }
  if (icc && !isSrgb(icc)) {
    const n = Math.ceil(icc.length / 65000);
    for (let i = 0; i < n; i++)
      s.push(
        seg(
          0xe2,
          cat([
            E.encode('ICC_PROFILE\0'),
            new Uint8Array([i + 1, n]),
            icc.subarray(i * 65000, (i + 1) * 65000),
          ]),
        ),
      );
  }
  if (!s.length) return u;
  let p = 2;
  if (u[2] === 255 && u[3] === 0xe0) p = 4 + ((u[4] << 8) | u[5]);
  return cat([u.subarray(0, p), ...s, u.subarray(p)]);
}
async function pngIcc(u, icc) {
  if (!icc || isSrgb(icc)) return u;
  const F = await lib('fflate');
  const d = cat([E.encode('ICC'), new Uint8Array([0, 0]), F.zlibSync(icc)]),
    td = cat([E.encode('iCCP'), d]),
    ch = new Uint8Array(12 + d.length),
    dv = new DataView(ch.buffer);
  dv.setUint32(0, d.length);
  ch.set(td, 4);
  dv.setUint32(8 + d.length, crc(td));
  return cat([u.subarray(0, 33), ch, u.subarray(33)]);
}
function pngClean(u, strip) {
  if (!strip) return u;
  const keep = ['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'iCCP', 'sRGB', 'gAMA', 'cHRM', 'sBIT'],
    o = [u.subarray(0, 8)];
  let p = 8;
  while (p < u.length) {
    const l = be(u, p);
    if (keep.includes(str(u, p + 4, p + 8))) o.push(u.subarray(p, p + 12 + l));
    p += 12 + l;
  }
  return cat(o);
}
function webpAdd(u, icc, tiff) {
  if (icc && isSrgb(icc)) icc = null;
  if (!icc && !tiff) return u;
  const ch = (t, d) => {
    const o = new Uint8Array(8 + d.length + (d.length & 1));
    o.set(E.encode(t));
    new DataView(o.buffer).setUint32(4, d.length, true);
    o.set(d, 8);
    return o;
  };
  const cs = [];
  let p = 12;
  while (p + 8 <= u.length) {
    const t = str(u, p, p + 4),
      l = new DataView(u.buffer, u.byteOffset + p + 4, 4).getUint32(0, true);
    cs.push([t, u.subarray(p + 8, p + 8 + l)]);
    p += 8 + l + (l & 1);
  }
  let x = cs[0][0] === 'VP8X' ? cs.shift()[1].slice() : null;
  if (!x) {
    const [t, d] = cs[0];
    let w,
      h,
      a = cs.some(c => c[0] === 'ALPH');
    if (t === 'VP8L') {
      const b = d[1] | (d[2] << 8) | (d[3] << 16) | (d[4] << 24);
      w = (b & 16383) + 1;
      h = ((b >> 14) & 16383) + 1;
      a = ((b >>> 28) & 1) === 1;
    } else {
      w = (d[6] | (d[7] << 8)) & 16383;
      h = (d[8] | (d[9] << 8)) & 16383;
    }
    x = new Uint8Array(10);
    x[0] = a ? 16 : 0;
    const v = w - 1,
      k = h - 1;
    x[4] = v & 255;
    x[5] = (v >> 8) & 255;
    x[6] = v >> 16;
    x[7] = k & 255;
    x[8] = (k >> 8) & 255;
    x[9] = k >> 16;
  }
  if (icc) x[0] |= 32;
  if (tiff) x[0] |= 8;
  const out = [ch('VP8X', x)];
  if (icc) out.push(ch('ICCP', icc));
  for (const [t, d] of cs) if (t !== 'ICCP' && t !== 'EXIF') out.push(ch(t, d));
  if (tiff) out.push(ch('EXIF', tiff));
  const body = cat(out),
    r = new Uint8Array(12 + body.length);
  r.set(E.encode('RIFF'));
  new DataView(r.buffer).setUint32(4, 4 + body.length, true);
  r.set(E.encode('WEBP'), 8);
  r.set(body, 12);
  return r;
}

export {isSrgb, readMeta, noGpsInPlace, jpegMeta, exifOf, orientOf, orientTiff, pngIcc, pngClean, webpAdd};
