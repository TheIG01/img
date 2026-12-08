// Миниатюры карточек.
import {cards, items, thumbs} from './state.js';
import {paint} from './cards.js';

const tq = [];

let tr = 0;

// Миниатюры делаются лениво: только когда карточка близко к экрану (быстро на сотнях и тысячах фото).
const wait = new WeakMap();

const io =
  'IntersectionObserver' in window
    ? new IntersectionObserver(
        es => {
          for (const e of es) {
            if (!e.isIntersecting) continue;
            io.unobserve(e.target);
            const w = wait.get(e.target);
            if (!w) continue;
            wait.delete(e.target);
            tq.push(w);
          }
          runT();
        },
        {rootMargin: '600px'},
      )
    : null;

export function thumb(it, blob) {
  if (thumbs.has(it.id)) return;
  const c = cards.get(it.id);
  if (io && c && c.r) {
    wait.set(c.r, [it, blob]);
    io.observe(c.r);
    return;
  }
  tq.push([it, blob]);
  runT();
}

function runT() {
  while (tr < 2 && tq.length) {
    const [it, b] = tq.shift();
    if (thumbs.has(it.id) || !items.has(it.id)) continue;
    tr++;
    mkT(it, b).finally(() => {
      tr--;
      runT();
    });
  }
}

async function mkT(it, b) {
  try {
    let url;
    if (/\.svg$/i.test(it.name) || b.type === 'image/svg+xml')
      url = URL.createObjectURL(b.type === 'image/svg+xml' ? b : new Blob([b], {type: 'image/svg+xml'}));
    else {
      const bm = await createImageBitmap(b),
        k = Math.min(1, 460 / Math.max(bm.width, bm.height)),
        c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bm.width * k));
      c.height = Math.max(1, Math.round(bm.height * k));
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(bm, 0, 0, c.width, c.height);
      bm.close();
      url = URL.createObjectURL(await new Promise(r => c.toBlob(r, 'image/webp', 0.82)));
    }
    if (items.has(it.id)) {
      thumbs.set(it.id, url);
      paint(it);
    } else URL.revokeObjectURL(url);
  } catch {}
}
