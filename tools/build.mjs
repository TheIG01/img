// Сборка для Service Worker: версия кэша по хешу файлов и список файлов.
// Запуск:  node tools/build.mjs          — обновить блок в sw.js
//          node tools/build.mjs --check  — только проверить (для CI), код 1 если sw.js устарел
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SW = join(ROOT, 'sw.js');
const START = '/* build:start — генерируется tools/build.mjs, руками не править */';
const END = '/* build:end */';

// Что не попадает в кэш приложения
const SKIP_DIRS = new Set(['.git', '.github', 'node_modules', 'tools', 'docs', 'tests']);
const SKIP_FILES = new Set(['sw.js', 'AI.md', 'README.md', 'THIRD_PARTY_NOTICES.md', '.gitignore']);
// Тяжёлые кодеки: кэшируются при первом использовании, а не при установке
const LAZY = [/^vendor\/heic\.js$/, /^vendor\/utif\.js$/, /^vendor\/svgo\.js$/, /^vendor\/avif[\w.-]*\.(js|mjs|wasm)$/];
const TEXT = /\.(html|js|css|svg|webmanifest|json|md)$/i;

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(full, out);
    } else {
      const rel = relative(ROOT, full).split(sep).join('/');
      if (!SKIP_FILES.has(rel) && !SKIP_FILES.has(name)) out.push(rel);
    }
  }
  return out;
}

// Текстовые файлы нормализуем (CRLF → LF), чтобы Windows не менял хеш
function bytes(rel) {
  const buf = readFileSync(join(ROOT, rel));
  return TEXT.test(rel) ? Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n')) : buf;
}

const files = walk(ROOT);
const isLazy = f => LAZY.some(re => re.test(f));
const core = files.filter(f => !isLazy(f));
const lazy = files.filter(isLazy);

const sw = readFileSync(SW, 'utf8').replace(/\r\n/g, '\n');
const a = sw.indexOf(START), b = sw.indexOf(END);
if (a < 0 || b < 0) { console.error('В sw.js нет маркеров build:start / build:end'); process.exit(2); }
const rest = sw.slice(0, a) + sw.slice(b + END.length);

const h = createHash('sha256');
h.update(rest);
for (const f of files) { h.update('\0' + f + '\0'); h.update(bytes(f)); }
const version = 'igimg-' + h.digest('hex').slice(0, 10);

const list = arr => '[\n' + arr.map(f => '  ' + JSON.stringify(f)).join(',\n') + '\n]';
const block = `${START}\nconst V = '${version}';\nconst CORE = ${list(core)};\nconst LAZY = ${list(lazy)};\n${END}`;
const next = sw.slice(0, a) + block + sw.slice(b + END.length);

if (process.argv.includes('--check')) {
  if (next !== sw) { console.error('sw.js устарел. Запусти: node tools/build.mjs'); process.exit(1); }
  console.log('sw.js актуален, версия', version);
} else {
  if (next !== sw) writeFileSync(SW, next);
  console.log('Версия кэша:', version, '· сразу:', core.length, '· по требованию:', lazy.length);
}
