// Мелкие помощники: выбор элементов, форматирование размеров, всплывающие сообщения.

export const D = window.IGDiag || {note() {}, copy() {}};

export const $ = s => document.querySelector(s);

export const $$ = s => [...document.querySelectorAll(s)];

const EXT = /\.(jpe?g|jpe|png|webp|gif|bmp|tiff?|avif|heic|heif|svg)$/i;

export const isImg = f => EXT.test(f.name) || /^image\//.test(f.type);

export const uid = () =>
  crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export const fb = n =>
  (n < 1024
    ? n + ' Б'
    : n < 1048576
      ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' КБ'
      : n < 1073741824
        ? (n / 1048576).toFixed(1) + ' МБ'
        : (n / 1073741824).toFixed(2) + ' ГБ'
  ).replace('.', ',');

export const pc = (a, b) => (a > 0 ? Math.round((1 - b / a) * 100) : 0);

// Имя без символов, запрещённых в Windows; без точки/пробела в конце и без «CON», «NUL» и т.п.
export const clean = s => {
  const v = String(s)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .trim()
    .replace(/[. ]+$/, '');
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(v) ? '_' + v : v;
};

// Понятное объяснение ошибки: что случилось и что делать. Исходный текст остаётся в отчёте об ошибке.
const ERRS = [
  [/^Слишком большое|^Не хватило памяти|^Не хватает места/, null],
  [/прочитать (HEIC|HEIF)/i, 'Не удалось открыть HEIC. Файл повреждён или необычный. Сохраните фото на телефоне как JPEG и добавьте снова.'],
  [/прочитать AVIF/i, 'Не удалось открыть AVIF. Файл повреждён. Сохраните его как JPEG или PNG и добавьте снова.'],
  [/прочитать TIFF/i, 'Не удалось открыть TIFF. Сохраните фото как JPEG или PNG и добавьте снова.'],
  [/определить формат/i, 'Это не фото или файл повреждён. Откройте его в обычной программе, сохраните как JPEG или PNG и добавьте снова.'],
  [/Нет места|quota/i, 'В браузере не хватает места. Скачайте готовые фото, нажмите «Очистить всё» и добавьте остальные.'],
  [/Оригинал не найден/i, 'Файл пропал из хранилища браузера. Добавьте это фото заново.'],
];

export const human = m => {
  for (const [re, text] of ERRS) if (re.test(m || '')) return text === null ? m : text;
  return 'Не получилось обработать это фото. Нажмите «Повторить». Если снова не выйдет — в настройках «Скопировать отчёт об ошибке» и пришлите его.';
};

// Ошибки записи на диск и выбора папки — по-человечески
export const diskErr = e =>
  e && e.name === 'QuotaExceededError'
    ? 'На диске не хватает места. Освободите место или выберите другой диск.'
    : e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
      ? 'Браузер не дал доступ к этой папке. Создайте новую папку (не сам «Рабочий стол» или «Документы») и выберите её.'
      : 'Не удалось сохранить в папку. Нажмите «Скачать всё», чтобы получить ZIP.';

let tt;

export const toast = (m, al, fn, ms) => {
  const t = $('#toast');
  t.textContent = m;
  if (al) {
    const b = document.createElement('button');
    b.textContent = al;
    b.onclick = () => {
      t.classList.remove('on');
      fn();
    };
    t.append(b);
  }
  t.classList.add('on');
  clearTimeout(tt);
  tt = setTimeout(() => t.classList.remove('on'), ms || 3200);
};

D.toast = toast;

export const stem = n => n.replace(/\.[^.]+$/, '');

export const dlBlob = (b, n) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = n;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 120000);
};

export const extOf = n => (n.match(/\.([^.]+)$/) || [, 'jpg'])[1].toLowerCase().replace('jpeg', 'jpg');

// Встроенное окно вместо prompt()/confirm() (в PWA на телефоне они выглядят плохо).
// Возвращает Promise: true/строку при «ОК», null при отмене.
export const ask = (text, o = {}) =>
  new Promise(res => {
    const d = $('#dlg'),
      inp = $('#dlgIn'),
      ok = $('#dlgOk'),
      no = $('#dlgNo');
    $('#dlgT').textContent = text;
    inp.hidden = !o.input;
    inp.value = '';
    ok.textContent = o.ok || 'ОК';
    ok.classList.toggle('dng', !!o.danger);
    no.textContent = o.cancel || 'Отмена';
    let out = null;
    ok.onclick = () => {
      out = o.input ? inp.value.trim() : true;
      d.close();
    };
    no.onclick = () => d.close();
    inp.onkeydown = e => e.key === 'Enter' && ok.click();
    d.onclose = () => res(out);
    d.showModal();
    (o.input ? inp : ok).focus();
  });
