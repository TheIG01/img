// Работа с пикселями: декодирование любого формата, альфа, яркость, SSIM, точное сравнение.
import {lib, ab} from './util.js';
import {jd, wd, ad} from './codecs.js';
import {imageSize, jpegComps} from './dims.js';

// Быстрое чтение крупного JPEG средствами браузера (в несколько раз быстрее WASM).
// Только когда это безопасно: обычный цветной/серый JPEG (не CMYK), без своего цветового профиля
// (браузер не должен ничего пересчитывать), поворот не применяем — его делает fixOrient.
// При любой неудаче или несовпадении размеров вернёт null, и работает прежний декодер.
const NATIVE_MP = 6;
async function nativeJpeg(u) {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') return null;
  const s = imageSize(u, 'jpeg'),
    c = jpegComps(u);
  if (!s || s[0] * s[1] < NATIVE_MP * 1e6 || (c !== 1 && c !== 3)) return null;
  try {
    const bm = await createImageBitmap(new Blob([u], {type: 'image/jpeg'}), {
      imageOrientation: 'none',
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
    });
    if (bm.width !== s[0] || bm.height !== s[1]) {
      bm.close();
      return null;
    }
    const cv = new OffscreenCanvas(bm.width, bm.height),
      x = cv.getContext('2d', {willReadFrequently: true});
    x.drawImage(bm, 0, 0);
    const r = x.getImageData(0, 0, bm.width, bm.height);
    bm.close();
    return r;
  } catch {
    return null;
  }
}

async function decodeAny(u, k, fast) {
  if (k === 'jpeg' && fast) {
    const n = await nativeJpeg(u);
    if (n) return n;
  }
  if (k === 'png') return (await lib('png')).decode(ab(u));
  if (k === 'jpeg') return jd(ab(u));
  if (k === 'webp') return wd(ab(u));
  if (k === 'avif') return ad(ab(u));
  if (k === 'heic') {
    const l = await (await lib('heic')).default,
      im = new l.HeifDecoder().decode(u);
    if (!im || !im.length) throw new Error('Не удалось прочитать HEIC');
    const h = im[0],
      o = new ImageData(h.get_width(), h.get_height());
    await new Promise((a, b) => h.display(o, r => (r ? a() : b(new Error('Не удалось прочитать HEIC')))));
    return o;
  }
  if (k === 'tiff') {
    const U = (await lib('utif')).default,
      b = ab(u),
      f = U.decode(b);
    if (!f.length) throw new Error('Не удалось прочитать TIFF');
    U.decodeImage(b, f[0]);
    const p = U.toRGBA8(f[0]);
    return new ImageData(new Uint8ClampedArray(p.buffer, p.byteOffset, p.length), f[0].width, f[0].height);
  }
  const bm = await createImageBitmap(new Blob([u])),
    c = new OffscreenCanvas(bm.width, bm.height),
    x = c.getContext('2d', {willReadFrequently: true});
  x.drawImage(bm, 0, 0);
  const r = x.getImageData(0, 0, bm.width, bm.height);
  bm.close();
  return r;
}
// Тип картинки: «графика» (скриншот, схема, логотип: мало цветов или много одинаковых соседних пикселей)
// или «фото». Считаем по сетке из ~65 тыс. точек, чтобы было быстро на больших файлах.
function classify(img) {
  const {width: w, height: h, data: d} = img,
    step = Math.max(1, Math.floor(Math.sqrt((w * h) / 65536))),
    seen = new Set();
  let pairs = 0,
    eq = 0;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x + 1 < w; x += step) {
      const i = (y * w + x) * 4,
        j = i + 4,
        a = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      if (seen.size < 5000) seen.add(a);
      pairs++;
      if (d[i] === d[j] && d[i + 1] === d[j + 1] && d[i + 2] === d[j + 2]) eq++;
    }
  }
  const flatShare = pairs ? eq / pairs : 0;
  return {graphic: seen.size <= 1500 || flatShare > 0.55, colors: seen.size, flatShare};
}
const hasAlpha = d => {
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true;
  return false;
};
function flat(i) {
  const o = new ImageData(i.width, i.height),
    s = i.data,
    d = o.data;
  for (let j = 0; j < s.length; j += 4) {
    const a = s[j + 3];
    d[j] = (s[j] * a + 255 * (255 - a)) / 255;
    d[j + 1] = (s[j + 1] * a + 255 * (255 - a)) / 255;
    d[j + 2] = (s[j + 2] * a + 255 * (255 - a)) / 255;
    d[j + 3] = 255;
  }
  return o;
}
const luma = d => {
  const n = d.length >> 2,
    o = new Uint8Array(n);
  for (let i = 0, j = 0; j < n; i += 4, j++) o[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  return o;
};
// Цвет: Cb и Cr, усреднённые по 2×2 (как в JPEG/AVIF 4:2:0), чтобы метрика была в 4 раза дешевле.
function chroma(img) {
  const w = img.width >> 1,
    h = img.height >> 1,
    W = img.width,
    d = img.data,
    cb = new Uint8Array(w * h),
    cr = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let r = 0,
        g = 0,
        b = 0;
      for (let j = 0; j < 2; j++) {
        let i = ((2 * y + j) * W + 2 * x) * 4;
        for (let k = 0; k < 2; k++, i += 4) {
          r += d[i];
          g += d[i + 1];
          b += d[i + 2];
        }
      }
      r /= 4;
      g /= 4;
      b /= 4;
      const o = y * w + x;
      cb[o] = Math.max(0, Math.min(255, 128 - 0.168736 * r - 0.331264 * g + 0.5 * b));
      cr[o] = Math.max(0, Math.min(255, 128 + 0.5 * r - 0.418688 * g - 0.081312 * b));
    }
  return {cb, cr, w, h};
}
// Эталон для сравнения: яркость и цвет изображения.
const refOf = img => ({y: luma(img.data), c: chroma(img)});
function ssim(a, b, w, h) {
  if (a.length !== b.length) return 0;
  const C1 = 6.5025,
    C2 = 58.5225;
  let s = 0,
    n = 0;
  for (let y = 0; y + 8 <= h; y += 4)
    for (let x = 0; x + 8 <= w; x += 4) {
      let sa = 0,
        sb = 0,
        aa = 0,
        bb = 0,
        ab = 0;
      for (let j = 0; j < 8; j++) {
        let i = (y + j) * w + x;
        for (let k = 0; k < 8; k++, i++) {
          const p = a[i],
            q = b[i];
          sa += p;
          sb += q;
          aa += p * p;
          bb += q * q;
          ab += p * q;
        }
      }
      const ma = sa / 64,
        mb = sb / 64;
      s +=
        ((2 * ma * mb + C1) * (2 * (ab / 64 - ma * mb) + C2)) /
        ((ma * ma + mb * mb + C1) * (aa / 64 - ma * ma + bb / 64 - mb * mb + C2));
      n++;
    }
  return n ? s / n : 1;
}
const same = (a, b) => {
  if (!b || a.width !== b.width || a.height !== b.height) return false;
  const x = new Uint32Array(a.data.buffer, a.data.byteOffset, a.data.length >> 2),
    y = new Uint32Array(b.data.buffer, b.data.byteOffset, b.data.length >> 2);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};

export {classify, decodeAny, hasAlpha, flat, luma, chroma, refOf, ssim, same};
