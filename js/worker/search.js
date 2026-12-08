// Поиск наименьшего качества, при котором SSIM остаётся выше порога.
import {THR, DS} from './util.js';
import {ssim, luma, chroma} from './pixels.js';

let TH = THR; // текущий порог (для больших фото выше)
const setTH = v => {
  TH = v;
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
    pick = (l, w, h) => (small ? dn(l, w, h) : {d: l, w, h}),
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
  for (let t = 0; t < 3 && q < hi; t++) {
    const r = await get(q);
    if (r.f == null) r.f = TH === THR && r.s != null ? r.s : await r.fs();
    if (r.f >= THR) break;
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

export {search, Q, setTH};
