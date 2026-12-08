let P;const db=()=>P||(P=new Promise((res,rej)=>{const r=indexedDB.open('igimg',1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('meta',{keyPath:'id'});d.createObjectStore('blobs');d.createObjectStore('kv')};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}));
const tx=async(s,m,f)=>{const d=await db();return new Promise((res,rej)=>{const t=d.transaction(s,m);const r=f(t.objectStore(s));if(r)r.onerror=()=>rej(r.error||t.error);t.oncomplete=()=>res(r&&r.result);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)})};
// Часть браузеров (WebKit в приватном режиме) не хранит Blob в IndexedDB: тогда кладём байты и тип, а при чтении собираем Blob обратно.
const unwrap=v=>v&&v.__ab?new Blob([v.__ab],{type:v.__t}):v;
export const put=async(s,v,k)=>{try{return await tx(s,'readwrite',o=>o.put(v,k))}catch(e){if(!(v instanceof Blob))throw e;const w={__ab:await v.arrayBuffer(),__t:v.type};return tx(s,'readwrite',o=>o.put(w,k))}};
export const get=async(s,k)=>unwrap(await tx(s,'readonly',o=>o.get(k)));
export const del=(s,k)=>tx(s,'readwrite',o=>o.delete(k));
export const all=async s=>(await tx(s,'readonly',o=>o.getAll())).map(unwrap);
export const wipe=s=>tx(s,'readwrite',o=>o.clear());
