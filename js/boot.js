// Запускается раньше приложения (обычный скрипт, не модуль).
// 1) Проверяет, что браузер умеет всё нужное, и вместо белого экрана показывает понятное сообщение.
// 2) Перехватывает ошибки и собирает отчёт, который можно скопировать одной кнопкой.
(function () {
  'use strict';
  var errors = [];
  var D = window.IGDiag = { blocked: false, ctx: null };

  // ---------- проверка возможностей (без разбора User-Agent)
  function moduleWorkers() {
    var ok = false;
    try {
      var w = new Worker('js/probe.js', { get type() { ok = true; return 'module'; } });
      w.terminate();
    } catch (e) { /* нет поддержки */ }
    return ok;
  }
  var need = [
    ['module' in document.createElement('script') || 'noModule' in HTMLScriptElement.prototype, 'современные скрипты'],
    [typeof Worker !== 'undefined' && moduleWorkers(), 'фоновая обработка'],
    [typeof WebAssembly === 'object', 'быстрые кодеки (WebAssembly)'],
    [!!window.indexedDB, 'хранилище браузера'],
    [typeof Promise !== 'undefined' && typeof fetch === 'function', 'базовые возможности']
  ];
  var missing = need.filter(function (n) { return !n[0]; }).map(function (n) { return n[1]; });

  function box(html) {
    var d = document.createElement('div');
    d.id = 'igBlock';
    d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;inset:0;z-index:200;display:grid;place-items:center;padding:1.2rem;background:#fff;color:#1a1a2e;font:16px/1.5 system-ui,sans-serif;text-align:center';
    d.innerHTML = '<div style="max-width:28rem">' + html + '</div>';
    document.body.appendChild(d);
    return d;
  }

  function onReady(fn) {
    if (document.body) fn(); else document.addEventListener('DOMContentLoaded', fn);
  }

  if (missing.length) {
    D.blocked = true;
    onReady(function () {
      box('<h2 style="margin:0 0 .6rem">Этот браузер не подходит</h2>' +
        '<p>Не хватает: ' + missing.join(', ') + '.</p>' +
        '<p>Откройте сайт в свежем Chrome или Edge (Windows, Android) либо в Safari на iPhone с iOS 15 и новее. ' +
        'Если вы в режиме приватного просмотра — откройте обычное окно.</p>');
    });
  }

  // ---------- сбор ошибок
  function short(v) {
    try { return String(v && v.stack ? v.stack : v).slice(0, 600); } catch (e) { return '?'; }
  }
  function push(kind, v) {
    errors.push(new Date().toISOString().slice(11, 19) + ' ' + kind + ': ' + short(v));
    if (errors.length > 12) errors.shift();
  }
  window.addEventListener('error', function (e) {
    if (!e.message && !e.error) return; // ошибки загрузки картинок и т.п. не считаем
    push('ошибка', e.error || e.message);
    D.offer();
  });
  window.addEventListener('unhandledrejection', function (e) {
    push('отказ', e.reason);
    D.offer();
  });

  // Приложение вызывает это, когда фото не удалось обработать
  D.note = function (info, text) {
    push('фото ' + (info ? JSON.stringify(info) : ''), text);
  };

  // Предложение скопировать отчёт (не чаще раза в 20 секунд)
  var lastOffer = 0;
  D.offer = function () {
    var now = Date.now();
    if (now - lastOffer < 20000) return;
    lastOffer = now;
    onReady(function () {
      if (typeof D.toast === 'function') D.toast('Что-то пошло не так', 'Скопировать отчёт', D.copy, 8000);
    });
  };

  // ---------- отчёт
  D.text = function () {
    var nav = navigator, c = {};
    try { c = D.ctx ? D.ctx() : {}; } catch (e) { c = { ctxError: String(e) }; }
    var lines = [
      'Отчёт IG img',
      'Время: ' + new Date().toISOString(),
      'Браузер: ' + nav.userAgent,
      'Платформа: ' + (nav.platform || '?') + ', языков: ' + (nav.language || '?'),
      'Экран: ' + screen.width + '×' + screen.height + ', окно ' + innerWidth + '×' + innerHeight + ', DPR ' + (window.devicePixelRatio || 1),
      'Память устройства, ГБ: ' + (nav.deviceMemory || '?') + ', потоков: ' + (nav.hardwareConcurrency || '?'),
      'Установлено как приложение: ' + ((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || nav.standalone ? 'да' : 'нет'),
      'Изолирован (crossOriginIsolated): ' + (window.crossOriginIsolated ? 'да' : 'нет'),
      'Фото в очереди: ' + (c.count == null ? '?' : c.count) + (c.errors != null ? ', с ошибками: ' + c.errors : ''),
      'Настройки: ' + (c.settings ? JSON.stringify(c.settings) : '?'),
      'Последние сбои:'
    ];
    return lines.concat(errors.length ? errors : ['нет']).join('\n');
  };

  D.copy = function () {
    var t = D.text();
    function done(ok) {
      if (ok) { if (typeof D.toast === 'function') D.toast('Отчёт скопирован. Вставьте его в чат'); }
      else showText(t);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () { done(true); }, function () { done(legacy(t)); });
    } else done(legacy(t));
  };

  function legacy(t) {
    try {
      var a = document.createElement('textarea');
      a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(a); a.select(); a.setSelectionRange(0, t.length);
      var ok = document.execCommand('copy');
      a.remove();
      return ok;
    } catch (e) { return false; }
  }

  // Если буфер обмена недоступен — показываем текст, его можно выделить и скопировать вручную
  function showText(t) {
    var d = box('<h2 style="margin:0 0 .6rem">Отчёт об ошибке</h2><p>Нажмите на текст, выделите всё и скопируйте.</p>' +
      '<textarea readonly style="width:100%;height:12rem;font-size:16px"></textarea>' +
      '<p><button id="igClose" style="font-size:16px;padding:.5rem 1.2rem">Закрыть</button></p>');
    var ta = d.querySelector('textarea');
    ta.value = t;
    ta.onfocus = function () { ta.select(); };
    d.querySelector('#igClose').onclick = function () { d.remove(); };
  }
})();
