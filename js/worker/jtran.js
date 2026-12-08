// JPEG без потери пикселей: заново строим оптимальные таблицы Хаффмана (как jpegtran -optimize).
// Коэффициенты не декодируются и не меняются: читаем «символ + дополнительные биты» и пишем их же с новыми кодами.
// Поддержан обычный (baseline) JPEG с одним проходом, 8 бит, в том числе с restart-маркерами.
// Всё остальное (прогрессивный, арифметическое кодирование, несколько проходов) → null, файл остаётся как есть.

const RST = 1 << 26;

function buildLut(counts, syms) {
  const lut = new Uint16Array(65536);
  let code = 0,
    k = 0;
  for (let l = 1; l <= 16; l++) {
    for (let i = 0; i < counts[l - 1]; i++) {
      const start = code << (16 - l),
        end = start + (1 << (16 - l));
      if (end > 65536) return null;
      lut.fill((l << 8) | syms[k++], start, end);
      code++;
    }
    code <<= 1;
  }
  return lut;
}

// Оптимальные длины кодов (Annex K.2 стандарта JPEG), не длиннее 16 бит.
function optimalTable(freqIn) {
  const freq = Int32Array.from(freqIn),
    size = new Int32Array(257),
    others = new Int32Array(257).fill(-1);
  freq[256] = 1;
  for (;;) {
    let c1 = -1,
      v = 1e9;
    for (let i = 0; i <= 256; i++) if (freq[i] && freq[i] <= v) (v = freq[i]), (c1 = i);
    let c2 = -1;
    v = 1e9;
    for (let i = 0; i <= 256; i++) if (freq[i] && freq[i] <= v && i !== c1) (v = freq[i]), (c2 = i);
    if (c2 < 0) break;
    freq[c1] += freq[c2];
    freq[c2] = 0;
    size[c1]++;
    while (others[c1] >= 0) (c1 = others[c1]), size[c1]++;
    others[c1] = c2;
    size[c2]++;
    while (others[c2] >= 0) (c2 = others[c2]), size[c2]++;
  }
  const bits = new Int32Array(40);
  for (let i = 0; i <= 256; i++) if (size[i]) bits[size[i]]++;
  for (let i = 39; i > 16; i--)
    while (bits[i] > 0) {
      let j = i - 2;
      while (bits[j] === 0) j--;
      bits[i] -= 2;
      bits[i - 1]++;
      bits[j + 1] += 2;
      bits[j]--;
    }
  let i = 16;
  while (bits[i] === 0) i--;
  bits[i]--;
  const syms = [];
  for (let l = 1; l < 40; l++) for (let s = 0; s < 256; s++) if (size[s] === l) syms.push(s);
  const code = new Int32Array(256),
    len = new Uint8Array(256);
  let c = 0,
    k = 0;
  for (let l = 1; l <= 16; l++) {
    for (let n = 0; n < bits[l]; n++) {
      code[syms[k]] = c++;
      len[syms[k]] = l;
      k++;
    }
    c <<= 1;
  }
  return {counts: Array.from(bits.subarray(1, 17)), syms, code, len};
}

function jtran(u, keepAll) {
  try {
    return transcode(u, keepAll);
  } catch {
    return null;
  }
}

function transcode(u, keepAll) {
  if (u[0] !== 255 || u[1] !== 0xd8) return null;
  const luts = new Array(8).fill(null),
    segs = [];
  let p = 2,
    sof = null,
    sos = null,
    ri = 0;
  while (p + 4 <= u.length) {
    if (u[p] !== 255) return null;
    const m = u[p + 1];
    if (m === 255) {
      p++;
      continue;
    }
    if (m === 0xd9 || m === 0xd8 || m === 1 || (m >= 0xd0 && m <= 0xd7)) return null;
    const L = (u[p + 2] << 8) | u[p + 3],
      seg = u.subarray(p, p + 2 + L);
    if (L < 2 || p + 2 + L > u.length) return null;
    if (m === 0xda) {
      sos = {seg, at: p + 2 + L};
      break;
    }
    if (m === 0xc0 || m === 0xc1) {
      if (sof) return null;
      sof = {P: u[p + 4], Y: (u[p + 5] << 8) | u[p + 6], X: (u[p + 7] << 8) | u[p + 8], n: u[p + 9], c: []};
      for (let i = 0; i < sof.n; i++)
        sof.c.push({id: u[p + 10 + i * 3], h: u[p + 11 + i * 3] >> 4, v: u[p + 11 + i * 3] & 15});
      segs.push(seg);
    } else if (m >= 0xc2 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return null;
    else if (m === 0xc4) {
      let q = p + 4;
      while (q < p + 2 + L) {
        const tc = u[q] >> 4,
          th = u[q] & 15;
        if (tc > 1 || th > 3) return null;
        const counts = u.subarray(q + 1, q + 17);
        let n = 0;
        for (const x of counts) n += x;
        const lut = buildLut(counts, u.subarray(q + 17, q + 17 + n));
        if (!lut) return null;
        luts[tc * 4 + th] = lut;
        q += 17 + n;
      }
    } else if (m === 0xdd) {
      ri = (u[p + 4] << 8) | u[p + 5];
      segs.push(seg);
    } else if ((m >= 0xe0 && m <= 0xef) || m === 0xfe) {
      const jfif = m === 0xe0 && p === 2 && String.fromCharCode(...u.subarray(p + 4, p + 8)) === 'JFIF',
        adobe = m === 0xee && String.fromCharCode(...u.subarray(p + 4, p + 9)) === 'Adobe';
      if (keepAll || jfif || adobe) segs.push(seg);
    } else segs.push(seg);
    p += 2 + L;
  }
  if (!sof || !sos || sof.P !== 8 || !sof.X || !sof.Y) return null;
  const S = sos.seg,
    ns = S[4];
  if (ns !== sof.n || S[5 + ns * 2] !== 0 || S[6 + ns * 2] !== 63 || S[7 + ns * 2] !== 0) return null;
  const plan = [];
  let hm = 1,
    vm = 1;
  for (const c of sof.c) (hm = Math.max(hm, c.h)), (vm = Math.max(vm, c.v));
  for (let i = 0; i < ns; i++) {
    const c = sof.c.find(x => x.id === S[5 + i * 2]);
    if (!c) return null;
    const td = S[6 + i * 2] >> 4,
      ta = S[6 + i * 2] & 15;
    if (td > 3 || ta > 3 || !luts[td] || !luts[4 + ta]) return null;
    for (let b = 0, n = ns === 1 ? 1 : c.h * c.v; b < n; b++) plan.push([td, 4 + ta]);
  }
  const mcus =
    ns === 1
      ? Math.ceil(sof.X / 8) * Math.ceil(sof.Y / 8)
      : Math.ceil(sof.X / (8 * hm)) * Math.ceil(sof.Y / (8 * vm));

  // --- чтение потока Хаффмана ---
  let tk = new Uint32Array(1 << 20),
    nt = 0;
  const freq = Array.from({length: 8}, () => new Int32Array(257)),
    push = v => {
      if (nt === tk.length) {
        const g = new Uint32Array(tk.length * 2);
        g.set(tk);
        tk = g;
      }
      tk[nt++] = v;
    };
  let pos = sos.at,
    buf = 0,
    cnt = 0,
    marker = false,
    over = 0;
  const fill = () => {
    while (cnt <= 24) {
      let b = 0;
      if (marker || pos >= u.length) over++;
      else {
        b = u[pos];
        if (b === 255) {
          if (u[pos + 1] === 0) pos += 2;
          else (marker = true), (b = 0), over++;
        } else pos++;
      }
      buf = ((buf << 8) | b) >>> 0;
      cnt += 8;
    }
  };
  const sym = t => {
    fill();
    const e = luts[t][(buf >>> (cnt - 16)) & 65535];
    if (!e) throw 0;
    cnt -= e >> 8;
    return e & 255;
  };
  const bitsOf = s => {
    if (!s) return 0;
    fill();
    const v = (buf >>> (cnt - s)) & ((1 << s) - 1);
    cnt -= s;
    return v;
  };
  const used = () => {
    if (over * 8 > cnt) throw 0; // читали за пределами данных
  };
  for (let mcu = 0; mcu < mcus; mcu++) {
    if (ri && mcu > 0 && mcu % ri === 0) {
      used();
      buf = cnt = over = 0;
      marker = false;
      while (pos + 1 < u.length && !(u[pos] === 255 && u[pos + 1] >= 0xd0 && u[pos + 1] <= 0xd7)) pos++;
      if (pos + 1 >= u.length) return null;
      pos += 2;
      push(RST);
    }
    for (const [dc, ac] of plan) {
      let s = sym(dc);
      if (s > 11) throw 0;
      push((dc << 23) | (s << 15) | (s << 11) | bitsOf(s));
      freq[dc][s]++;
      for (let k = 1; k < 64; ) {
        const rs = sym(ac),
          r = rs >> 4;
        s = rs & 15;
        if (s > 10) throw 0;
        push((ac << 23) | (rs << 15) | (s << 11) | bitsOf(s));
        freq[ac][rs]++;
        if (!s) {
          if (r === 15) {
            k += 16;
            continue;
          }
          break;
        }
        k += r + 1;
        if (k > 64) throw 0;
      }
    }
  }
  used();
  let i = pos;
  while (i + 1 < u.length && !(u[i] === 255 && u[i + 1] !== 0 && u[i + 1] !== 255 && !(u[i + 1] >= 0xd0 && u[i + 1] <= 0xd7))) i++;
  if (i + 1 >= u.length || u[i + 1] !== 0xd9 || u.length - (i + 2) > 16) return null;

  // --- новые таблицы и запись ---
  const tabs = freq.map(f => (f.some(x => x) ? optimalTable(f) : null)),
    dht = [];
  tabs.forEach((t, id) => {
    if (!t) return;
    const h = [255, 0xc4, 0, 19 + t.syms.length, ((id >> 2) << 4) | (id & 3), ...t.counts, ...t.syms];
    dht.push(Uint8Array.from(h));
  });
  let out = new Uint8Array(u.length + 4096),
    n = 0;
  const ensure = k => {
    if (n + k > out.length) {
      const g = new Uint8Array(Math.max(out.length * 2, n + k));
      g.set(out.subarray(0, n));
      out = g;
    }
  };
  const raw = a => {
    ensure(a.length);
    out.set(a, n);
    n += a.length;
  };
  raw([255, 0xd8]);
  for (const s of segs) raw(s);
  for (const s of dht) raw(s);
  raw(S);
  let acc = 0,
    na = 0,
    rst = 0;
  const put = (code, len) => {
    if (!len) return;
    acc = ((acc << len) | code) >>> 0;
    na += len;
    ensure(8);
    while (na >= 8) {
      const b = (acc >>> (na - 8)) & 255;
      out[n++] = b;
      if (b === 255) out[n++] = 0;
      na -= 8;
    }
    acc &= (1 << na) - 1;
  };
  for (let j = 0; j < nt; j++) {
    const v = tk[j];
    if (v === RST) {
      if (na) put((1 << (8 - na)) - 1, 8 - na);
      raw([255, 0xd0 + (rst++ & 7)]);
      continue;
    }
    const t = tabs[(v >>> 23) & 7],
      s = (v >>> 15) & 255,
      nb = (v >>> 11) & 15;
    put(t.code[s], t.len[s]);
    put(v & 2047, nb);
  }
  if (na) put((1 << (8 - na)) - 1, 8 - na);
  raw([255, 0xd9]);
  return out.slice(0, n);
}

export {jtran};
