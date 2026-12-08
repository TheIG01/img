// Обёртки над кодеками из vendor/ (JPEG, WebP, AVIF, PNG-оптимизатор, ресайз).
import {V, lf, lib, once} from './util.js';
const jd = async b => {
  const m = await lib('jpeg');
  await once('jd', () => m.initDec(lf));
  return m.decode(b, {preserveOrientation: true});
};
const je = async (i, o) => {
  const m = await lib('jpeg');
  await once('je', () => m.initEnc(lf));
  return new Uint8Array(await m.encode(i, o));
};
const wd = async b => {
  const m = await lib('webp');
  await once('wd', () => m.initDec(lf));
  return m.decode(b);
};
const we = async (i, o) => {
  const m = await lib('webp');
  await once('we', () => m.initEnc(lf));
  return new Uint8Array(await m.encode(i, o));
};
const ad = async b => {
  const m = await lib('avif');
  await once('ad', () => m.initDec(lf));
  const r = await m.decode(b);
  if (!r) throw new Error('Не удалось прочитать AVIF');
  return r;
};
const ae = async (i, o) => {
  const m = await lib('avif');
  await once('ae', () => m.initEnc(lf));
  return new Uint8Array(await m.encode(i, o));
};
const oxi = async (d, lv = 2) => {
  const o = await lib('oxipng');
  await once('ox', () => o.init(V('squoosh_oxipng_bg.wasm')));
  return new Uint8Array(
    d instanceof ImageData
      ? o.optimise_raw(d.data, d.width, d.height, lv, false, true)
      : o.optimise(d, lv, false, true),
  );
};
const rsz = async (i, w, h) => (await lib('resize')).resize(i, {width: w, height: h, method: 'lanczos3'});

export {jd, je, wd, we, ad, ae, oxi, rsz};
