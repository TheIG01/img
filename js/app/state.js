// Общее состояние приложения: настройки, очередь фото, выбор. Изменяемое — в объекте st.

const DEF = {
  mode: 'visual',
  pct: 100,
  fmt: 'auto',
  meta: false,
  compat: false,
  noGps: false,
  baseline: false,
  effort: 1,
  strict: 0,
  maxSide: 0,
  rs: 'side',
  rsPct: 50,
  rsW: 0,
  rsH: 0,
  noUp: true,
  capKb: 0,
  capTotalMb: 0,
  tpl: '{имя}',
  start: 1,
  pad: 1,
  zipName: 'IG-img',
  flat: false,
};

const MODES = ['lossless', 'visual'];

const RS = ['side', 'pct', 'box'];

const FMTS = ['auto', 'best', 'webp', 'avif', 'jpeg', 'png'];

export const san = o => {
  const n = {};
  if (o && typeof o === 'object')
    for (const k in DEF) if (k in o && typeof o[k] === typeof DEF[k]) n[k] = o[k];
  const s = {...DEF, ...n};
  if (!MODES.includes(s.mode)) s.mode = DEF.mode;
  if (!FMTS.includes(s.fmt)) s.fmt = DEF.fmt;
  if (!RS.includes(s.rs)) s.rs = DEF.rs;
  s.rsPct = Math.min(400, Math.max(1, Math.round(s.rsPct) || DEF.rsPct));
  s.rsW = Math.max(0, Math.round(s.rsW) || 0);
  s.rsH = Math.max(0, Math.round(s.rsH) || 0);
  s.pct = Math.min(100, Math.max(5, Math.round(s.pct / 5) * 5 || DEF.pct));
  s.capKb = Math.max(0, Math.round(s.capKb) || 0);
  s.capTotalMb = Math.max(0, Math.round(s.capTotalMb * 10) / 10 || 0);
  s.strict = Math.min(2, Math.max(0, Math.round(s.strict)));
  s.effort = Math.min(2, Math.max(0, Math.round(s.effort)));
  s.pad = Math.min(8, Math.max(1, s.pad | 0 || 1));
  return s;
};

export const items = new Map();

export const cards = new Map();

export const thumbs = new Map();

export const sel = new Set();

// Изменяемые значения, общие для модулей (читать и менять как st.имя).
export const st = {
  settings: {...DEF},
  presets: {},
  needReload: false,
  order: [],
  seq: 0,
  zipping: false,
  shiftF: false,
  filter: '',
  total: 0,
  paused: false,
};
