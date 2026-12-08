// Потоки AVIF не включаем на iPhone/iPad: Safari плохо переносит большую общую память, там проверить не на чем.
const ios =
  /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (!self.crossOriginIsolated || ios) {
  try {
    self.SharedArrayBuffer = undefined;
  } catch {}
}
// IG img — обработчик сжатия (Web Worker). Модули лежат в js/worker/.
import {run} from './worker/pipeline.js';
import {MIME} from './worker/util.js';
self.onmessage = async e => {
  const {id, buf, opts} = e.data;
  try {
    const r = await run(buf, opts),
      u = r.u8,
      b = u.byteOffset === 0 && u.byteLength === u.buffer.byteLength ? u.buffer : u.slice().buffer;
    self.postMessage(
      {
        id,
        ok: 1,
        res: {
          buf: b,
          ext: r.ext,
          mime: MIME[r.ext],
          identical: !!r.identical,
          kept: !!r.kept,
          note: r.note || '',
          goal: r.goal || 0,
          reached: r.reached || 0,
          w: r.w || 0,
          h: r.h || 0,
          mp: r.mp || 0,
          cap: r.cap || 0,
          capMiss: !!r.capMiss,
          shrunk: !!r.shrunk,
          gps: !!r.gps,
        },
      },
      [b],
    );
  } catch (err) {
    self.postMessage({id, ok: 0, error: String((err && err.message) || err)});
  }
};
