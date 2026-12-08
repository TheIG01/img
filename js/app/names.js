// Имена выходных файлов. Шаблон: {имя} {номер} {дата} {формат} {ширина} {высота}.
import {clean, stem} from './util.js';
import {st} from './state.js';

const idx = it => st.order.indexOf(it.id);

const today = () => {
  const d = new Date(),
    z = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
};

// Собирает имя по шаблону для фото it, стоящего на месте i (с нуля)
function build(it, i) {
  const n = String(st.settings.start + i).padStart(st.settings.pad, '0');
  return (
    clean(
      (st.settings.tpl || '{имя}')
        .replaceAll('{имя}', stem(it.name))
        .replaceAll('{номер}', n)
        .replaceAll('{дата}', today())
        .replaceAll('{формат}', it.ext || 'jpg')
        .replaceAll('{ширина}', it.w || '')
        .replaceAll('{высота}', it.h || ''),
    ) || stem(it.name)
  );
}

export function stemOf(it) {
  return it.customName != null ? it.customName : build(it, idx(it));
}

export const outName = it => stemOf(it) + '.' + (it.ext || 'jpg');

// Пример для живого предпросмотра шаблона: первое фото очереди или условный образец
export const tplExample = first => build(first || {name: 'photo.jpg', ext: 'jpg', w: 1920, h: 1080}, 0);
