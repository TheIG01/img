# vendor/

Готовые сборки кодеков, подключаются из `js/worker.js` и `js/app.js`. Руками не редактируются.

| Файлы | Для чего |
|---|---|
| jpeg.js, mozjpeg_*.wasm | JPEG (mozjpeg) |
| webp.js, webp_*.wasm | WebP |
| avif*.js, avif_*.wasm | AVIF (кодирование и чтение) |
| avif_enc_mt-*.js, avif_enc_mt.wasm, avif_enc_mt.worker.mjs | многопоточный AVIF (@jsquash/avif 2.1.1); в worker.mjs путь импорта заменён на avif_enc_mt-CMSOHJQ4.js |
| svgo.js | SVG (SVGO 3.3.5, dist/svgo.browser.js, MIT) |
| oxipng.js, squoosh_oxipng_bg.wasm | оптимизация PNG |
| png.js, squoosh_png_bg.wasm | чтение/запись PNG |
| resize.js, squoosh_resize_bg.wasm | изменение размера |
| heic.js | чтение HEIC (libheif, лицензия LGPL) |
| utif.js | чтение TIFF |
| fflate.js | ZIP и сжатие |
| chunk-*.js | общие части сборки |

Точные версии и источники нужно уточнить и записать сюда отдельной задачей (в файлах они не указаны).
Тяжёлые кодеки (heic, avif, utif) кэшируются офлайн при первом использовании, остальные — сразу.
