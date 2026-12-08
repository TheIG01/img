// Общие помощники воркера: пути к кодекам, ленивая загрузка, работа с байтами.
const V = f => new URL('../../vendor/' + f, import.meta.url).href;
const lf = {locateFile: f => V(f)};
const L = {},
  R = {};
const lib = n => L[n] || (L[n] = import(V(n + '.js')));
const once = (k, f) => R[k] || (R[k] = f());
const THR = 0.985,
  THS = 0.99,
  DS = 1024,
  E = new TextEncoder();
const MIME = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};
const AUTO = {
  jpeg: 'jpeg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
  heic: 'jpeg',
  gif: 'png',
  bmp: 'png',
  tiff: 'png',
};
const ab = u =>
  u.byteOffset === 0 && u.byteLength === u.buffer.byteLength
    ? u.buffer
    : u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
const cat = a => {
  let n = 0;
  for (const x of a) n += x.length;
  const o = new Uint8Array(n);
  let p = 0;
  for (const x of a) {
    o.set(x, p);
    p += x.length;
  }
  return o;
};
const be = (u, o) => ((u[o] << 24) | (u[o + 1] << 16) | (u[o + 2] << 8) | u[o + 3]) >>> 0;
const str = (u, a, b) => String.fromCharCode(...u.subarray(a, b));
const keep = (u, k, note) => ({u8: u, ext: k === 'jpeg' ? 'jpg' : k, identical: true, kept: true, note});

export {V, lf, lib, once, THR, THS, DS, E, MIME, AUTO, ab, cat, be, str, keep};
