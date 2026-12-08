// Service Worker: кэш-первый, работает офлайн.
// Блок между build:start и build:end создаёт tools/build.mjs (версия по хешу файлов).
/* build:start — генерируется tools/build.mjs, руками не править */
const V = 'igimg-8777b1fdbb';
const CORE = [
  "css/style.css",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon.svg",
  "index.html",
  "js/app/builtin.js",
  "js/app/cards.js",
  "js/app/compare.js",
  "js/app/exporter.js",
  "js/app/files.js",
  "js/app/names.js",
  "js/app/pwa.js",
  "js/app/queue.js",
  "js/app/selection.js",
  "js/app/settings.js",
  "js/app/share.js",
  "js/app/state.js",
  "js/app/status.js",
  "js/app/thumbs.js",
  "js/app/util.js",
  "js/app.js",
  "js/boot.js",
  "js/db.js",
  "js/probe.js",
  "js/worker/codecs.js",
  "js/worker/dims.js",
  "js/worker/format.js",
  "js/worker/isobmff.js",
  "js/worker/jtran.js",
  "js/worker/meta.js",
  "js/worker/pipeline.js",
  "js/worker/pixels.js",
  "js/worker/quant.js",
  "js/worker/search.js",
  "js/worker/svg.js",
  "js/worker/util.js",
  "js/worker.js",
  "manifest.webmanifest",
  "vendor/chunk-3RNHDNP5.js",
  "vendor/chunk-MAHEZRC2.js",
  "vendor/fflate.js",
  "vendor/jpeg.js",
  "vendor/mozjpeg_dec.wasm",
  "vendor/mozjpeg_enc.wasm",
  "vendor/oxipng.js",
  "vendor/png.js",
  "vendor/resize.js",
  "vendor/squoosh_oxipng_bg.wasm",
  "vendor/squoosh_png_bg.wasm",
  "vendor/squoosh_resize_bg.wasm",
  "vendor/webp.js",
  "vendor/webp_dec.wasm",
  "vendor/webp_enc-OSX2N4A3.js",
  "vendor/webp_enc.wasm",
  "vendor/webp_enc_simd-P2UFCFTW.js",
  "vendor/webp_enc_simd.wasm"
];
const LAZY = [
  "vendor/avif.js",
  "vendor/avif_dec.wasm",
  "vendor/avif_enc-TKQJHCTR.js",
  "vendor/avif_enc.wasm",
  "vendor/avif_enc_mt-CMSOHJQ4.js",
  "vendor/avif_enc_mt.wasm",
  "vendor/avif_enc_mt.worker.mjs",
  "vendor/heic.js",
  "vendor/svgo.js",
  "vendor/utif.js"
];
/* build:end */

const scope = self.registration.scope;
// Фото из «Поделиться» (Android) ждут в этом кэше, пока страница их не заберёт
const INBOX = 'share-inbox';
const abs = f => new URL(f, scope).href;

// При установке кэшируем основные файлы. Любая ошибка = установка отменяется,
// старая версия продолжает работать (лучше так, чем половина файлов).
// Тяжёлые кодеки, которыми уже пользовались, перекачиваем из старого кэша, чтобы они остались офлайн.
async function install() {
  const cache = await caches.open(V);
  const wanted = new Set([scope, ...CORE.map(abs)]);
  for (const name of await caches.keys()) {
    if (name === V || !name.startsWith('igimg-')) continue;
    const old = await caches.open(name);
    for (const f of LAZY.map(abs)) if (await old.match(f)) wanted.add(f);
  }
  await Promise.all([...wanted].map(url => cache.add(new Request(url, { cache: 'reload' }))));
}

self.addEventListener('install', e => {
  e.waitUntil(install().then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== V && k !== INBOX).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Android: «Поделиться» из галереи присылает фото POST-запросом. Кладём их в кэш и открываем приложение.
async function takeShare(req) {
  try {
    const files = (await req.formData()).getAll('photos').filter(f => f && f.name);
    await caches.delete(INBOX);
    const box = await caches.open(INBOX);
    let i = 0;
    for (const f of files) {
      await box.put(
        new Request(scope + 'inbox/' + i++),
        new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name) } }),
      );
    }
  } catch (err) {
    console.warn('SW: не удалось принять фото из «Поделиться»', err);
  }
  return Response.redirect(scope + '?share=1', 303);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method === 'POST' && req.url === scope + 'share-target') {
    e.respondWith(takeShare(req));
    return;
  }
  if (req.method !== 'GET' || !req.url.startsWith(scope)) return;
  e.respondWith(answer(req));
});

// Заголовки изоляции нужны для многопоточного AVIF (SharedArrayBuffer). GitHub Pages сам их не отдаёт.
// Все файлы свои, поэтому require-corp ничего не ломает. Без изоляции приложение работает в один поток.
function isolate(res) {
  if (!res || res.status === 0 || res.type === 'opaque' || res.type === 'error') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

async function answer(req) {
  const cache = await caches.open(V);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return isolate(hit);
  try {
    const res = await fetch(req);
    // Тяжёлые кодеки сохраняются здесь, при первом использовании
    if (res.status === 200 && res.type === 'basic') {
      cache.put(req, res.clone()).catch(err => console.warn('SW: не удалось сохранить', req.url, err));
    }
    return isolate(res);
  } catch (err) {
    if (req.mode === 'navigate') {
      const page = await cache.match(abs('index.html'));
      if (page) return isolate(page);
    }
    console.warn('SW: нет сети и файла нет в кэше', req.url, err);
    return Response.error();
  }
}
