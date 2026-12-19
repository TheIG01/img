# Карта кода (обновляй при изменении структуры; имена функций надёжнее номеров строк)
Корень: index.html (в head — CSP), manifest.webmanifest, sw.js, css/style.css, js/{app,worker,db,boot,probe}.js, js/app/, js/worker/, tools/build.mjs, tests/, .github/workflows/test.yml, README.md, vendor/ (готовые кодеки, не открывать), icons/.
Код отформатирован prettier-ом; ищи по имени функции (grep).

## index.html
Шапка (.top, #btnInstall) · #hero (зона загрузки) · #panel (сверху #lvl и #quick; внутри свёрнутые #adv «Расширенные» по группам; строка «Данные»: #repErr, #wipeAll, #store) · #iosHint · #dlg (окно ask) · #work (#sum, .tools, #bulk, #grid) · #bar (прогресс, кнопки скачивания) · #cmp (диалог сравнения) · скрытые input[type=file].

## js/db.js
IndexedDB `igimg`: хранилища meta (карточки), blobs (`id:o` оригинал, `id:r` результат), kv (ключи settings, presets). Функции put/get/del/all/wipe.

## js/app.js + js/app/ (интерфейс; app.js — только точка входа и запуск)
Общее изменяемое состояние — объект `st` из state.js (st.settings, st.presets, st.order, st.seq, st.zipping, st.needReload, st.filter, st.shiftF). Карточки: Map `items`, `cards`, `thumbs`, Set `sel` — тоже в state.js. Кнопки и обработчики подключаются при загрузке модуля.
- state.js: DEF, san (проверка настроек), st, items/cards/thumbs/sel.
- util.js: $, $$, fb (размер), pc, clean (безопасно для Windows), human (понятные ошибки), diskErr (ошибки папки), toast, dlBlob, isImg, extOf, uid, ask (окно вместо prompt/confirm, #dlg).
- names.js: stemOf, outName, tplExample (шаблон {имя}{номер}{дата}{формат}{ширина}{высота}).
- settings.js: eff, sigOf, toUI/fromUI, уровни LVL (#lvl: Максимум/Баланс/Без потерь), requeue, пресеты, экспорт/импорт настроек, wipeAll, кнопка отчёта.
- queue.js: воркеры и очередь (NW/BUD, wire, spawn, pump, finish, softFail/fail, save, stopAll/resume — st.paused).
- thumbs.js: миниатюры, ленивые (IntersectionObserver).
- cards.js: mkCard, paint, replace (замена файла).
- files.js: addFiles, walk, fromDrop, перетаскивание, вставка из буфера.
- status.js: view, stats, extra (сводка), wake lock, кнопка Стоп (#btnStop), storage() (индикатор хранилища), applySort (#srt, порядок показа через CSS order).
- exporter.js: zipOf/dlZip, «В Фото» (#shAll), «В папку» (#dlDir).
- compare.js: окно «до/после» (openCmp, fit, zoomAt, указатели, клавиши).
- share.js: takeShared() — забирает фото из кэша `share-inbox` (Android «Поделиться», ?share=1).
- pwa.js: установка, обновление через SW, iOS: скрытие «папки» и подсказка #iosHint.
- builtin.js: готовые наборы настроек (BUILTIN, кнопки #quick).
- selection.js: выбор, массовые действия (#bulk), удаление с отменой (softRemove/undo), фильтр, горячие клавиши.
Модель карточки it: id, seq, name, path, size, status(queued|busy|done|error), customPct, customFmt, customName, ext, resSize, identical, kept, note, goal, reached, w, h, doneSig, rev, mem, err.
Потолок размера считает capOf (settings.js) → opts.cap (байты); st.total — сумма исходных размеров (stats()). Настройки st.settings: mode(lossless|visual), pct(5..100), fmt(auto|best|webp|avif|jpeg|png), meta, maxSide, rs(side|pct|box), rsPct, rsW, rsH, noUp, compat, noGps, baseline, effort(0..2), capKb, capTotalMb, tpl, start, pad, zipName, flat.
Модули ссылаются друг на друга по кругу (допустимо: всё вызывается после загрузки). Пути к vendor/ из js/app/ — `../../vendor/`.

## js/worker.js + js/worker/ (Web Worker; получает {id,buf,opts}, отвечает {id,ok,res})
- worker.js: приём сообщения, вызов run, ответ.
- util.js: пути к кодекам (V, lib, once), пороги THR/THS/DS, MIME, AUTO, ab/cat/be/str, keep.
- codecs.js: jd/je (JPEG), wd/we (WebP), ad/ae (AVIF), oxi (PNG), rsz (ресайз Lanczos3).
- format.js: sniff (формат по байтам), anim (анимация?).
- meta.js: stripGps/noGpsInPlace (убрать геопозицию из EXIF), readMeta (ICC, EXIF, качество JPEG; для HEIC/AVIF — только ICC через isobmff.js), isSrgb, fixOrient, jpegMeta, pngIcc, pngClean, webpAdd.
- isobmff.js: readColr (ICC/nclx из контейнера HEIC/AVIF), iccFromNclx (Display P3), addIcc (вписывает ICC в готовый AVIF, правит размеры блоков, ipma и смещения iloc).
- pixels.js: decodeAny (крупный JPEG ≥6 МП без профиля — через createImageBitmap, nativeJpeg), classify (фото/графика), hasAlpha, flat, luma, chroma, refOf, ssim, same.
- quant.js: палитра PNG (median cut + дизеринг).
- search.js: полосы (stripsOf) для картинок >3,2 МП, setTH(быстрый, итоговый); настройка strict (чёткость) → пороги в pipeline.js. cap/floor — жёсткий потолок размера (pipeline при неудаче уменьшает картинку); метрика score = min(SSIM яркости, SSIM цвета + CD); двоичный поиск качества по SSIM (порог TH: THR 0.985, THS 0.99 для больших; setTH), проверка на полном размере, подгонка под целевой размер.
- dims.js: jpegComps, imageSize (размер по заголовку), checkSize (ошибка «слишком большое изображение», LIMIT_MP по устройству).
- jtran.js: jtran(u, keepAll) — оптимизация JPEG без потери пикселей (перепаковка Хаффмана; baseline, один проход, иначе null). Ориентация: exifOf/orientOf/orientTiff в meta.js, jpegMeta(..., keepOrient).
- svg.js: SVG через SVGO (vendor/svgo.js), запасной вариант — текстом.
- pipeline.js: run — основной конвейер (формат → ресайз → кодирование → выбор наименьшего → если не меньше оригинала, оставить оригинал).

## js/boot.js
Обычный скрипт до app.js: проверка возможностей (блокирующее сообщение; module workers проверяются пробным воркером js/probe.js, пустой файл), перехват ошибок, IGDiag (note/ctx/text/copy/toast). app.js передаёт ему toast, ctx и записывает сбои фото в fail().

## tools/build.mjs
Считает хеш файлов, пишет в sw.js блок V/CORE/LAZY (между build:start и build:end). `--check` для CI. LAZY: heic, utif, svgo, avif*.

## sw.js
Кэш-первый. POST на `share-target` (manifest share_target) → takeShare кладёт фото в кэш `share-inbox` (его не чистит activate) и редиректит на `?share=1`. isolate() добавляет COOP/COEP/CORP ко всем ответам (изоляция для потоков AVIF; на iOS worker.js отключает SharedArrayBuffer). Версия и списки файлов генерирует tools/build.mjs (руками не править). CORE ставится сразу, LAZY — при первом использовании.

## tests/ и CI
tests/samples (10 файлов, ~350 КБ), tests/baseline.json (размер, ext, идентичность, SSIM по 7 режимам × файлам), tests/run.mjs (Playwright: `node tests/run.mjs [--browser=chromium|webkit] [--update]`; без --update сравнивает с базой: размер +2%, SSIM −0.003, любая ошибка консоли = провал). tests/package.json: только playwright; node_modules не класть в архив. .github/workflows/test.yml: проверка версии кэша + прогон в Chromium (обязательно) и WebKit (информационно). Нет образцов для HEIC и фото с профилем P3.
Как запускать здесь: `cd tests && npm i`, затем `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node tests/run.mjs` (первый прогон ~1 мин). Перед архивом удалить tests/node_modules.

## CSP
<meta http-equiv=Content-Security-Policy> в index.html: только свои файлы, `wasm-unsafe-eval` для WASM, inline-стили разрешены (есть style="" в boot.js и noscript). Любое новое внешнее подключение или eval сломается — это намеренно.

## Прочее
manifest.webmanifest (PWA, иконки 192/512, цвет #4F46E5).
