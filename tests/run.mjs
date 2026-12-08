// Автотест сжатия: прогоняет tests/samples через основные режимы в настоящем браузере.
// Запуск:  node tests/run.mjs [--browser=chromium|webkit] [--update]
//   без --update  сравнивает с tests/baseline.json (хуже базы = ошибка, код 1)
//   с --update    записывает новую базу (только при осознанном изменении, причину — в docs/JOURNAL.md)
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SAMPLES = join(ROOT, 'tests', 'samples');
const BASE = join(ROOT, 'tests', 'baseline.json');
const arg = n => process.argv.find(a => a.startsWith('--' + n + '='))?.split('=')[1];
const browserName = arg('browser') || 'chromium';
const update = process.argv.includes('--update');

// Режимы: [режим, формат, сжатие %]
const CONFIGS = [
  ['visual', 'auto', 100], ['visual', 'best', 100], ['visual', 'webp', 50], ['visual', 'avif', 50],
  ['visual', 'png', 60], ['lossless', 'auto', 100], ['lossless', 'best', 100],
];
const SIZE_TOL = 1.02; // размер может вырасти не более чем на 2%
const SSIM_TOL = 0.003; // SSIM может упасть не более чем на 0.003

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.mjs': 'text/javascript',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  const f = join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT) || !existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream' });
  res.end(readFileSync(f));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/index.html`;

// Выполняется в странице: SSIM по яркости между оригиналом и результатом (8×8 блоки)
const measure = async () => {
  const db = await new Promise(r => { const q = indexedDB.open('igimg'); q.onsuccess = () => r(q.result); });
  const get = (s, k) => new Promise(r => { const g = db.transaction(s).objectStore(s).get(k); g.onsuccess = () => r(g.result && g.result.__ab ? new Blob([g.result.__ab], { type: g.result.__t }) : g.result); });
  const all = s => new Promise(r => { const g = db.transaction(s).objectStore(s).getAll(); g.onsuccess = () => r(g.result); });
  const luma = async blob => {
    const bm = await createImageBitmap(blob), c = new OffscreenCanvas(bm.width, bm.height);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(bm, 0, 0);
    const d = x.getImageData(0, 0, bm.width, bm.height).data, o = new Float32Array(bm.width * bm.height);
    for (let i = 0, j = 0; j < o.length; i += 4, j++) o[j] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    return { o, w: bm.width, h: bm.height };
  };
  const ssim = (a, b) => {
    if (a.w !== b.w || a.h !== b.h) return null;
    let s = 0, n = 0;
    for (let y = 0; y + 8 <= a.h; y += 4) for (let x = 0; x + 8 <= a.w; x += 4) {
      let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
      for (let j = 0; j < 8; j++) for (let k = 0; k < 8; k++) {
        const i = (y + j) * a.w + x + k, p = a.o[i], q = b.o[i];
        sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q;
      }
      const ma = sa / 64, mb = sb / 64;
      s += ((2 * ma * mb + 6.5025) * (2 * (ab / 64 - ma * mb) + 58.5225)) / ((ma * ma + mb * mb + 6.5025) * (aa / 64 - ma * ma + bb / 64 - mb * mb + 58.5225));
      n++;
    }
    return n ? Math.round((s / n) * 1e4) / 1e4 : 1;
  };
  const out = {};
  for (const m of await all('meta')) {
    const r = { status: m.status, ext: m.ext, size: m.resSize, identical: !!m.identical, kept: !!m.kept, err: m.err || '' };
    if (m.status === 'done' && m.ext !== 'svg') {
      try { r.ssim = ssim(await luma(await get('blobs', m.id + ':o')), await luma(await get('blobs', m.id + ':r'))); } catch { r.ssim = null; }
    }
    out[m.name] = r;
  }
  return out;
};

const files = readdirSync(SAMPLES).sort().map(f => join(SAMPLES, f));
const browser = await (browserName === 'webkit' ? webkit : chromium).launch();
const result = {}, problems = [];
for (const [mode, fmt, pct] of CONFIGS) {
  const key = `${mode}/${fmt}/${pct}`;
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', e => problems.push(`${key}: ошибка страницы: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`${key}: ошибка в консоли: ${m.text()}`); });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#stat').textContent !== 'Загрузка…');
  await page.evaluate(([m, f, p]) => {
    document.querySelector(`input[name=mode][value=${m}]`).checked = true;
    document.querySelector('#fmt').value = f;
    document.querySelector('#pct').value = p;
    document.querySelector('#panel').dispatchEvent(new Event('input'));
  }, [mode, fmt, pct]);
  await page.setInputFiles('#fFiles', files);
  try {
    await page.waitForFunction(n => document.querySelectorAll('.card').length >= n, files.length, { timeout: 120000 });
  } catch (e) {
    // Вместо немого таймаута печатаем, что было на странице: по этому отчёту видно причину
    const d = await page.evaluate(() => ({
      stat: document.querySelector('#stat')?.textContent,
      toast: document.querySelector('#toast')?.textContent || '',
      block: document.querySelector('#igBlock')?.textContent || '',
      cards: document.querySelectorAll('.card').length,
      text: document.body.innerText.slice(0, 400),
    })).catch(() => ({ stat: 'страница недоступна' }));
    console.error(`[${browserName}] ${key}: карточки не появились за 2 минуты (${d.cards ?? 0} из ${files.length}).`);
    console.error('Строка состояния:', d.stat, '| Блок «браузер не подходит»:', d.block || 'нет');
    console.error('Сообщение на экране:', d.toast || 'нет');
    console.error('Текст страницы:', d.text);
    console.error('Ошибки до этого момента:\n- ' + (problems.join('\n- ') || 'нет'));
    await browser.close();
    server.close();
    process.exit(1);
  }
  await page.waitForTimeout(1500);
  await page.waitForFunction(() => !document.querySelector('.card.busy'), null, { timeout: 240000 });
  result[key] = await page.evaluate(measure);
  await ctx.close();
}
await browser.close();
server.close();

if (update) {
  writeFileSync(BASE, JSON.stringify(result, null, 1) + '\n');
  console.log('База записана:', BASE);
  process.exit(0);
}
const base = JSON.parse(readFileSync(BASE, 'utf8'));
for (const [key, items] of Object.entries(result)) {
  for (const [name, r] of Object.entries(items)) {
    const b = base[key]?.[name], at = `${key} · ${name}`;
    if (r.status !== 'done') { problems.push(`${at}: не обработано (${r.err || r.status})`); continue; }
    if (!b) { problems.push(`${at}: нет в базе (запусти --update)`); continue; }
    if (r.size > b.size * SIZE_TOL + 8) problems.push(`${at}: размер вырос ${b.size} → ${r.size}`);
    if (b.identical && !r.identical) problems.push(`${at}: пиксели перестали быть идентичными`);
    if (b.ssim != null && r.ssim != null && r.ssim < b.ssim - SSIM_TOL) problems.push(`${at}: качество упало SSIM ${b.ssim} → ${r.ssim}`);
  }
}
if (problems.length) { console.error(`[${browserName}] ПРОБЛЕМЫ:\n- ` + problems.join('\n- ')); process.exit(1); }
console.log(`[${browserName}] Всё в порядке: ${Object.keys(result).length} режимов × ${files.length} файлов.`);
