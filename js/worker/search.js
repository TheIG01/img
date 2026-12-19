// Поиск наименьшего качества, при котором SSIM остаётся выше порога.
import {THR, DS} from './util.js';
import {ssim, luma, chroma} from './pixels.js';

let TH = THR, // порог быстрой проверки
  TF = THR; // порог итоговой проверки на полном размере
const setTH = (v, f = v) => {
  TH = v;
  TF = f;
};
// Большие картинки (длинные скриншоты страниц) проверяем не уменьшенной копией, где текст не виден,
// а набором полос в полном разрешении по всей высоте. Полосы — подмассивы без копирования.
const SH = 64,
  BUD = 3e6;
const stripsOf = (w, h) => {
  if (w * h <= 3.2e6 || h < SH * 2) return null;
  const n = Math.max(2, Math.min(Math.floor(h / SH), Math.round(BUD / (w * SH)))),
    ys = [];
  for (let i = 0; i < n; i++) ys.push(Math.min(h - SH, Math.floor(((i + 0.5) * h) / n / 8) * 8));
  return ys;
};
const strip = (l, w, h, H, y, sh) => {
  const r = h / H,
    cy = Math.floor(y * r),
    ch = Math.max(8, Math.floor(sh * r));
  return {d: l.subarray(cy * w, (cy + ch) * w), w, h: ch};
};
// быстрый поиск качества: SSIM на уменьшенной яркостной копии, затем проверка на полном размере
const dc = new WeakMap(),
  dn = (l, w, h) => {
    let r = dc.get(l);
    if (!r) {
      const f = Math.ceil(Math.max(w, h) / DS);
      if (f < 2) r = {d: l, w, h};
      else {
        const nw = Math.floor(w / f),
          nh = Math.floor(h / f),
          o = new Uint8Array(nw * nh),
          n = f * f;
        for (let y = 0; y < nh; y++)
          for (let x = 0; x < nw; x++) {
            let s = 0;
            for (let j = 0; j < f; j++) {
              let i = (y * f + j) * w + x * f;
              for (let k = 0; k < f; k++) s += l[i++];
            }
            o[y * nw + x] = s / n;
          }
        r = {d: o, w: nw, h: nh};
      }
      dc.set(l, r);
    }
    return r;
  };
// Допуск по цвету: цвет может быть хуже яркости не более чем на CD.
// По замерам на tests/ при пороге яркости 0.985 SSIM цвета обычно ≥ 0.99, так что у обычных
// фото решает яркость, а цвет начинает ограничивать сжатие только когда он портится сильнее.
const CD = 0.012;
const score = (ref, img, W, H, small) => {
  const y = luma(img.data),
    c = chroma(img),
    ys = small ? stripsOf(W, H) : null;
  if (ys) {
    // среднее по полосам; худшая полоса тянет оценку вниз, чтобы пострадавший кусок страницы не потерялся
    let sy = 0,
      sc = 0,
      mn = 1;
    for (const t of ys) {
      const s = ssim(ref.y.subarray(t * W, (t + SH) * W), y.subarray(t * W, (t + SH) * W), W, SH);
      sy += s;
      mn = Math.min(mn, s);
      let m = 1;
      for (const k of ['cb', 'cr']) {
        const a = strip(ref.c[k], ref.c.w, ref.c.h, H, t, SH),
          b = strip(c[k], c.w, c.h, H, t, SH);
        m = Math.min(m, ssim(a.d, b.d, a.w, a.h));
      }
      sc += m;
    }
    sy = (sy / ys.length + mn) / 2;
    return Math.min(sy, sc / ys.length + CD);
  }
  const pick = (l, w, h) => (small ? dn(l, w, h) : {d: l, w, h}),
    ya = pick(ref.y, W, H),
    yb = pick(y, W, H),
    sy = ssim(ya.d, yb.d, ya.w, ya.h);
  let sc = 1;
  for (const k of ['cb', 'cr']) {
    const a = pick(ref.c[k], ref.c.w, ref.c.h),
      b = pick(c[k], c.w, c.h);
    sc = Math.min(sc, ssim(a.d, b.d, a.w, a.h));
  }
  return Math.min(sy, sc + CD);
};
// ref — результат refOf(); dl — функция, возвращающая декодированное изображение (ImageData)
const Q = (ref, u8, dl, W, H) => ({
  u8,
  big: !!stripsOf(W, H),
  ss: async () => score(ref, await dl(), W, H, true),
  fs: async () => score(ref, await dl(), W, H, false),
});
async function search(lo, hi, enc, goal, g, st, cap = 0, floor = lo) {
  const c = new Map(),
    get = async q => {
      if (!c.has(q)) c.set(q, await enc(q));
      return c.get(q);
    };
  const ok = async q => {
    const r = await get(q);
    if (r.s == null) r.s = await r.ss();
    return r.s >= TH;
  };
  let a = lo,
    b = hi;
  if (g > lo && g < hi) {
    if (await ok(g)) b = g;
    else a = g;
  }
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (await ok(m)) b = m;
    else a = m;
  }
  let q = b;
  for (let t = 0; t < 5 && q < hi; t++) {
    const r = await get(q);
    if (r.f == null) r.f = TH === TF && r.s != null && !r.big ? r.s : await r.fs();
    if (r.f >= TF) break;
    q = Math.min(hi, q + st);
  }
  if (goal && (await get(q)).u8.length <= goal) {
    let a2 = q,
      h = hi;
    if ((await get(h)).u8.length <= goal) a2 = h;
    else
      while (h - a2 > 1) {
        const m = (a2 + h) >> 1;
        if ((await get(m)).u8.length <= goal) a2 = m;
        else h = m;
      }
    q = a2;
  }
  // жёсткий потолок размера: качество снижается, пока файл не поместится
  if (cap && (await get(q)).u8.length > cap) {
    if ((await get(floor)).u8.length > cap) q = floor;
    else {
      let a2 = floor,
        h = q;
      while (h - a2 > 1) {
        const m = (a2 + h) >> 1;
        if ((await get(m)).u8.length <= cap) a2 = m;
        else h = m;
      }
      q = a2;
    }
  }
  return {u8: (await get(q)).u8, q};
}

// Образец для быстрого подбора параметров: полосы большой картинки, сложенные в одну (null — картинка небольшая).
const sampleOf = img => {
  const W = img.width,
    ys = stripsOf(W, img.height);
  if (!ys) return null;
  const o = new ImageData(W, ys.length * SH);
  ys.forEach((y, i) => o.data.set(img.data.subarray(y * W * 4, (y + SH) * W * 4), i * SH * W * 4));
  return o;
};

export {search, Q, setTH, sampleOf};
