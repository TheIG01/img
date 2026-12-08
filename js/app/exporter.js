// Скачивание: ZIP, «В Фото» (Web Share), «В папку».
import * as DB from '../db.js';
import {$, clean, diskErr, dlBlob, toast} from './util.js';
import {items, sel, st} from './state.js';
import {outName} from './names.js';
import {stats} from './status.js';

async function zipOf(ids) {
  const F = await import('../../vendor/fflate.js'),
    LIM = 1024 ** 3,
    res = [],
    used = new Set();
  const open = () => {
    const bl = [];
    let ch = [],
      pend = 0,
      size = 0,
      fin;
    const done = new Promise(r => (fin = r));
    const z = new F.Zip((e, d, f) => {
      if (e) throw e;
      ch.push(d);
      pend += d.length;
      size += d.length;
      if (pend > 33554432 || f) {
        bl.push(new Blob(ch));
        ch = [];
        pend = 0;
      }
      if (f) fin(new Blob(bl, {type: 'application/zip'}));
    });
    return {
      z,
      done,
      get size() {
        return size;
      },
      n: 0,
    };
  };
  let cur = open(),
    k = 0;
  for (const id of ids) {
    const it = items.get(id);
    if (!it || it.status !== 'done') continue;
    const b = await DB.get('blobs', id + ':r');
    if (!b) continue;
    let p = (st.settings.flat || !it.path ? '' : it.path.split('/').map(clean).join('/') + '/') + outName(it);
    if (used.has(p.toLowerCase())) {
      const m = p.match(/^(.*?)(\.[^./]+)?$/);
      let i = 2;
      while (used.has((m[1] + ' (' + i + ')' + (m[2] || '')).toLowerCase())) i++;
      p = m[1] + ' (' + i + ')' + (m[2] || '');
    }
    used.add(p.toLowerCase());
    if (cur.n && cur.size + b.size > LIM) {
      cur.z.end();
      res.push(cur.done);
      cur = open();
    }
    const f = new F.ZipPassThrough(p);
    f.mtime = Date.now();
    cur.z.add(f);
    f.push(new Uint8Array(await b.arrayBuffer()), true);
    cur.n++;
    k++;
    $('#stat').textContent = 'Архив: ' + k + ' из ' + ids.length;
  }
  if (cur.n) {
    cur.z.end();
    res.push(cur.done);
  }
  return Promise.all(res);
}

async function dlZip(ids) {
  if (st.zipping) return;
  st.zipping = true;
  stats();
  try {
    const one = ids.filter(i => items.get(i) && items.get(i).status === 'done');
    if (one.length === 1) {
      // Одно фото — отдаём файл напрямую, без ZIP
      const it = items.get(one[0]),
        b = await DB.get('blobs', it.id + ':r');
      if (b) return dlBlob(b, outName(it));
    }
    const parts = await zipOf(ids);
    if (!parts.length) {
      toast('Нет готовых фото');
      return;
    }
    for (let i = 0; i < parts.length; i++) {
      dlBlob(parts[i], st.settings.zipName + (parts.length > 1 ? '-' + (i + 1) : '') + '.zip');
      if (i < parts.length - 1) await new Promise(r => setTimeout(r, 700));
    }
    if (parts.length > 1) toast('Архив разбит на части: ' + parts.length);
  } catch (e) {
    toast('Не удалось собрать архив: не хватило памяти или места. Скачайте часть фото выбором («Скачать выбранные»).', null, null, 7000);
  } finally {
    st.zipping = false;
    stats();
  }
}

$('#dlAll').onclick = () => dlZip(st.order);

$('#dlSel').onclick = () => dlZip(st.order.filter(i => sel.has(i)));

const doneIds = () => {
  const s = st.order.filter(i => sel.has(i));
  return s.length ? s : st.order;
};

if (window.showDirectoryPicker) $('#dlDir').hidden = false;

// На телефонах главная кнопка — «В Фото / Поделиться», ZIP второстепенный
if (matchMedia('(pointer:coarse)').matches) {
  $('#shAll').classList.add('pri');
  $('#dlAll').classList.remove('pri');
  $('#dlAll').classList.add('alt');
  $('#dlAll').parentNode.insertBefore($('#shAll'), $('#dlAll'));
}

try {
  if (navigator.canShare && navigator.canShare({files: [new File([''], 'a.jpg', {type: 'image/jpeg'})]}))
    $('#shAll').hidden = false;
} catch {}

$('#shAll').onclick = async () => {
  const ids = doneIds(),
    fs = [];
  let all = 0;
  for (const id of ids) {
    const it = items.get(id);
    if (!it || it.status !== 'done') continue;
    all++;
    if (fs.length >= 50) continue;
    const b = await DB.get('blobs', id + ':r');
    if (b) fs.push(new File([b], outName(it), {type: b.type || 'image/' + it.ext}));
  }
  if (!fs.length) return toast('Нет готовых фото');
  if (all > fs.length) toast('Отправляются первые 50 из ' + all);
  try {
    await navigator.share({files: fs});
  } catch (e) {
    if (e.name !== 'AbortError') toast('Не удалось поделиться. Нажмите «Скачать всё», чтобы получить ZIP.');
  }
};

$('#dlDir').onclick = async () => {
  if (st.zipping) return;
  let d;
  try {
    d = await showDirectoryPicker({mode: 'readwrite'});
  } catch (e) {
    if (e.name !== 'AbortError') toast(diskErr(e), null, null, 7000);
    return;
  }
  st.zipping = true;
  stats();
  let k = 0;
  const used = new Set();
  try {
    for (const id of doneIds()) {
      const it = items.get(id);
      if (!it || it.status !== 'done') continue;
      const b = await DB.get('blobs', id + ':r');
      if (!b) continue;
      const base = st.settings.flat || !it.path ? '' : it.path.split('/').map(clean).join('/') + '/',
        nm = outName(it);
      let p = base + nm,
        i = 2;
      while (used.has(p.toLowerCase())) p = base + nm.replace(/(\.[^.]+)?$/, ' (' + i++ + ')$1');
      used.add(p.toLowerCase());
      let dir = d;
      const ps = p.split('/'),
        fn = ps.pop();
      for (const x of ps) dir = await dir.getDirectoryHandle(x, {create: true});
      const w = await (await dir.getFileHandle(fn, {create: true})).createWritable();
      await w.write(b);
      await w.close();
      k++;
      $('#stat').textContent = 'Сохранено: ' + k;
    }
    toast('Сохранено файлов: ' + k);
  } catch (e) {
    toast(diskErr(e), null, null, 7000);
  } finally {
    st.zipping = false;
    stats();
  }
};
