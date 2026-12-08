// Сжатие SVG через SVGO (браузерная сборка). Если SVGO не справился — запасной простой вариант по тексту.
import {E, keep, lib} from './util.js';

// Не трогаем то, что может сломать вставку SVG в страницу или доступность: viewBox, title/desc, id.
const OFF = ['removeViewBox', 'removeTitle', 'removeDesc', 'cleanupIds'];

function plain(u, strip) {
  let s = new TextDecoder().decode(u);
  if (strip)
    s = s
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<metadata[\s\S]*?<\/metadata>/gi, '')
      .replace(/\s(?:inkscape|sodipodi):[\w-]+="[^"]*"/g, '')
      .replace(/<sodipodi:[^>]*\/>/g, '');
  return s
    .replace(/<\?xml[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[^>\[]*>/gi, '')
    .replace(/>\s+</g, '><')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

async function svg(u, strip) {
  let s;
  try {
    const {optimize} = await lib('svgo');
    const off = strip ? OFF : [...OFF, 'removeMetadata', 'removeEditorsNSData', 'removeComments'];
    const r = optimize(new TextDecoder().decode(u), {
      multipass: true,
      plugins: [{name: 'preset-default', params: {overrides: Object.fromEntries(off.map(n => [n, false]))}}],
    });
    if (r.data && r.data.includes('<svg')) s = r.data;
  } catch {}
  if (s === undefined) s = plain(u, strip);
  const o = E.encode(s);
  return o.length >= u.length ? keep(u, 'svg') : {u8: o, ext: 'svg', identical: true};
}

export {svg};
