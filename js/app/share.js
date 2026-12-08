// Android «Поделиться»: забираем фото, которые Service Worker положил в кэш share-inbox.
import {toast} from './util.js';

export async function takeShared() {
  if (!/[?&]share=1\b/.test(location.search)) return [];
  history.replaceState(null, '', location.pathname);
  const out = [];
  try {
    const box = await caches.open('share-inbox');
    for (const req of await box.keys()) {
      const res = await box.match(req);
      if (!res) continue;
      const name = decodeURIComponent(res.headers.get('X-Name') || 'фото.jpg');
      out.push({file: new File([await res.blob()], name, {type: res.headers.get('Content-Type') || ''}), path: ''});
    }
    await caches.delete('share-inbox');
  } catch {
    toast('Не удалось получить фото из «Поделиться». Выберите их кнопкой «Выбрать фото».');
  }
  return out;
}
