// Размер картинки по заголовку файла (без декодирования) и проверка, что устройство его осилит.
import {be, str} from './util.js';

const le16 = (u, o) => u[o] | (u[o + 1] << 8);
const le32 = (u, o) => (u[o] | (u[o + 1] << 8) | (u[o + 2] << 16) | (u[o + 3] << 24)) >>> 0;

function jpegSize(u) {
  let p = 2;
  while (p + 9 < u.length) {
    if (u[p] !== 255) {
      p++;
      continue;
    }
    const m = u[p + 1];
    if (m === 255) {
      p++;
      continue;
    }
    if (m === 0xd8 || m === 1 || (m >= 0xd0 && m <= 0xd7)) {
      p += 2;
      continue;
    }
    const len = (u[p + 2] << 8) | u[p + 3];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)
      return [(u[p + 7] << 8) | u[p + 8], (u[p + 5] << 8) | u[p + 6]];
    p += 2 + len;
  }
  return null;
}

// Число компонентов цвета в JPEG (1 — серый, 3 — обычный, 4 — CMYK).
function jpegComps(u) {
  let p = 2;
  while (p + 9 < u.length) {
    if (u[p] !== 255) {
      p++;
      continue;
    }
    const m = u[p + 1];
    if (m === 255) {
      p++;
      continue;
    }
    if (m === 0xd8 || m === 1 || (m >= 0xd0 && m <= 0xd7)) {
      p += 2;
      continue;
    }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return u[p + 9];
    p += 2 + ((u[p + 2] << 8) | u[p + 3]);
  }
  return 0;
}

function webpSize(u) {
  const t = str(u, 12, 16);
  if (t === 'VP8X') return [(u[24] | (u[25] << 8) | (u[26] << 16)) + 1, (u[27] | (u[28] << 8) | (u[29] << 16)) + 1];
  if (t === 'VP8L') {
    const b = le32(u, 21);
    return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1];
  }
  if (t === 'VP8 ') return [le16(u, 26) & 0x3fff, le16(u, 28) & 0x3fff];
  return null;
}

// HEIC/AVIF: самый большой блок ispe (размер изображения).
function isoSize(u) {
  let w = 0,
    h = 0;
  const end = Math.min(u.length - 16, 1 << 20);
  for (let i = 4; i < end; i++) {
    if (u[i] === 0x69 && u[i + 1] === 0x73 && u[i + 2] === 0x70 && u[i + 3] === 0x65) {
      const a = be(u, i + 8),
        b = be(u, i + 12);
      if (a * b > w * h) {
        w = a;
        h = b;
      }
    }
  }
  return w ? [w, h] : null;
}

function tiffSize(u) {
  const L = u[0] === 73,
    r16 = o => (L ? le16(u, o) : (u[o] << 8) | u[o + 1]),
    r32 = o => (L ? le32(u, o) : be(u, o));
  const ifd = r32(4);
  if (!ifd || ifd + 2 > u.length) return null;
  let w = 0,
    h = 0;
  for (let i = 0, n = r16(ifd); i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > u.length) break;
    const tag = r16(e),
      v = r16(e + 2) === 3 ? r16(e + 8) : r32(e + 8);
    if (tag === 256) w = v;
    if (tag === 257) h = v;
  }
  return w && h ? [w, h] : null;
}

function imageSize(u, kind) {
  try {
    if (kind === 'jpeg') return jpegSize(u);
    if (kind === 'png') return [be(u, 16), be(u, 20)];
    if (kind === 'gif') return [le16(u, 6), le16(u, 8)];
    if (kind === 'webp') return webpSize(u);
    if (kind === 'bmp') return [le32(u, 18), Math.abs(le32(u, 22) | 0)];
    if (kind === 'avif' || kind === 'heic') return isoSize(u);
    if (kind === 'tiff') return tiffSize(u);
  } catch {}
  return null;
}

// Предел в мегапикселях. Декодированная картинка занимает 4 байта на пиксель, и в работе нужны ещё копии.
// Safari на iPhone убивает страницу при нехватке памяти без ошибки, поэтому проверяем заранее.
const ios =
  /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const mob = ios || /Android/i.test(navigator.userAgent);
const DM = navigator.deviceMemory || (mob ? 2 : 4);
const LIMIT_MP = ios ? 50 : mob ? (DM <= 2 ? 50 : 100) : 200;

function checkSize(u, kind) {
  const s = imageSize(u, kind);
  if (!s) return;
  const mp = (s[0] * s[1]) / 1e6;
  if (mp > LIMIT_MP)
    throw new Error(
      `Слишком большое изображение (${Math.round(mp)} МП) для этого устройства. Уменьшите его на компьютере или попробуйте там.`,
    );
}

export {imageSize, checkSize, jpegComps, LIMIT_MP};
