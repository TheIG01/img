// Карточки фото в сетке: создание, перерисовка, замена файла.
import * as DB from '../db.js';
import {$, clean, dlBlob, extOf, fb, human, isImg, pc, toast} from './util.js';
import {cards, items, sel, st, thumbs} from './state.js';
import {outName, stemOf} from './names.js';
import {pump, save} from './queue.js';
import {openCmp} from './compare.js';
import {pickSel, softRemove} from './selection.js';
import {thumb} from './thumbs.js';

export function mkCard(it) {
  const r = document.createElement('article');
  r.className = 'card';
  r.innerHTML = `<label class="pick" title="Выбрать"><input type="checkbox" aria-label="Выбрать фото"></label><div class="th"><img alt="" draggable="false"><div class="st"></div></div><div class="bd"><div class="nm"><input type="text" spellcheck="false" aria-label="Имя файла"><span class="ex"></span></div><div class="sz"></div><div class="bg"></div><div class="pc" title="Индивидуальное сжатие этого фото"><input type="range" min="5" max="100" step="5" aria-label="Сжатие этого фото"><output></output><button class="lk" title="Вернуть общее значение">общее</button></div><div class="ac"><button class="b cm">Сравнить</button><button class="b dl">Скачать</button><button class="b rp">Заменить</button><button class="b rm">Удалить</button><button class="b rt">Повторить</button></div></div>`;
  const q = s => r.querySelector(s),
    c = {r, q};
  cards.set(it.id, c);
  q('.pick input').onchange = e => {
    const sh = st.shiftF;
    st.shiftF = false;
    pickSel(it.id, e.target.checked, sh);
  };
  q('.nm input').oninput = e => {
    const v = clean(e.target.value);
    it.customName = v || null;
    save(it);
  };
  q('.nm input').onchange = () => items.forEach(paint);
  const rg = q('.pc input');
  rg.oninput = () => (q('.pc output').textContent = rg.value >= 100 ? 'Максимум' : '−' + rg.value + '%');
  rg.onchange = () => {
    it.customPct = +rg.value;
    if (it.status !== 'busy') it.status = 'queued';
    save(it);
    paint(it);
    pump();
  };
  q('.lk').onclick = () => {
    it.customPct = null;
    if (it.status !== 'busy') it.status = 'queued';
    save(it);
    paint(it);
    pump();
  };
  q('.cm').onclick = () => openCmp(it);
  q('.dl').onclick = async () => {
    const b = await DB.get('blobs', it.id + ':r');
    if (b) dlBlob(b, outName(it));
  };
  q('.rp').onclick = () => {
    repId = it.id;
    $('#fRep').click();
  };
  q('.rm').onclick = () => softRemove([it.id]);
  q('.rt').onclick = () => {
    it.status = 'queued';
    paint(it);
    save(it);
    pump();
  };
  r.ondragover = e => {
    if ([...e.dataTransfer.types].includes('Files')) {
      e.preventDefault();
      e.stopPropagation();
      r.classList.add('over');
    }
  };
  r.ondragleave = () => r.classList.remove('over');
  r.ondrop = e => {
    e.preventDefault();
    e.stopPropagation();
    r.classList.remove('over');
    $('#ov').hidden = true;
    const f = [...e.dataTransfer.files].find(isImg);
    if (f) replace(it.id, f);
  };
  r.addEventListener('click', e => {
    if (e.shiftKey) st.shiftF = true;
    if (e.target.closest('button,input,label,.pc,.nm,a')) return;
    if (e.target.closest('.th')) pickSel(it.id, !sel.has(it.id), e.shiftKey);
  });
  r.addEventListener('dblclick', e => {
    if (e.target.closest('.th') && it.status === 'done') openCmp(it);
  });
  ['cm', 'dl', 'rp', 'rm', 'rt'].forEach(k =>
    q('.' + k).setAttribute('aria-label', q('.' + k).textContent + ': ' + it.name),
  );
  $('#grid').append(r);
  paint(it);
}

export function paint(it) {
  const c = cards.get(it.id);
  if (!c) return;
  const {r, q} = c,
    s = it.status;
  r.classList.toggle('busy', s === 'busy' || s === 'queued');
  r.hidden = !!st.filter && (st.filter === 'queued' ? !(s === 'queued' || s === 'busy') : s !== st.filter);
  r.setAttribute('aria-label', stemOf(it));
  const img = q('.th img'),
    u = thumbs.get(it.id);
  if (u && img.getAttribute('src') !== u) img.src = u;
  const stt = q('.st');
  stt.className = 'st' + (s === 'error' ? ' err' : '');
  stt.innerHTML =
    s === 'busy'
      ? '<span><i class="spin"></i>Сжимается…</span>'
      : s === 'queued'
        ? '<span>В очереди</span>'
        : s === 'error'
          ? '<span>Не удалось сжать</span>'
          : '';
  const ni = q('.nm input');
  if (document.activeElement !== ni) ni.value = stemOf(it);
  q('.ex').textContent = '.' + (it.ext || extOf(it.name));
  const sz = q('.sz'),
    bg = q('.bg');
  if (s === 'done') {
    const sv = it.size - it.resSize;
    sz.innerHTML = `${fb(it.size)} → <b>${fb(it.resSize)}</b> <span class="gain">${it.kept && sv <= 0 ? '' : (sv > 0 ? '−' : '+') + Math.abs(pc(it.size, it.resSize)) + '%'}</span>`;
    bg.innerHTML =
      (it.identical && !it.kept ? '<span class="ok">✓ пиксели идентичны</span>' : '') +
      (it.kept ? `<span class="nt">${it.note || 'Уже оптимален: оставлен оригинал'}</span>` : '') +
      (it.reached < it.goal && it.goal
        ? `<span class="wn">достигнуто ${it.reached}% из ${it.goal}%</span>`
        : '') +
      (it.capMiss ? `<span class="wn">не удалось уложиться в ${fb(it.cap)}</span>` : '') +
      (it.gps ? '<span class="ok">📍 геопозиция удалена</span>' : '') +
      (it.shrunk ? '<span class="nt">уменьшено, чтобы уложиться в лимит</span>' : '') +
      (it.w && !it.kept ? `<span class="nt">${it.w}×${it.h}</span>` : '') +
      (it.customFmt ? `<span class="nt">формат: ${it.customFmt.toUpperCase()}</span>` : '');
  } else {
    sz.textContent = fb(it.size);
    bg.textContent = '';
    if (s === 'error') {
      const p = document.createElement('p');
      p.className = 'eh';
      p.textContent = human(it.err);
      bg.append(p);
    }
  }
  const lossless = st.settings.mode === 'lossless',
    pcE = q('.pc'),
    rg = q('.pc input'),
    v = it.customPct ?? st.settings.pct;
  pcE.classList.toggle('off', lossless);
  rg.value = v;
  q('.pc output').textContent = v >= 100 ? 'Максимум' : '−' + v + '%';
  q('.lk').hidden = it.customPct == null;
  q('.cm').disabled = q('.dl').disabled = s !== 'done';
  q('.rt').hidden = s !== 'error';
  q('.rm').style.gridColumn = s === 'error' ? '' : 'auto';
}

let repId = null;

$('#fRep').onchange = e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f && repId && isImg(f)) replace(repId, f);
};

async function replace(id, f) {
  const it = items.get(id);
  if (!it) return;
  await DB.put('blobs', f, id + ':o');
  await DB.del('blobs', id + ':r');
  const u = thumbs.get(id);
  u && URL.revokeObjectURL(u);
  thumbs.delete(id);
  it.rev = (it.rev || 0) + 1;
  Object.assign(it, {
    name: f.name,
    size: f.size,
    status: 'queued',
    err: '',
    resSize: 0,
    identical: false,
    kept: false,
    doneSig: null,
  });
  save(it);
  paint(it);
  thumb(it, f);
  pump();
  toast('Фото заменено');
}
