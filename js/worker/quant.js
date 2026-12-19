// Квантизация палитры для PNG (median cut + дизеринг Флойда–Стейнберга).
function quant(img, n) {
  const {width: w, height: h, data: d} = img,
    B = 1 << 19,
    cnt = new Uint32Array(B),
    sum = new Float64Array(B * 4);
  const key = (r, g, b, a) => (r >> 3) | ((g >> 3) << 5) | ((b >> 3) << 10) | ((a >> 4) << 15);
  for (let i = 0; i < d.length; i += 4) {
    const k = key(d[i], d[i + 1], d[i + 2], d[i + 3]);
    cnt[k]++;
    sum[k * 4] += d[i];
    sum[k * 4 + 1] += d[i + 1];
    sum[k * 4 + 2] += d[i + 2];
    sum[k * 4 + 3] += d[i + 3];
  }
  const ks = [];
  for (let k = 0; k < B; k++) if (cnt[k]) ks.push(k);
  const info = b => {
    const mn = [255, 255, 255, 255],
      mx = [0, 0, 0, 0];
    let t = 0;
    for (const k of b) {
      const c = cnt[k];
      t += c;
      for (let j = 0; j < 4; j++) {
        const v = sum[k * 4 + j] / c;
        if (v < mn[j]) mn[j] = v;
        if (v > mx[j]) mx[j] = v;
      }
    }
    let ch = 0,
      r = 0;
    for (let j = 0; j < 4; j++)
      if (mx[j] - mn[j] > r) {
        r = mx[j] - mn[j];
        ch = j;
      }
    return {b, ch, s: b.length > 1 ? r * Math.sqrt(t) : 0, t};
  };
  const bx = [info(ks)];
  while (bx.length < n) {
    let bi = -1,
      bs = 0;
    bx.forEach((x, i) => {
      if (x.s > bs) {
        bs = x.s;
        bi = i;
      }
    });
    if (bi < 0) break;
    const x = bx[bi],
      c = x.ch;
    x.b.sort((p, q) => sum[p * 4 + c] / cnt[p] - sum[q * 4 + c] / cnt[q]);
    let acc = 0,
      m = 0;
    // правая половина не должна быть пустой: фон (почти белый) бывает больше половины пикселей
    for (; m < x.b.length - 2; m++) {
      acc += cnt[x.b[m]];
      if (acc >= x.t / 2) break;
    }
    bx.splice(bi, 1, info(x.b.slice(0, m + 1)), info(x.b.slice(m + 1)));
  }
  const pal = bx.map(x => {
    let r = 0,
      g = 0,
      b = 0,
      a = 0,
      t = 0;
    for (const k of x.b) {
      r += sum[k * 4];
      g += sum[k * 4 + 1];
      b += sum[k * 4 + 2];
      a += sum[k * 4 + 3];
      t += cnt[k];
    }
    return [r / t, g / t, b / t, a / t];
  });
  const map = new Int16Array(B).fill(-1),
    near = (r, g, b, a) => {
      let bi = 0,
        bd = 1e18;
      for (let i = 0; i < pal.length; i++) {
        const p = pal[i],
          e = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2 + (p[3] - a) ** 2 * 2;
        if (e < bd) {
          bd = e;
          bi = i;
        }
      }
      return bi;
    };
  const o = new ImageData(w, h),
    od = o.data;
  let e0 = new Float32Array((w + 2) * 3),
    e1 = new Float32Array((w + 2) * 3);
  for (let y = 0; y < h; y++) {
    e1.fill(0);
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4,
        j = (x + 1) * 3;
      const r = Math.max(0, Math.min(255, d[i] + e0[j])),
        g = Math.max(0, Math.min(255, d[i + 1] + e0[j + 1])),
        b = Math.max(0, Math.min(255, d[i + 2] + e0[j + 2])),
        a = d[i + 3];
      const k = key(r | 0, g | 0, b | 0, a);
      let pi = map[k];
      if (pi < 0)
        pi = map[k] = near(
          (k & 31) * 8 + 4,
          ((k >> 5) & 31) * 8 + 4,
          ((k >> 10) & 31) * 8 + 4,
          ((k >> 15) & 15) * 16 + 8,
        );
      const p = pal[pi];
      od[i] = p[0];
      od[i + 1] = p[1];
      od[i + 2] = p[2];
      od[i + 3] = Math.round(p[3]);
      const er = (r - od[i]) * 0.85,
        eg = (g - od[i + 1]) * 0.85,
        eb = (b - od[i + 2]) * 0.85;
      e0[j + 3] += (er * 7) / 16;
      e0[j + 4] += (eg * 7) / 16;
      e0[j + 5] += (eb * 7) / 16;
      e1[j - 3] += (er * 3) / 16;
      e1[j - 2] += (eg * 3) / 16;
      e1[j - 1] += (eb * 3) / 16;
      e1[j] += (er * 5) / 16;
      e1[j + 1] += (eg * 5) / 16;
      e1[j + 2] += (eb * 5) / 16;
      e1[j + 3] += er / 16;
      e1[j + 4] += eg / 16;
      e1[j + 5] += eb / 16;
    }
    const t = e0;
    e0 = e1;
    e1 = t;
  }
  return o;
}

export {quant};
