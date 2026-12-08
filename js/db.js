let P;const db=()=>P||(P=new Promise((res,rej)=>{const r=indexedDB.open('igimg',1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('meta',{keyPath:'id'});d.createObjectStore('blobs');d.createObjectStore('kv')};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}));
const tx=async(s,m,f)=>{const d=await db();return new Promise((res,rej)=>{const t=d.transaction(s,m);const r=f(t.objectStore(s));t.oncomplete=()=>res(r&&r.result);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)})};
export const put=(s,v,k)=>tx(s,'readwrite',o=>o.put(v,k));
export const get=(s,k)=>tx(s,'readonly',o=>o.get(k));
export const del=(s,k)=>tx(s,'readwrite',o=>o.delete(k));
export const all=s=>tx(s,'readonly',o=>o.getAll());
export const wipe=s=>tx(s,'readwrite',o=>o.clear());
