# Сторонние компоненты (vendor/)

Сервис личный. Ниже — что вшито в `vendor/` и под какими лицензиями это обычно распространяется. Точные версии сборок в файлах не указаны (кроме SVGO 3.3.5 и @jsquash/avif 2.1.1) — перед публичным показом репозитория их стоит сверить с источниками.

| Компонент | Файлы | Лицензия |
|---|---|---|
| mozjpeg (через jSquash/Squoosh) | jpeg.js, mozjpeg_*.wasm | BSD-подобная (IJG, libpng/zlib) |
| libwebp (через jSquash/Squoosh) | webp*.js, webp_*.wasm | BSD-3-Clause |
| libavif и AOM (через @jsquash/avif 2.1.1) | avif*.js, avif*.wasm, avif_enc_mt.worker.mjs | BSD-2-Clause |
| libheif | heic.js | **LGPL-3.0** — исходный код доступен у авторов libheif; файл подключается отдельно и может быть заменён |
| oxipng, png, resize (Squoosh/jSquash) | oxipng.js, png.js, resize.js, squoosh_*.wasm | Apache-2.0 / MIT |
| SVGO 3.3.5 | svgo.js | MIT |
| fflate | fflate.js | MIT |
| UTIF.js | utif.js | MIT |

Полные тексты лицензий — в репозиториях авторов.
