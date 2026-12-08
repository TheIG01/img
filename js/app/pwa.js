// Установка приложения и обновление через Service Worker.
import {$, toast} from './util.js';
import {stats} from './status.js';
import {st} from './state.js';

let dip;

addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  dip = e;
  $('#btnInstall').hidden = false;
});

$('#btnInstall').onclick = async () => {
  if (!dip) {
    toast('На iPhone и iPad: «Поделиться» → «На экран Домой»', null, null, 8000);
    return;
  }
  dip.prompt();
  await dip.userChoice;
  dip = null;
  $('#btnInstall').hidden = true;
};

addEventListener('appinstalled', () => ($('#btnInstall').hidden = true));

const ios =
  /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;

if (ios) {
  // На iPhone нет выбора папки — прячем кнопки; объясняем, зачем ставить на экран «Домой»
  document.querySelectorAll('[data-pick=dir]').forEach(e => (e.hidden = true));
  document.querySelectorAll('.add small').forEach(e => (e.textContent = ''));
  if (!standalone) {
    $('#btnInstall').hidden = false;
    let seen = false;
    try {
      seen = localStorage.getItem('iosHint') === '1';
    } catch {}
    $('#iosHint').hidden = seen;
    $('#iosOk').onclick = () => {
      $('#iosHint').hidden = true;
      try {
        localStorage.setItem('iosHint', '1');
      } catch {}
    };
  }
}

if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (had && !st.needReload) {
      st.needReload = true;
      toast('Обновление приложения…');
      stats();
    }
  });
  addEventListener('load', () =>
    navigator.serviceWorker
      .register('sw.js', {updateViaCache: 'none'})
      .then(r => {
        r.update().catch(() => {});
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) r.update().catch(() => {});
        });
      })
      .catch(() => {}),
  );
}
