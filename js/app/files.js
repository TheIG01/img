// Добавление файлов: выбор, перетаскивание, папки, вставка из буфера.
import * as DB from '../db.js';
import {items, st} from './state.js';
import {$, $$, extOf, isImg, toast, uid} from './util.js';
import {pump, save} from './queue.js';
import {thumb} from './thumbs.js';
import {mkCard, paint} from './cards.js';
import {stats, view} from './status.js';

export async function addFiles(list) {
  const ok = list.filter(x => isImg(x.file));
  if (list.length > ok.length) toast('Пропущено файлов не-изображений: ' + (list.length - ok.length));
  if (!ok.length) return;
  st.paused = false;
  navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {});
  for (const {file, path} of ok) {
    const id = uid(),
      it = {
        id,
        seq: ++st.seq,
        name: file.name === 'image.png' && !path ? 'вставка-' + Date.now().toString(36) + '.png' : file.name,
        path,
        size: file.size,
        status: 'queued',
        customPct: null,
        customName: null,
        ext: extOf(file.name),
      };
    items.set(id, it);
    st.order.push(id);
    view();
    try {
      try {
        await DB.put('blobs', file, id + ':o');
      } catch (e1) {
        // Часть браузеров (WebKit) не умеет класть в хранилище файл, привязанный к диску: пробуем обычную копию в памяти
        await DB.put('blobs', new Blob([await file.arrayBuffer()], {type: file.type}), id + ':o');
      }
      await save(it);
    } catch (e) {
      console.error('Не удалось сохранить файл в хранилище:', e && (e.name + ': ' + e.message));
      items.delete(id);
      st.order.pop();
      toast('Не хватает места в хранилище браузера');
      view();
      return;
    }
    mkCard(it);
    thumb(it, file);
    pump();
  }
  items.forEach(paint);
  stats();
}

async function walk(e, p, out) {
  if (e.isFile) {
    const f = await new Promise((a, b) => e.file(a, b)).catch(() => null);
    if (f) out.push({file: f, path: p});
  } else if (e.isDirectory) {
    const rd = e.createReader(),
      base = p ? p + '/' + e.name : e.name;
    let b;
    do {
      b = await new Promise((a, j) => rd.readEntries(a, j)).catch(() => []);
      for (const c of b) await walk(c, base, out);
    } while (b.length);
  }
}

async function fromDrop(dt) {
  const ents = [...(dt.items || [])]
      .map(i => (i.kind === 'file' && i.webkitGetAsEntry ? i.webkitGetAsEntry() : null))
      .filter(Boolean),
    fl = [...dt.files],
    out = [];
  if (ents.length) {
    for (const e of ents) await walk(e, '', out);
  } else for (const f of fl) out.push({file: f, path: ''});
  return out;
}

$$('[data-pick]').forEach(b =>
  b.addEventListener('click', e => {
    e.stopPropagation();
    $(b.dataset.pick === 'dir' ? '#fDir' : '#fFiles').click();
  }),
);

$('#fFiles').onchange = e => {
  const l = [...e.target.files].map(file => ({file, path: ''}));
  e.target.value = '';
  addFiles(l);
};

$('#fDir').onchange = e => {
  const l = [...e.target.files].map(file => ({
    file,
    path: (file.webkitRelativePath || '').split('/').slice(0, -1).join('/'),
  }));
  e.target.value = '';
  addFiles(l);
};

const hasF = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');

let dc = 0;

addEventListener('dragenter', e => {
  if (hasF(e)) {
    dc++;
    $('#ov').hidden = false;
  }
});

addEventListener('dragleave', () => {
  dc = Math.max(0, dc - 1);
  if (!dc) $('#ov').hidden = true;
});

addEventListener('dragover', e => {
  if (hasF(e)) e.preventDefault();
});

addEventListener(
  'drop',
  () => {
    dc = 0;
    $('#ov').hidden = true;
  },
  true,
);

addEventListener('drop', e => {
  if (!hasF(e)) return;
  e.preventDefault();
  dc = 0;
  $('#ov').hidden = true;
  const p = fromDrop(e.dataTransfer);
  p.then(addFiles);
});

addEventListener('paste', e => {
  const fs = [...(e.clipboardData ? e.clipboardData.files : [])].filter(isImg);
  if (fs.length) {
    e.preventDefault();
    addFiles(fs.map(file => ({file, path: ''})));
  }
});

$('#hero').addEventListener('click', () => $('#fFiles').click());

$('#hero').addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    $('#fFiles').click();
  }
});

$('#hero').addEventListener('dragover', () => $('#hero').classList.add('over'));

['dragleave', 'drop'].forEach(v => $('#hero').addEventListener(v, () => $('#hero').classList.remove('over')));
