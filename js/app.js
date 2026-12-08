import*as DB from './db.js';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const DEF={mode:'visual',pct:100,fmt:'auto',meta:false,maxSide:0,tpl:'{имя}',start:1,pad:1,zipName:'IG-img',flat:false};
const MODES=['lossless','visual'],FMTS=['auto','best','webp','avif','jpeg','png'];
const san=o=>{const n={};if(o&&typeof o==='object')for(const k in DEF)if(k in o&&typeof o[k]===typeof DEF[k])n[k]=o[k];const s={...DEF,...n};if(!MODES.includes(s.mode))s.mode=DEF.mode;if(!FMTS.includes(s.fmt))s.fmt=DEF.fmt;s.pct=Math.min(100,Math.max(5,Math.round(s.pct/5)*5||DEF.pct));s.pad=Math.min(8,Math.max(1,s.pad|0||1));return s};
let S={...DEF},presets={},locked=true,needReload=false;const items=new Map(),cards=new Map(),thumbs=new Map(),sel=new Set();let order=[],seq=0;
const EXT=/\.(jpe?g|jpe|png|webp|gif|bmp|tiff?|avif|heic|heif|svg)$/i,isImg=f=>EXT.test(f.name)||/^image\//.test(f.type);
const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2,10);
const fb=n=>(n<1024?n+' Б':n<1048576?(n/1024).toFixed(n<10240?1:0)+' КБ':n<1073741824?(n/1048576).toFixed(1)+' МБ':(n/1073741824).toFixed(2)+' ГБ').replace('.',',');
const pc=(a,b)=>a>0?Math.round((1-b/a)*100):0;
const clean=s=>String(s).replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim();
let tt;const toast=(m,al,fn,ms)=>{const t=$('#toast');t.textContent=m;if(al){const b=document.createElement('button');b.textContent=al;b.onclick=()=>{t.classList.remove('on');fn()};t.append(b)}t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),ms||3200)};
const stem=n=>n.replace(/\.[^.]+$/,'');
// ---------- имена
const idx=it=>order.indexOf(it.id);
function stemOf(it){if(it.customName!=null)return it.customName;const n=String(S.start+idx(it)).padStart(S.pad,'0');return clean((S.tpl||'{имя}').replaceAll('{имя}',stem(it.name)).replaceAll('{номер}',n))||stem(it.name)}
const outName=it=>stemOf(it)+'.'+(it.ext||'jpg');
// ---------- настройки
const eff=it=>({mode:S.mode,fmt:it.customFmt||S.fmt,keep:!!S.meta,maxSide:+S.maxSide||0,pct:it.customPct??S.pct});
const sigOf=it=>{const e=eff(it);return JSON.stringify([e.mode,e.fmt,e.keep,e.maxSide,e.mode==='lossless'?0:e.pct])};
function toUI(){$(`input[name=mode][value=${S.mode}]`).checked=true;$('#pct').value=S.pct;$('#fmt').value=S.fmt;$('#maxSide').value=S.maxSide||'';$('#meta').checked=!!S.meta;$('#tpl').value=S.tpl;$('#start').value=S.start;$('#pad').value=S.pad;$('#zipName').value=S.zipName;$('#flat').checked=!!S.flat;uiPct()}
function uiPct(){$('#oPct').textContent=S.pct>=100?'Максимум':'−'+S.pct+'%';$('#pct').disabled=S.mode==='lossless';$('#pct').closest('.f').style.opacity=S.mode==='lossless'?.45:1;items.forEach(paint)}
function fromUI(){S={mode:$('input[name=mode]:checked').value,pct:+$('#pct').value,fmt:$('#fmt').value,meta:$('#meta').checked,maxSide:Math.max(0,+$('#maxSide').value||0),tpl:$('#tpl').value,start:Math.max(0,+$('#start').value||0),pad:Math.min(8,Math.max(1,+$('#pad').value||1)),zipName:clean($('#zipName').value)||'IG-img',flat:$('#flat').checked}}
let st1;$('#panel').addEventListener('input',()=>{fromUI();uiPct();clearTimeout(st1);st1=setTimeout(()=>{DB.put('kv',S,'settings');requeue()},500);items.forEach(paint)});
function requeue(){let n=0;items.forEach(it=>{if(it.status==='done'&&it.doneSig!==sigOf(it)){it.status='queued';n++;save(it)}});if(n){items.forEach(paint);pump()}}
function presetsUI(){const s=$('#preset');s.replaceChildren(...Object.keys(presets).map(k=>new Option(k,k)));if(!s.options.length)s.append(new Option('— нет пресетов —',''))}
$('#pSave').onclick=()=>{const n=(prompt('Название пресета:')||'').trim();if(!n)return;presets[n]={...S};DB.put('kv',presets,'presets');presetsUI();$('#preset').value=n;toast('Пресет сохранён')};
$('#pApply').onclick=()=>{const p=presets[$('#preset').value];if(!p)return;S=san(p);toUI();DB.put('kv',S,'settings');requeue();items.forEach(paint);toast('Пресет применён')};
$('#pDel').onclick=()=>{const k=$('#preset').value;if(k&&presets[k]&&confirm('Удалить пресет «'+k+'»?')){delete presets[k];DB.put('kv',presets,'presets');presetsUI()}};
const dlBlob=(b,n)=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=n;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),120000)};
$('#sExp').onclick=()=>dlBlob(new Blob([JSON.stringify({igimg:1,settings:S,presets},null,1)],{type:'application/json'}),'igimg-настройки.json');
$('#sImp').onclick=()=>$('#fImp').click();
$('#fImp').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const j=JSON.parse(await f.text());if(!j.igimg)throw 0;if(j.settings)S=san(j.settings);
 if(j.presets&&typeof j.presets==='object')for(const k in j.presets)if(k!=='__proto__'&&j.presets[k]&&typeof j.presets[k]==='object')presets[k]=san(j.presets[k]);toUI();presetsUI();DB.put('kv',S,'settings');DB.put('kv',presets,'presets');requeue();items.forEach(paint);toast('Настройки импортированы')}catch{toast('Это не файл настроек IG img')}};
// ---------- очередь и воркеры
const mob=/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1),DM=navigator.deviceMemory||(mob?2:4),
 NW=Math.max(1,Math.min(mob?2:Math.max(2,Math.min(navigator.hardwareConcurrency||4,8)),DM<=1?1:DM<=2?2:DM<=4?4:8)),BUD=DM*(mob?8:32)*1048576,pool=[],MEM=/memory|alloc|RangeError|out of|too large|array length|buffer/i;
function wire(o){const w=o.w=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
 w.onmessage=e=>finish(o,e.data);
 w.onerror=ev=>{ev.preventDefault&&ev.preventDefault();const id=o.busy;if(!id)return;o.busy=null;try{w.terminate()}catch{}wire(o);const it=items.get(id);if(it)softFail(it,'Сбой обработки (не хватило памяти)');pump()}}
function spawn(){const o={w:null,busy:null};pool.push(o);wire(o)}
const softFail=(it,m)=>{if(!it.mem){it.mem=1;it.status='queued';save(it);paint(it)}else fail(it,m)};
let pumping=false,again=false;
async function pump(){if(pumping){again=true;return}pumping=true;
 try{do{again=false;if(!pool.length)for(let i=0;i<NW;i++)spawn();
  const solo=[...items.values()].some(x=>x.mem&&(x.status==='queued'||x.status==='busy'));
  for(const o of pool){if(o.busy)continue;
   const bs=pool.filter(p=>p.busy).map(p=>items.get(p.busy)),ld=bs.reduce((s,x)=>s+(x?x.size:0),0);
   if(solo&&bs.length)break;
   const id=order.find(i=>{const x=items.get(i);return x.status==='queued'&&(solo?x.mem:(!bs.length||ld+x.size<=BUD))});
   if(!id)break;const it=items.get(id);
   it.status='busy';o.busy=id;save(it);paint(it);
   try{const ob=await DB.get('blobs',id+':o');if(!ob)throw new Error('Оригинал не найден');const buf=await ob.arrayBuffer();it.sent=sigOf(it);o.rev=it.rev||0;o.w.postMessage({id,buf,opts:eff(it)},[buf])}
   catch(e){o.busy=null;fail(it,e.message)}}
 }while(again)}finally{pumping=false}stats()}
function fail(it,m){if(!items.has(it.id))return;it.status='error';it.err=m;save(it);paint(it);stats()}
async function finish(o,m){o.busy=null;const it=items.get(m.id),rv=o.rev;if(m.ok?m.res.mp>16e6:MEM.test(m.error)){try{o.w.terminate()}catch{}wire(o)}
 if(it&&it.status==='busy'&&rv===(it.rev||0)){
  if(!m.ok){if(MEM.test(m.error))softFail(it,m.error);else fail(it,m.error)}
  else if(it.sent!==sigOf(it)){it.status='queued';paint(it)}
  else{const r=m.res;try{await DB.put('blobs',new Blob([r.buf],{type:r.mime}),it.id+':r')}catch(e){fail(it,'Нет места в хранилище браузера');return pump()}
   if(!items.has(it.id))DB.del('blobs',it.id+':r');if(!items.has(it.id)||rv!==(it.rev||0)||it.status!=='busy')return pump();
   Object.assign(it,{status:'done',mem:0,err:'',ext:r.ext,resSize:r.buf.byteLength,identical:r.identical,kept:r.kept,note:r.note,goal:r.goal,reached:r.reached,w:r.w,h:r.h,doneSig:it.sent});
   save(it);paint(it);if(!thumbs.has(it.id)){const b=await DB.get('blobs',it.id+':r');if(b)thumb(it,b)}stats()}}
 pump()}
const snap=it=>({...it,sent:undefined});
const save=it=>items.has(it.id)?DB.put('meta',snap(it)).catch(()=>{}):0;
// ---------- миниатюры
const tq=[];let tr=0;
function thumb(it,blob){if(thumbs.has(it.id))return;tq.push([it,blob]);runT()}
function runT(){while(tr<2&&tq.length){tr++;const[it,b]=tq.shift();mkT(it,b).finally(()=>{tr--;runT()})}}
async function mkT(it,b){try{let url;
 if(/\.svg$/i.test(it.name)||b.type==='image/svg+xml')url=URL.createObjectURL(b.type==='image/svg+xml'?b:new Blob([b],{type:'image/svg+xml'}));
 else{const bm=await createImageBitmap(b),k=Math.min(1,460/Math.max(bm.width,bm.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(bm.width*k));c.height=Math.max(1,Math.round(bm.height*k));const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(bm,0,0,c.width,c.height);bm.close();url=URL.createObjectURL(await new Promise(r=>c.toBlob(r,'image/webp',.82)))}
 if(items.has(it.id)){thumbs.set(it.id,url);paint(it)}else URL.revokeObjectURL(url)}catch{}}
// ---------- карточки
function mkCard(it){const r=document.createElement('article');r.className='card';
 r.innerHTML=`<label class="pick" title="Выбрать"><input type="checkbox" aria-label="Выбрать фото"></label><div class="th"><img alt="" draggable="false"><div class="st"></div></div><div class="bd"><div class="nm"><input type="text" spellcheck="false" aria-label="Имя файла"><span class="ex"></span></div><div class="sz"></div><div class="bg"></div><div class="pc" title="Индивидуальное сжатие этого фото"><input type="range" min="5" max="100" step="5" aria-label="Сжатие этого фото"><output></output><button class="lk" title="Вернуть общее значение">общее</button></div><div class="ac"><button class="b cm">Сравнить</button><button class="b dl">Скачать</button><button class="b rp">Заменить</button><button class="b rm">Удалить</button><button class="b rt">Повторить</button></div></div>`;
 const q=s=>r.querySelector(s),c={r,q};cards.set(it.id,c);
 q('.pick input').onchange=e=>{const sh=shiftF;shiftF=false;pickSel(it.id,e.target.checked,sh)};
 q('.nm input').oninput=e=>{const v=clean(e.target.value);it.customName=v||null;save(it)};
 q('.nm input').onchange=()=>items.forEach(paint);
 const rg=q('.pc input');rg.oninput=()=>q('.pc output').textContent=rg.value>=100?'Максимум':'−'+rg.value+'%';
 rg.onchange=()=>{it.customPct=+rg.value;if(it.status!=='busy')it.status='queued';save(it);paint(it);pump()};
 q('.lk').onclick=()=>{it.customPct=null;if(it.status!=='busy')it.status='queued';save(it);paint(it);pump()};
 q('.cm').onclick=()=>openCmp(it);q('.dl').onclick=async()=>{const b=await DB.get('blobs',it.id+':r');if(b)dlBlob(b,outName(it))};
 q('.rp').onclick=()=>{repId=it.id;$('#fRep').click()};
 q('.rm').onclick=()=>softRemove([it.id]);q('.rt').onclick=()=>{it.status='queued';paint(it);save(it);pump()};
 r.ondragover=e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();e.stopPropagation();r.classList.add('over')}};
 r.ondragleave=()=>r.classList.remove('over');
 r.ondrop=e=>{e.preventDefault();e.stopPropagation();r.classList.remove('over');$('#ov').hidden=true;const f=[...e.dataTransfer.files].find(isImg);if(f)replace(it.id,f)};
 r.addEventListener('click',e=>{if(e.shiftKey)shiftF=true;if(e.target.closest('button,input,label,.pc,.nm,a'))return;if(e.target.closest('.th'))pickSel(it.id,!sel.has(it.id),e.shiftKey)});
 r.addEventListener('dblclick',e=>{if(e.target.closest('.th')&&it.status==='done')openCmp(it)});
 ['cm','dl','rp','rm','rt'].forEach(k=>q('.'+k).setAttribute('aria-label',q('.'+k).textContent+': '+it.name));
 $('#grid').append(r);paint(it)}
function paint(it){const c=cards.get(it.id);if(!c)return;const{r,q}=c,s=it.status;
 r.classList.toggle('busy',s==='busy'||s==='queued');r.hidden=!!F&&(F==='queued'?!(s==='queued'||s==='busy'):s!==F);r.setAttribute('aria-label',stemOf(it));
 const img=q('.th img'),u=thumbs.get(it.id);if(u&&img.getAttribute('src')!==u)img.src=u;
 const stt=q('.st');stt.className='st'+(s==='error'?' err':'');
 stt.innerHTML=s==='busy'?'<span><i class="spin"></i>Сжимается…</span>':s==='queued'?'<span>В очереди</span>':s==='error'?`<span title="${(it.err||'').replace(/"/g,'&quot;')}">Ошибка: ${(it.err||'').slice(0,60).replace(/</g,'&lt;')}</span>`:'';
 const ni=q('.nm input');if(document.activeElement!==ni)ni.value=stemOf(it);q('.ex').textContent='.'+(it.ext||extOf(it.name));
 const sz=q('.sz'),bg=q('.bg');
 if(s==='done'){const sv=it.size-it.resSize;sz.innerHTML=`${fb(it.size)} → <b>${fb(it.resSize)}</b> <span class="gain">${it.kept&&sv<=0?'':(sv>0?'−':'+')+Math.abs(pc(it.size,it.resSize))+'%'}</span>`;
  bg.innerHTML=(it.identical&&!it.kept?'<span class="ok">✓ пиксели идентичны</span>':'')+(it.kept?`<span class="nt">${it.note||'Уже оптимален: оставлен оригинал'}</span>`:'')+(it.reached<it.goal&&it.goal?`<span class="wn">достигнуто ${it.reached}% из ${it.goal}%</span>`:'')+(it.w&&!it.kept?`<span class="nt">${it.w}×${it.h}</span>`:'')+(it.customFmt?`<span class="nt">формат: ${it.customFmt.toUpperCase()}</span>`:'')}
 else{sz.textContent=fb(it.size);bg.innerHTML=''}
 const lossless=S.mode==='lossless',pcE=q('.pc'),rg=q('.pc input'),v=it.customPct??S.pct;pcE.classList.toggle('off',lossless);rg.value=v;q('.pc output').textContent=v>=100?'Максимум':'−'+v+'%';q('.lk').hidden=it.customPct==null;
 q('.cm').disabled=q('.dl').disabled=s!=='done';q('.rt').hidden=s!=='error';q('.rm').style.gridColumn=s==='error'?'':'auto'}
const extOf=n=>(n.match(/\.([^.]+)$/)||[,'jpg'])[1].toLowerCase().replace('jpeg','jpg');
let repId=null;$('#fRep').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f&&repId&&isImg(f))replace(repId,f)};
async function replace(id,f){const it=items.get(id);if(!it)return;await DB.put('blobs',f,id+':o');await DB.del('blobs',id+':r');const u=thumbs.get(id);u&&URL.revokeObjectURL(u);thumbs.delete(id);
 it.rev=(it.rev||0)+1;Object.assign(it,{name:f.name,size:f.size,status:'queued',err:'',resSize:0,identical:false,kept:false,doneSig:null});save(it);paint(it);thumb(it,f);pump();toast('Фото заменено')}
// ---------- добавление файлов
async function addFiles(list){if(locked)return;const ok=list.filter(x=>isImg(x.file));if(list.length>ok.length)toast('Пропущено файлов не-изображений: '+(list.length-ok.length));if(!ok.length)return;
 navigator.storage&&navigator.storage.persist&&navigator.storage.persist().catch(()=>{});
 for(const{file,path}of ok){const id=uid(),it={id,seq:++seq,name:file.name==='image.png'&&!path?'вставка-'+Date.now().toString(36)+'.png':file.name,path,size:file.size,status:'queued',customPct:null,customName:null,ext:extOf(file.name)};
  items.set(id,it);order.push(id);view();
  try{await DB.put('blobs',file,id+':o');await save(it)}catch{items.delete(id);order.pop();toast('Не хватает места в хранилище браузера');view();return}
  mkCard(it);thumb(it,file);pump()}
 items.forEach(paint);stats()}
async function walk(e,p,out){if(e.isFile){const f=await new Promise((a,b)=>e.file(a,b)).catch(()=>null);if(f)out.push({file:f,path:p})}
 else if(e.isDirectory){const rd=e.createReader(),base=p?p+'/'+e.name:e.name;let b;do{b=await new Promise((a,j)=>rd.readEntries(a,j)).catch(()=>[]);for(const c of b)await walk(c,base,out)}while(b.length)}}
async function fromDrop(dt){const ents=[...dt.items||[]].map(i=>i.kind==='file'&&i.webkitGetAsEntry?i.webkitGetAsEntry():null).filter(Boolean),fl=[...dt.files],out=[];
 if(ents.length){for(const e of ents)await walk(e,'',out)}else for(const f of fl)out.push({file:f,path:''});return out}
$$('[data-pick]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();$(b.dataset.pick==='dir'?'#fDir':'#fFiles').click()}));
$('#fFiles').onchange=e=>{const l=[...e.target.files].map(file=>({file,path:''}));e.target.value='';addFiles(l)};
$('#fDir').onchange=e=>{const l=[...e.target.files].map(file=>({file,path:(file.webkitRelativePath||'').split('/').slice(0,-1).join('/')}));e.target.value='';addFiles(l)};
const hasF=e=>e.dataTransfer&&[...e.dataTransfer.types].includes('Files');let dc=0;
addEventListener('dragenter',e=>{if(hasF(e)){dc++;$('#ov').hidden=false}});addEventListener('dragleave',()=>{dc=Math.max(0,dc-1);if(!dc)$('#ov').hidden=true});
addEventListener('dragover',e=>{if(hasF(e))e.preventDefault()});addEventListener('drop',()=>{dc=0;$('#ov').hidden=true},true);
addEventListener('drop',e=>{if(!hasF(e))return;e.preventDefault();dc=0;$('#ov').hidden=true;const p=fromDrop(e.dataTransfer);p.then(addFiles)});
addEventListener('paste',e=>{const fs=[...(e.clipboardData?e.clipboardData.files:[])].filter(isImg);if(fs.length){e.preventDefault();addFiles(fs.map(file=>({file,path:''})))}});
$('#hero').addEventListener('click',()=>$('#fFiles').click());$('#hero').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('#fFiles').click()}});
$('#hero').addEventListener('dragover',()=>$('#hero').classList.add('over'));['dragleave','drop'].forEach(v=>$('#hero').addEventListener(v,()=>$('#hero').classList.remove('over')));
// ---------- вид и статистика
function view(){const has=order.length>0;$('#hero').hidden=has;$('#work').hidden=!has}
function stats(){let n=0,d=0,e=0,o=0,r=0,b=0;items.forEach(it=>{n++;if(it.status==='done'){d++;o+=it.size;r+=it.resSize}else if(it.status==='error')e++;else b++});
 $('#stat').innerHTML=!n?'Добавьте фото':b?`Обработано <b>${d}</b> из ${n}`+(e?` · ошибок: ${e}`:''):`<b>${n}</b> фото · ${fb(o)} → <b>${fb(r)}</b> · экономия <b>${pc(o,r)>0?'−'+pc(o,r)+'%':'0%'}</b>`+(e?` · ошибок: ${e}`:'');
 $('#pgi').style.transform=`scaleX(${n?(d+e)/n:0})`;$('#dlAll').disabled=!d||zipping;$('#btnRetry').hidden=!e;$('#btnDelErr').hidden=!e;extra(n,d,e,o,r,b);
 const ss=[...sel].filter(i=>items.get(i)&&items.get(i).status==='done').length;$('#dlSel').hidden=!sel.size;$('#dlSel').textContent='Скачать выбранные ('+ss+')';$('#dlSel').disabled=!ss||zipping;$('#selAll').checked=n>0&&sel.size===n;
 if(needReload&&!b&&!zipping&&!locked&&!$('#cmp').open)location.reload()}
// ---------- ZIP
let zipping=false;
async function zipOf(ids){const F=await import('../vendor/fflate.js'),LIM=1024**3,res=[],used=new Set();
 const open=()=>{const bl=[];let ch=[],pend=0,size=0,fin;const done=new Promise(r=>fin=r);const z=new F.Zip((e,d,f)=>{if(e)throw e;ch.push(d);pend+=d.length;size+=d.length;if(pend>33554432||f){bl.push(new Blob(ch));ch=[];pend=0}if(f)fin(new Blob(bl,{type:'application/zip'}))});return{z,done,get size(){return size},n:0}};
 let cur=open(),k=0;
 for(const id of ids){const it=items.get(id);if(!it||it.status!=='done')continue;const b=await DB.get('blobs',id+':r');if(!b)continue;
  let p=(S.flat||!it.path?'':it.path.split('/').map(clean).join('/')+'/')+outName(it);
  if(used.has(p.toLowerCase())){const m=p.match(/^(.*?)(\.[^./]+)?$/);let i=2;while(used.has((m[1]+' ('+i+')'+(m[2]||'')).toLowerCase()))i++;p=m[1]+' ('+i+')'+(m[2]||'')}used.add(p.toLowerCase());
  if(cur.n&&cur.size+b.size>LIM){cur.z.end();res.push(cur.done);cur=open()}
  const f=new F.ZipPassThrough(p);f.mtime=Date.now();cur.z.add(f);f.push(new Uint8Array(await b.arrayBuffer()),true);cur.n++;k++;
  $('#stat').textContent='Архив: '+k+' из '+ids.length}
 if(cur.n){cur.z.end();res.push(cur.done)}return Promise.all(res)}
async function dlZip(ids){if(zipping)return;zipping=true;stats();try{const parts=await zipOf(ids);if(!parts.length){toast('Нет готовых фото');return}
  for(let i=0;i<parts.length;i++){dlBlob(parts[i],S.zipName+(parts.length>1?'-'+(i+1):'')+'.zip');if(i<parts.length-1)await new Promise(r=>setTimeout(r,700))}
  if(parts.length>1)toast('Архив разбит на части: '+parts.length)}
 catch(e){toast('Не удалось собрать архив: '+e.message)}finally{zipping=false;stats()}}
$('#dlAll').onclick=()=>dlZip(order);$('#dlSel').onclick=()=>dlZip(order.filter(i=>sel.has(i)));
// ---------- сравнение «до/после»
const stage=$('#stage'),zm=$('#zoom'),bf=$('#bf'),af=$('#af'),hd=$('#hd');let Vw={z:1,x:0,y:0,p:.5,bw:1,bh:1},urls=[];
function applyV(){hd.setAttribute('aria-valuenow',Math.round(Vw.p*100));zm.style.width=Vw.bw+'px';zm.style.height=Vw.bh+'px';zm.style.transform=`translate(${Vw.x}px,${Vw.y}px) scale(${Vw.z})`;af.style.clipPath=`inset(0 0 0 ${Vw.p*100}%)`;hd.style.transform=`translateX(${Vw.x+Vw.p*Vw.bw*Vw.z}px)`}
function fit(){const sw=stage.clientWidth,sh=stage.clientHeight,nw=bf.naturalWidth||af.naturalWidth||1,nh=bf.naturalHeight||af.naturalHeight||1,k=Math.min(sw/nw,sh/nh);Vw.bw=nw*k;Vw.bh=nh*k;Vw.z=1;Vw.x=(sw-Vw.bw)/2;Vw.y=(sh-Vw.bh)/2;applyV()}
function zoomAt(cx,cy,f){const nz=Math.min(40,Math.max(1,Vw.z*f)),r=nz/Vw.z;Vw.x=cx-(cx-Vw.x)*r;Vw.y=cy-(cy-Vw.y)*r;Vw.z=nz;applyV()}
let curId=null;async function openCmp(it){curId=it.id;urls.forEach(u=>URL.revokeObjectURL(u));const[o,r]=await Promise.all([DB.get('blobs',it.id+':o'),DB.get('blobs',it.id+':r')]);if(!r||!o)return toast('Результат ещё не готов');
 const ou=URL.createObjectURL(/\.svg$/i.test(it.name)&&o.type!=='image/svg+xml'?new Blob([o],{type:'image/svg+xml'}):o),ru=URL.createObjectURL(r);urls=[ou,ru];
 const sv=it.size-it.resSize;$('#cInfo').innerHTML=`<b>${stemOf(it)}.${it.ext}</b> · до ${fb(it.size)} → после <b>${fb(it.resSize)}</b> · экономия <span class="gain">${sv>0?fb(sv)+' (−'+pc(it.size,it.resSize)+'%)':'нет'}</span>`;
 $('#cNote').hidden=true;Vw.p=.5;let n=0;const go=()=>{if(++n===2)fit()};
 af.onload=go;bf.onload=go;bf.onerror=()=>{$('#cNote').hidden=false;Vw.p=0;bf.onerror=null;bf.src=ru};af.onerror=()=>{};
 bf.src=ou;af.src=ru;if(!$('#cmp').open)$('#cmp').showModal();requestAnimationFrame(()=>{if(bf.complete&&af.complete)fit()})}
$('#cx').onclick=()=>$('#cmp').close();$('#cmp').addEventListener('close',()=>{urls.forEach(u=>URL.revokeObjectURL(u));urls=[];bf.removeAttribute('src');af.removeAttribute('src');stats()});
$('#cmp').addEventListener('click',e=>{if(e.target.id==='cmp')$('#cmp').close()});
$('#zi').onclick=()=>zoomAt(stage.clientWidth/2,stage.clientHeight/2,1.5);$('#zo').onclick=()=>zoomAt(stage.clientWidth/2,stage.clientHeight/2,1/1.5);$('#zr').onclick=fit;
stage.addEventListener('wheel',e=>{e.preventDefault();const r=stage.getBoundingClientRect();zoomAt(e.clientX-r.left,e.clientY-r.top,Math.exp(-e.deltaY*.0018))},{passive:false});
stage.addEventListener('dblclick',fit);addEventListener('resize',()=>{if($('#cmp').open)fit()});
const ptr=new Map();let mode=null,pd0=0;
stage.addEventListener('pointerdown',e=>{stage.setPointerCapture(e.pointerId);ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(ptr.size===2){const[a,b]=[...ptr.values()];pd0=Math.hypot(a.x-b.x,a.y-b.y);mode='pinch'}else mode=e.target.closest('#hd')||Math.abs(e.clientX-stage.getBoundingClientRect().left-(Vw.x+Vw.p*Vw.bw*Vw.z))<24?'div':'pan';
 if(mode==='div')mv(e)});
function mv(e){const r=stage.getBoundingClientRect();Vw.p=Math.min(1,Math.max(0,(e.clientX-r.left-Vw.x)/(Vw.bw*Vw.z)));applyV()}
stage.addEventListener('pointermove',e=>{const p=ptr.get(e.pointerId);if(!p)return;
 if(mode==='pinch'&&ptr.size===2){ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});const[a,b]=[...ptr.values()],d=Math.hypot(a.x-b.x,a.y-b.y),r=stage.getBoundingClientRect();if(pd0)zoomAt((a.x+b.x)/2-r.left,(a.y+b.y)/2-r.top,d/pd0);pd0=d;return}
 if(mode==='div')mv(e);else if(mode==='pan'){Vw.x+=e.clientX-p.x;Vw.y+=e.clientY-p.y;applyV()}
 ptr.set(e.pointerId,{x:e.clientX,y:e.clientY})});
['pointerup','pointercancel'].forEach(v=>stage.addEventListener(v,e=>{ptr.delete(e.pointerId);if(!ptr.size)mode=null}));
$('#cmp').addEventListener('keydown',e=>{if(e.key==='ArrowLeft'){Vw.p=Math.max(0,Vw.p-.02);applyV()}if(e.key==='ArrowRight'){Vw.p=Math.min(1,Vw.p+.02);applyV()}});
// ---------- PWA
let dip;addEventListener('beforeinstallprompt',e=>{e.preventDefault();dip=e;$('#btnInstall').hidden=false});
$('#btnInstall').onclick=async()=>{if(!dip){toast('На iPhone и iPad: «Поделиться» → «На экран Домой»',null,null,8000);return}dip.prompt();await dip.userChoice;dip=null;$('#btnInstall').hidden=true};
addEventListener('appinstalled',()=>$('#btnInstall').hidden=true);
if(/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1))if(!(navigator.standalone||matchMedia('(display-mode: standalone)').matches))$('#btnInstall').hidden=false;
if('serviceWorker'in navigator){const had=!!navigator.serviceWorker.controller;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!needReload){needReload=true;toast('Обновление приложения…');stats()}});
 addEventListener('load',()=>navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(r=>{r.update().catch(()=>{});document.addEventListener('visibilitychange',()=>{if(!document.hidden)r.update().catch(()=>{})})}).catch(()=>{}))}
// ---------- вход по коду
let A=null,pend=null,abortW=null,hideT=0;
const lock=$('#lock'),box=$('#lbox'),cellsEl=$('#cells'),AK='auth';
const cs=[0,1,2,3,4].map(i=>{const e=document.createElement('input');e.type='password';e.inputMode='numeric';e.pattern='[0-9]*';e.maxLength=1;e.autocomplete='off';e.setAttribute('aria-label','Цифра '+(i+1));cellsEl.append(e);return e});
const inertAll=v=>$$('.top,main,#bar').forEach(e=>e.inert=v),code=()=>cs.map(c=>c.value).join(''),clr=()=>cs.forEach(c=>c.value=''),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join(''),unhex=h=>new Uint8Array(h.match(/../g).map(x=>parseInt(x,16)));
async function hashCode(c,salt,n){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(c),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:n},k,256))}
function shake(){cellsEl.classList.remove('shake');void cellsEl.offsetWidth;cellsEl.classList.add('shake')}
function show(t,s,o={}){clearTimeout(hideT);$('#lT').textContent=t;$('#lS').textContent=s||'';$('#lMsg').textContent='';$('#lRem').hidden=!o.rem;$('#lForgot').hidden=!o.forgot;$('#lCancel').hidden=!o.cancel;lock.hidden=false;box.hidden=false;void lock.offsetWidth;lock.classList.remove('out')}
function hideLock(){lock.classList.add('out');hideT=setTimeout(()=>{lock.hidden=true;box.hidden=true},260)}
const ask=(t,s,o={})=>new Promise(r=>{pend=r;show(t,s,o);cs.forEach(c=>c.disabled=false);clr();if(o.msg){$('#lMsg').textContent=o.msg;shake()}setTimeout(()=>cs[0].focus(),40)});
function full(){const c=code();if(pend&&c.length===5){const r=pend;pend=null;r(c)}}
function fill(d,i){if(!pend)return;d=d.slice(0,5);const s=d.length>=5?0:i;for(let k=0;k<d.length&&s+k<5;k++)cs[s+k].value=d[k];cs[Math.min(4,s+d.length)].focus();full()}
cs.forEach((e,i)=>{
 e.addEventListener('input',()=>{if(!pend){e.value='';return}const d=e.value.replace(/\D/g,'');if(d.length>1)return fill(d,i);e.value=d;if(d&&i<4)cs[i+1].focus();full()});
 e.addEventListener('keydown',ev=>{if(ev.key==='Backspace'&&!e.value&&i>0){cs[i-1].value='';cs[i-1].focus();ev.preventDefault()}else if(ev.key==='ArrowLeft'&&i>0){cs[i-1].focus();ev.preventDefault()}else if(ev.key==='ArrowRight'&&i<4){cs[i+1].focus();ev.preventDefault()}});
 e.addEventListener('paste',ev=>{ev.preventDefault();fill((ev.clipboardData.getData('text')||'').replace(/\D/g,''),i)});
 e.addEventListener('focus',()=>e.select())});
function waitLock(c){return new Promise(res=>{if(A.until<=Date.now())return res(true);show('Слишком много попыток','Подождите немного',{cancel:c});cs.forEach(x=>{x.disabled=true;x.value=''});
 const tick=()=>{const s=Math.ceil((A.until-Date.now())/1000);if(s<=0){clearInterval(iv);abortW=null;res(true)}else $('#lMsg').textContent='Повторить через '+s+' с'},iv=setInterval(tick,250);tick();abortW=()=>{clearInterval(iv);abortW=null;res(false)}})}
async function verify(t,o){for(;;){if(!await waitLock(o.cancel))return false;const c=await ask(t,'',o);if(c===null)return false;
 if(await hashCode(c,unhex(A.salt),A.it)===A.hash){A.fails=0;A.rounds=0;A.until=0;if('rem'in o)A.remember=$('#lChk').checked;await DB.put('kv',A,AK);return true}
 let lk=false;if(++A.fails>=5){A.fails=0;A.rounds=(A.rounds||0)+1;A.until=Date.now()+Math.min(300,30*2**(A.rounds-1))*1000;lk=true}
 await DB.put('kv',A,AK);$('#lMsg').textContent='Неверный код';shake();clr();cs[0].focus();if(lk)await sleep(600)}}
async function setup(o){let msg='';for(;;){const a=await ask('Придумай код из 5 цифр','Он закроет доступ к фото и настройкам на этом устройстве',{...o,msg});if(a===null)return null;
 const b=await ask('Повтори код','Введи те же 5 цифр ещё раз',o);if(b===null)return null;
 if(a===b){const salt=crypto.getRandomValues(new Uint8Array(16)),n=150000;return{salt:hex(salt),it:n,hash:await hashCode(a,salt,n),rem:$('#lChk').checked}}
 msg='Коды не совпали. Попробуй ещё раз'}}
const noGate=()=>{$('#acc').hidden=true;lock.hidden=true;locked=false};
async function gate(){
 if(!(window.crypto&&crypto.subtle))return noGate();
 let a;try{a=await DB.get('kv',AK)}catch{return noGate()}
 if(a&&a.salt&&a.hash&&a.remember){A=a;lock.hidden=true;locked=false;return}
 inertAll(true);
 if(a&&a.salt&&a.hash){A=a;await verify('Введите код',{rem:true,forgot:true})}
 else{const r=await setup({rem:true,forgot:false});A={salt:r.salt,hash:r.hash,it:r.it,remember:r.rem,fails:0,rounds:0,until:0};await DB.put('kv',A,AK)}
 locked=false;inertAll(false);hideLock()}
async function forget(){if(!confirm('Стереть профиль? Код, очередь фото, настройки и пресеты будут удалены без возможности восстановления.'))return;try{await DB.wipe('meta');await DB.wipe('blobs');await DB.wipe('kv')}catch{}location.reload()}
$('#lForgot').onclick=$('#aForgot').onclick=forget;
$('#lCancel').onclick=()=>{if(abortW)abortW();if(pend){const r=pend;pend=null;r(null)}};
$('#aOut').onclick=async()=>{if(!A)return;A.remember=false;try{await DB.put('kv',A,AK)}catch{}location.reload()};
$('#aChg').onclick=async()=>{if(!A||locked)return;inertAll(true);try{if(!await verify('Текущий код',{cancel:true}))return;const r=await setup({cancel:true});if(!r)return;Object.assign(A,{salt:r.salt,hash:r.hash,it:r.it});await DB.put('kv',A,AK);toast('Код изменён')}finally{inertAll(false);hideLock()}};
// ---------- v3: выбор, массовые действия, отмена, фильтр, шеринг, фон
let anchor=null,shiftF=false,F='',trash=[],trT=0,prevB=0,busyN=0,wl=null,wlP=false,bT=false;const T0=document.title;
const visible=id=>{const c=cards.get(id);return!!c&&!c.r.hidden};
function setSel(id,on){const c=cards.get(id);if(!c)return;on?sel.add(id):sel.delete(id);c.q('.pick input').checked=on;c.r.classList.toggle('sel',on)}
function pickSel(id,on,sh){if(sh&&anchor&&items.has(anchor)&&anchor!==id){const x=order.indexOf(anchor),y=order.indexOf(id);for(let i=Math.min(x,y);i<=Math.max(x,y);i++)if(visible(order[i]))setSel(order[i],on)}else setSel(id,on);anchor=id;stats()}
function selectAll(on){order.forEach(id=>{if(!on||visible(id))setSel(id,on)});stats()}
$('#selAll').onchange=e=>selectAll(e.target.checked);
function softRemove(ids){ids=ids.filter(i=>items.has(i));if(!ids.length)return;const s=new Set(ids);
 for(const id of ids){const c=cards.get(id);trash.push({it:items.get(id),c,u:thumbs.get(id)});items.delete(id);sel.delete(id);if(c)c.r.remove();cards.delete(id);thumbs.delete(id)}
 order=order.filter(x=>!s.has(x));anchor=null;items.forEach(paint);view();stats();clearTimeout(trT);trT=setTimeout(commitTrash,10000);toast('Удалено: '+ids.length,'Отменить',undo,10000)}
function commitTrash(){clearTimeout(trT);for(const{it,u}of trash){u&&URL.revokeObjectURL(u);DB.del('meta',it.id);DB.del('blobs',it.id+':o');DB.del('blobs',it.id+':r')}trash=[]}
function undo(){if(!trash.length)return;clearTimeout(trT);const back=trash;trash=[];
 for(const{it,c,u}of back){if(it.status==='busy'){it.status='queued';it.rev=(it.rev||0)+1}items.set(it.id,it);order.push(it.id);cards.set(it.id,c);u&&thumbs.set(it.id,u)}
 order.sort((x,y)=>items.get(x).seq-items.get(y).seq);
 back.sort((x,y)=>x.it.seq-y.it.seq);
 for(const{it,c}of back){const nx=order.slice(order.indexOf(it.id)+1).find(x=>cards.get(x).r.isConnected);nx?$('#grid').insertBefore(c.r,cards.get(nx).r):$('#grid').append(c.r)}
 back.forEach(({it})=>{save(it);paint(it)});items.forEach(paint);view();stats();pump();toast('Восстановлено: '+back.length)}
$('#flt').onchange=e=>{F=e.target.value;items.forEach(paint);stats()};
$('#btnRetry').onclick=()=>{items.forEach(it=>{if(it.status==='error'){it.status='queued';it.mem=1;save(it);paint(it)}});pump()};
$('#btnDelErr').onclick=()=>softRemove(order.filter(i=>items.get(i).status==='error'));
$('#btnClear').onclick=()=>softRemove([...order]);
$('#bDel').onclick=()=>softRemove([...sel]);
$('#bFmt').append(...[...$('#fmt').options].map(o=>new Option(o.text,o.value)));
$('#bPct').oninput=e=>{bT=true;$('#bO').textContent=e.target.value>=100?'Максимум':'−'+e.target.value+'%'};
const chg=it=>{if(it.status==='done'){if(it.doneSig!==sigOf(it))it.status='queued'}else if(it.status==='error')it.status='queued';save(it);paint(it)};
$('#bApply').onclick=()=>{const f=$('#bFmt').value;if(!bT&&!f)return toast('Выберите сжатие или формат');sel.forEach(id=>{const it=items.get(id);if(!it)return;if(bT)it.customPct=+$('#bPct').value;if(f)it.customFmt=f;chg(it)});pump();toast('Применено к выбранным: '+sel.size)};
$('#bReset').onclick=()=>{sel.forEach(id=>{const it=items.get(id);if(!it)return;it.customPct=null;it.customFmt=null;chg(it)});bT=false;$('#bFmt').value='';$('#bO').textContent='общее';pump();toast('Возвращены общие настройки')};
const wake=async on=>{try{if(on&&!wl&&!wlP&&navigator.wakeLock){wlP=true;try{wl=await navigator.wakeLock.request('screen');wl.addEventListener('release',()=>wl=null)}finally{wlP=false}}else if(!on&&wl){const x=wl;wl=null;x.release()}}catch{wl=null}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&busyN)wake(true)});
function extra(n,d,e,o,r,b){
 $('#sum').innerHTML=n?`<span class="chip ok">Готово: <b>${d}</b></span><span class="chip">В очереди: <b>${b}</b></span><span class="chip${e?' er':''}">Ошибок: <b>${e}</b></span><span class="chip sv">Сэкономлено: <b>${fb(Math.max(0,o-r))}</b>${o?' (−'+Math.max(0,pc(o,r))+'%)':''}</span>`:'';
 $('#bulk').hidden=!sel.size;$('#bN').textContent='Выбрано: '+sel.size;$('#selAll').indeterminate=sel.size>0&&sel.size<n;
 $('.pg').setAttribute('aria-valuenow',n?Math.round((d+e)/n*100):0);$('#dlDir').disabled=$('#shAll').disabled=!d||zipping;
 busyN=b;wake(b>0);document.title=b?`(${d+e}/${n}) IG img`:T0;
 if(prevB>0&&!b&&n)toast('Готово: '+d+' из '+n+(o>r?'. Сэкономлено '+fb(o-r)+' (−'+pc(o,r)+'%)':''),null,null,5000);prevB=b}
const doneIds=()=>{const s=order.filter(i=>sel.has(i));return s.length?s:order};
if(window.showDirectoryPicker)$('#dlDir').hidden=false;
try{if(navigator.canShare&&navigator.canShare({files:[new File([''],'a.jpg',{type:'image/jpeg'})]}))$('#shAll').hidden=false}catch{}
$('#shAll').onclick=async()=>{const ids=doneIds(),fs=[];let all=0;for(const id of ids){const it=items.get(id);if(!it||it.status!=='done')continue;all++;if(fs.length>=50)continue;const b=await DB.get('blobs',id+':r');if(b)fs.push(new File([b],outName(it),{type:b.type||'image/'+it.ext}))}
 if(!fs.length)return toast('Нет готовых фото');if(all>fs.length)toast('Отправляются первые 50 из '+all);
 try{await navigator.share({files:fs})}catch(e){if(e.name!=='AbortError')toast('Не удалось поделиться: '+e.message)}};
$('#dlDir').onclick=async()=>{if(zipping)return;let d;try{d=await showDirectoryPicker({mode:'readwrite'})}catch{return}
 zipping=true;stats();let k=0;const used=new Set();
 try{for(const id of doneIds()){const it=items.get(id);if(!it||it.status!=='done')continue;const b=await DB.get('blobs',id+':r');if(!b)continue;
   const base=(S.flat||!it.path?'':it.path.split('/').map(clean).join('/')+'/'),nm=outName(it);let p=base+nm,i=2;while(used.has(p.toLowerCase()))p=base+nm.replace(/(\.[^.]+)?$/,' ('+i++ +')$1');used.add(p.toLowerCase());
   let dir=d;const ps=p.split('/'),fn=ps.pop();for(const x of ps)dir=await dir.getDirectoryHandle(x,{create:true});
   const w=await(await dir.getFileHandle(fn,{create:true})).createWritable();await w.write(b);await w.close();k++;$('#stat').textContent='Сохранено: '+k}
  toast('Сохранено файлов: '+k)}catch(e){toast('Не удалось сохранить: '+e.message)}finally{zipping=false;stats()}};
const cgo=d=>{const ids=order.filter(i=>items.get(i).status==='done'),t=ids[ids.indexOf(curId)+d];if(t)openCmp(items.get(t))};
$('#cPrev').onclick=()=>cgo(-1);$('#cNext').onclick=()=>cgo(1);
$('#cmp').addEventListener('keydown',e=>{const k=e.key,cx=stage.clientWidth/2,cy=stage.clientHeight/2;
 if(k==='ArrowUp'||k==='PageUp'){e.preventDefault();cgo(-1)}else if(k==='ArrowDown'||k==='PageDown'){e.preventDefault();cgo(1)}
 else if(k==='+'||k==='='){zoomAt(cx,cy,1.5)}else if(k==='-'){zoomAt(cx,cy,1/1.5)}else if(k==='0')fit()});
addEventListener('keydown',e=>{if(locked||$('#cmp').open||e.target.closest('input[type=text],input[type=number],input:not([type]),select,textarea'))return;
 const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
 if(mod&&k==='a'){e.preventDefault();selectAll(true)}
 else if(mod&&k==='z'&&trash.length){e.preventDefault();undo()}
 else if(e.key==='Delete'&&sel.size){e.preventDefault();softRemove([...sel])}
 else if(e.key==='Escape'&&sel.size)selectAll(false)});
// ---------- старт
(async()=>{
 await gate();$('#stat').textContent='Загрузка…';
 try{S=san(await DB.get('kv','settings'));presets=await DB.get('kv','presets')||{};
  const ms=(await DB.all('meta')).sort((a,b)=>a.seq-b.seq);
  for(const m of ms){seq=Math.max(seq,m.seq);if(m.status==='busy'){if(m.mem){m.status='error';m.err='Не хватило памяти устройства'}else{m.mem=1;m.status='queued'}}items.set(m.id,m);order.push(m.id)}}catch{toast('Хранилище браузера недоступно: сохранение между сессиями отключено')}
 toUI();presetsUI();if(innerWidth<760)$('#panel').open=false;view();
 for(const id of order){const it=items.get(id);mkCard(it);const b=await DB.get('blobs',id+(it.status==='done'?':r':':o')).catch(()=>null);if(b)thumb(it,b)}
 items.forEach(paint);stats();if(order.length){navigator.storage&&navigator.storage.persist&&navigator.storage.persist().catch(()=>{});items.forEach(it=>{if(it.status==='done'&&it.doneSig!==sigOf(it))it.status='queued'});pump()}
})();
