// Основной конвейер: формат → ресайз → кодирование → выбор наименьшего результата.
import {THS, THR, DS, AUTO, ab, keep} from './util.js';
import {jd, je, wd, we, ad, ae, oxi, rsz} from './codecs.js';
import {sniff, anim} from './format.js';
import {isSrgb, readMeta, noGpsInPlace, jpegMeta, exifOf, orientOf, orientTiff, pngIcc, pngClean, webpAdd} from './meta.js';
import {classify, decodeAny, hasAlpha, flat, refOf, same} from './pixels.js';
import {quant} from './quant.js';
import {search, Q, setTH, sampleOf} from './search.js';
import {refOf as refOf2} from './pixels.js';
import {svg} from './svg.js';
import {addIcc} from './isobmff.js';
import {checkSize} from './dims.js';
import {jtran} from './jtran.js';

// Усилие кодека: 0 — быстрее, 1 — как раньше, 2 — сильнее сжать (медленнее).
const WM = [2, 4, 6]; // WebP method
const AS = [10, 8, 6]; // AVIF speed (меньше — медленнее и компактнее)
// Во сколько раз менять размер: side — длинная сторона не больше N; pct — проценты;
// w/h — вписать в рамку (0 — без ограничения по этой стороне). Увеличиваем только если noUp выключен.
function scaleOf(rs, noUp, w, h) {
  let k = 1;
  if (rs.side) k = Math.min(1, rs.side / Math.max(w, h));
  else if (rs.pct) k = rs.pct / 100;
  else if (rs.w || rs.h) k = Math.min(rs.w ? rs.w / w : Infinity, rs.h ? rs.h / h : Infinity);
  if (k > 1 && noUp) k = 1;
  return Math.abs(k - 1) < 0.005 ? 1 : k;
}
async function run(buf, o) {
  const u = new Uint8Array(buf),
    kind = sniff(u);
  if (!kind) throw new Error('Не удалось определить формат файла');
  const orig = u.length,
    lossless = o.mode === 'lossless',
    strip = !o.keep;
  if (kind === 'svg') return svg(u, strip);
  // Если исходник оставляем как есть, а геопозицию просили убрать — отдаём копию без неё.
  const noGps = !strip && !!o.noGps,
    kept = (k, note) => {
      const r = keep(u, k, note);
      if (noGps && (k === 'jpeg' || k === 'webp')) {
        const c = u.slice();
        try {
          if (noGpsInPlace(c, k)) return {u8: c, ext: r.ext, identical: true, gps: true};
        } catch {
          // повреждённый EXIF: оставляем оригинал, но честно предупреждаем
          return {...r, note: 'Не удалось убрать геопозицию'};
        }
      }
      return r;
    };
  if (anim(u, kind)) return kept(kind, 'Анимация оставлена как есть: сжатие анимаций пока не поддерживается');
  checkSize(u, kind);
  // «Только совместимые форматы»: AVIF заменяем на WebP
  const pickFmt = f => (o.compat && f === 'avif' ? 'webp' : f);
  let want = pickFmt(o.fmt === 'auto' ? AUTO[kind] : o.fmt);
  const meta = await readMeta(u, kind, strip, noGps),
    rs = o.rs || {side: o.maxSide || 0},
    rsOn = !!(rs.side || rs.pct || rs.w || rs.h);
  if (kind === 'png' && lossless && !rsOn && want === 'png') {
    const r = await oxi(pngClean(u, strip), 3);
    return r.length >= orig ? keep(u, kind) : {u8: r, ext: 'png', identical: true};
  }
  let img = await decodeAny(u, kind, !lossless && (!meta.icc || isSrgb(meta.icc))),
    resized = false;
  const k = scaleOf(rs, o.noUp !== false, img.width, img.height);
  if (k !== 1) {
    img = await rsz(img, Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k)));
    resized = true;
  }
  const base = img,
    cap = !lossless && o.cap > 0 && o.cap < orig ? Math.floor(o.cap) : 0,
    alpha = hasAlpha(img.data),
    goal = !lossless && o.pct < 100 ? orig * (1 - o.pct / 100) : 0;
  let W = img.width,
    H = img.height,
    lum = null,
    cls = null;
  // чёткость: 0 — обычная, 1 — высокая, 2 — максимальная (текст и мелкие детали не размываются)
  const base_th = [THR, 0.992, 0.997][o.strict ?? 0],
    big_th = Math.min(0.999, base_th + (THS - THR));
  setTH(Math.max(W, H) > DS ? big_th : base_th, base_th);
  const lo = () => lum || (lum = refOf(img)),
    kindOf = () => cls || (cls = classify(img));
  const avifIcc = meta.icc && !isSrgb(meta.icc) ? meta.icc : null;
  const enc = {
    async jpeg() {
      const f = alpha ? flat(img) : img;
      if (lossless && kind === 'jpeg' && !resized) {
        // Настоящее «без потерь»: коэффициенты не трогаем, пересобираем только таблицы Хаффмана.
        let t = jtran(u, !strip);
        if (!t) return {u8: u, ext: 'jpg', note: 'Этот JPEG нельзя сжать без потерь — оставлен как есть'};
        let out = t,
          dropAll = strip;
        if (noGps) {
          try {
            meta.gps = noGpsInPlace(out, 'jpeg');
          } catch {
            // повреждённый EXIF: убираем все метаданные, кроме ориентации и профиля
            t = jtran(u, false);
            meta.gps = dropAll = true;
          }
        }
        if (dropAll) {
          // пиксели не поворачивались, поэтому ориентацию оставляем (даже при удалении метаданных)
          const ex = exifOf(u),
            ori = ex ? orientOf(ex) : 1;
          out = jpegMeta(t, meta.icc, ori > 1 ? orientTiff(ori) : null, true);
        }
        if (out.length >= orig) return {u8: u, ext: 'jpg'};
        if (!same(img, await jd(ab(out)))) return {u8: u, ext: 'jpg', note: 'Проверка не прошла — оставлен как есть'};
        return {u8: out, ext: 'jpg', identical: true};
      }
      if (lossless) {
        const q = kind === 'jpeg' && meta.q ? Math.max(40, Math.min(99, meta.q)) : 95;
        return {
          u8: jpegMeta(
            await je(f, kind === 'jpeg' ? {quality: q, quant_table: 0} : {quality: q}),
            meta.icc,
            meta.tiff,
          ),
          ext: 'jpg',
        };
      }
      const lm = alpha ? refOf(f) : lo(),
        hi = Math.min(95, kind === 'jpeg' && meta.q ? Math.max(40, meta.q) : 95);
      // Длинная страница: качество подбираем на образце из полос, а целиком кодируем один раз
      const sm = !goal && !cap ? sampleOf(f) : null;
      if (sm) {
        const sref = refOf2(sm),
          pr = sub =>
            search(
              25,
              hi,
              async q => {
                const b = await je(sm, {quality: q, chroma_subsample: sub, progressive: !o.baseline});
                const t = Q(sref, b, () => jd(ab(b)), sm.width, sm.height);
                t.ss = t.fs;
                return t;
              },
              0,
              80,
              3,
              0,
              5,
            );
        let sub = 2,
          r = await pr(2);
        if (kindOf().graphic) {
          const r2 = await pr(1);
          if (r2.u8.length < r.u8.length) {
            r = r2;
            sub = 1;
          }
        }
        const b = await je(f, {quality: Math.min(hi, r.q + 1), chroma_subsample: sub, progressive: !o.baseline});
        return {u8: jpegMeta(b, meta.icc, meta.tiff), ext: 'jpg'};
      }
      // Для графики (текст, схемы, скриншоты) пробуем ещё и 4:4:4 — цвет на границах не размывается;
      // берём то, что получилось меньше при том же качестве по метрике.
      const tryJpeg = sub =>
        search(
          25,
          hi,
          async q => {
            const b = await je(f, {quality: q, chroma_subsample: sub, progressive: !o.baseline});
            return Q(lm, b, () => jd(ab(b)), W, H);
          },
          goal,
          80,
          3,
          cap,
          5,
        );
      let r = await tryJpeg(2);
      if (kindOf().graphic) {
        const r2 = await tryJpeg(1);
        if (r2.u8.length < r.u8.length) r = r2;
      }
      return {u8: jpegMeta(r.u8, meta.icc, meta.tiff), ext: 'jpg'};
    },
    async webp() {
      if (lossless) {
        const t = webpAdd(
          await we(img, {lossless: 1, exact: 1, quality: 75, method: 4}),
          meta.icc,
          meta.tiff,
        );
        return {u8: t, ext: 'webp', chk: async () => same(img, await wd(ab(t)))};
      }
      const sm = !goal && !cap ? sampleOf(img) : null;
      if (sm) {
        const sref = refOf2(sm),
          r = await search(
            25,
            95,
            async q => {
              const b = await we(sm, {quality: q, method: WM[o.effort ?? 1]});
              const t = Q(sref, b, () => wd(ab(b)), sm.width, sm.height);
              t.ss = t.fs;
              return t;
            },
            0,
            78,
            3,
            0,
            3,
          );
        const b = await we(img, {quality: Math.min(95, r.q + 1), method: WM[o.effort ?? 1]});
        return {u8: webpAdd(b, meta.icc, meta.tiff), ext: 'webp'};
      }
      const r = await search(
        25,
        95,
        async q => {
          const b = await we(img, {quality: q, method: WM[o.effort ?? 1]});
          return Q(lo(), b, () => wd(ab(b)), W, H);
        },
        goal,
        78,
        3,
        cap,
        3,
      );
      return {u8: webpAdd(r.u8, meta.icc, meta.tiff), ext: 'webp'};
    },
    async avif() {
      if (lossless) {
        const b = await ae(img, {lossless: true, speed: 8});
        const t = addIcc(b, avifIcc);
        return {u8: t, ext: 'avif', chk: async () => same(img, await ad(ab(t)))};
      }
      const r = await search(
        20,
        90,
        async q => {
          const b = await ae(img, {quality: q, speed: AS[o.effort ?? 1]});
          return Q(lo(), b, () => ad(ab(b)), W, H);
        },
        goal,
        55,
        3,
        cap,
        3,
      );
      return {u8: addIcc(r.u8, avifIcc), ext: 'avif'};
    },
    async png() {
      const li = await pngIcc(await oxi(img, 2), meta.icc);
      if (lossless) return {u8: li, ext: 'png', identical: !resized};
      const NS = [8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256];
      // Цель по размеру: если без потерь укладываемся — отдаём без потерь (как у JPEG/WebP: качество растёт до цели)
      if (goal && li.length <= goal) return {u8: li, ext: 'png', identical: !resized};
      // Длинную страницу не квантуем целиком на каждом шаге: палитру подбираем на образце из полос
      const smp = !goal && !cap ? sampleOf(img) : null;
      if (smp) {
        const sr = refOf2(smp),
          r = await search(
            0,
            NS.length - 1,
            async i => {
              const qi = quant(smp, NS[i]),
                q = Q(sr, await oxi(qi, 2), async () => qi, smp.width, smp.height);
              q.ss = q.fs;
              return q;
            },
            0,
            5,
            1,
            0,
            0,
          );
        const qp = await pngIcc(await oxi(quant(img, NS[r.q]), 2), meta.icc);
        return qp.length < li.length ? {u8: qp, ext: 'png'} : {u8: li, ext: 'png', identical: !resized};
      }
      const r = await search(
        0,
        NS.length - 1,
        async i => {
          const qi = quant(img, NS[i]);
          return Q(lo(), await oxi(qi, 2), async () => qi, W, H);
        },
        goal,
        5,
        1,
        cap,
        0,
      );
      const qp = await pngIcc(r.u8, meta.icc);
      return qp.length < li.length ? {u8: qp, ext: 'png'} : {u8: li, ext: 'png', identical: !resized};
    },
  };
  // Тип картинки нужен только для «Лучшего формата» с потерями: фото не пробуем в PNG,
  // а графику (скриншоты, схемы, логотипы) не отдаём JPEG — на тексте он оставляет «шум».
  // WebP и AVIF не умеют стороны больше 16383 px (длинные скриншоты страниц): берём JPEG или PNG
  let fmtNote = null;
  const tooBig = Math.max(W, H) > 16383;
  if (tooBig && (want === 'webp' || want === 'avif')) {
    want = alpha ? 'png' : 'jpeg';
    fmtNote = 'Картинка слишком длинная для WebP/AVIF — сохранена как ' + (alpha ? 'PNG' : 'JPEG');
  }
  const type = want === 'best' && !lossless ? kindOf() : null,
    gfx = /^(png|gif|bmp|tiff)$/.test(kind) && (!type || type.graphic),
    list =
      want === 'best'
        ? lossless && kind === 'jpeg'
          ? ['jpeg']
          : [
              ...(tooBig ? [] : ['webp']),
              ...(W * H > 8e6 || tooBig || o.compat ? [] : ['avif']),
              ...(gfx || lossless ? ['png'] : []),
              ...(alpha || (lossless && kind !== 'jpeg') || (type && type.graphic) ? [] : ['jpeg']),
            ]
        : [want];
  if (!list.length) list.push(alpha ? 'png' : 'jpeg');
  const pick = async () => {
    let b = null;
    for (const f of list) {
      const r = await enc[f]();
      if (!b || r.u8.length < b.u8.length) b = r;
    }
    return b;
  };
  let best = await pick(),
    shrunk = false;
  // если даже при минимальном качестве не помещается в потолок — уменьшаем размер картинки
  for (let t = 0, f = 1; cap && best.u8.length > cap && t < 3; t++) {
    f *= Math.max(0.3, Math.min(0.9, Math.sqrt(cap / best.u8.length) * 0.95));
    const nw = Math.round(base.width * f),
      nh = Math.round(base.height * f);
    if (Math.min(nw, nh) < 32) break;
    img = await rsz(base, nw, nh);
    W = img.width;
    H = img.height;
    lum = null;
    resized = shrunk = true;
    best = await pick();
  }
  if (lossless && best.chk) best.identical = resized ? false : await best.chk();
  if (!resized && best.u8.length >= orig) return kept(kind, best.note);
  const out = {u8: best.u8, ext: best.ext, identical: !!best.identical, w: W, h: H, mp: W * H, gps: meta.gps};
  if (fmtNote) out.note = fmtNote;
  if (cap) {
    out.cap = cap;
    out.capMiss = best.u8.length > cap;
    out.shrunk = shrunk;
  }
  if (goal) {
    const rc = Math.round((1 - best.u8.length / orig) * 100);
    if (rc < o.pct) {
      out.goal = o.pct;
      out.reached = Math.max(0, rc);
    }
  }
  return out;
}

export {run};
