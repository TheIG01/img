// IG img — точка входа. Модули приложения лежат в js/app/ (карта — docs/MAP.md).
import './app/settings.js';
import './app/builtin.js';
import './app/queue.js';
import './app/thumbs.js';
import './app/cards.js';
import {addFiles} from './app/files.js';
import {takeShared} from './app/share.js';
import './app/status.js';
import './app/exporter.js';
import './app/compare.js';
import './app/pwa.js';
import './app/selection.js';
import * as DB from './db.js';
import {$, toast} from './app/util.js';
import {items, san, st} from './app/state.js';
import {presetsUI, sigOf, toUI} from './app/settings.js';
import {pump} from './app/queue.js';
import {thumb} from './app/thumbs.js';
import {mkCard, paint} from './app/cards.js';
import {stats, view} from './app/status.js';

(async () => {
  $('#stat').textContent = 'Загрузка…';
  try {
    DB.del('kv', 'auth').catch(() => {});
    st.settings = san(await DB.get('kv', 'settings'));
    st.presets = (await DB.get('kv', 'presets')) || {};
    const ms = (await DB.all('meta')).sort((a, b) => a.seq - b.seq);
    for (const m of ms) {
      st.seq = Math.max(st.seq, m.seq);
      if (m.status === 'busy') {
        if (m.mem) {
          m.status = 'error';
          m.err = 'Не хватило памяти устройства';
        } else {
          m.mem = 1;
          m.status = 'queued';
        }
      }
      items.set(m.id, m);
      st.order.push(m.id);
    }
  } catch {
    toast('Хранилище браузера недоступно: сохранение между сессиями отключено');
  }
  toUI();
  presetsUI();
  if (innerWidth < 760) $('#panel').open = false;
  view();
  for (const id of st.order) {
    const it = items.get(id);
    mkCard(it);
    const b = await DB.get('blobs', id + (it.status === 'done' ? ':r' : ':o')).catch(() => null);
    if (b) thumb(it, b);
  }
  items.forEach(paint);
  stats();
  const shared = await takeShared();
  if (shared.length) await addFiles(shared);
  if (st.order.length) {
    navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {});
    items.forEach(it => {
      if (it.status === 'done' && it.doneSig !== sigOf(it)) it.status = 'queued';
    });
    pump();
  }
})();
