// Определение формата файла по первым байтам и признак анимации.
import {str} from './util.js';
function sniff(u) {
  const s = (o, t) => {
    for (let i = 0; i < t.length; i++) if (u[o + i] !== t.charCodeAt(i)) return false;
    return true;
  };
  if (u[0] === 255 && u[1] === 216) return 'jpeg';
  if (u[0] === 137 && s(1, 'PNG')) return 'png';
  if (s(0, 'GIF8')) return 'gif';
  if (s(0, 'RIFF') && s(8, 'WEBP')) return 'webp';
  if (s(0, 'BM')) return 'bmp';
  if ((s(0, 'II') && u[2] === 42 && !u[3]) || (s(0, 'MM') && !u[2] && u[3] === 42)) return 'tiff';
  if (s(4, 'ftyp')) return /avif|avis/.test(str(u, 8, Math.min(u.length, 64))) ? 'avif' : 'heic';
  if (/<svg[\s>]/i.test(new TextDecoder().decode(u.subarray(0, Math.min(u.length, 4096))))) return 'svg';
  return null;
}
function anim(u, k) {
  if (k === 'gif') {
    let n = 0;
    for (let i = 0; i + 2 < u.length; i++)
      if (u[i] === 0x21 && u[i + 1] === 0xf9 && u[i + 2] === 4 && ++n > 1) return true;
    return false;
  }
  if (k === 'png') {
    const h = str(u, 0, Math.min(u.length, 4096));
    return h.includes('acTL');
  }
  if (k === 'webp') return str(u, 12, 16) === 'VP8X' && (u[20] & 2) > 0;
  if (k === 'avif') return str(u, 8, 12) === 'avis';
  return false;
}

export {sniff, anim};
