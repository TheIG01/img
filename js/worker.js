if(!self.crossOriginIsolated){try{self.SharedArrayBuffer=undefined}catch{}}
// IG img — обработчик сжатия (Web Worker)
const V=f=>new URL('../vendor/'+f,import.meta.url).href;
const lf={locateFile:f=>V(f)};
const L={},R={};
const lib=n=>L[n]||(L[n]=import(V(n+'.js')));
const once=(k,f)=>R[k]||(R[k]=f());
const THR=0.985,THS=0.99,DS=1024,E=new TextEncoder();let TH=THR;
const MIME={jpg:'image/jpeg',png:'image/png',webp:'image/webp',avif:'image/avif',gif:'image/gif',svg:'image/svg+xml'};
const AUTO={jpeg:'jpeg',png:'png',webp:'webp',avif:'avif',heic:'jpeg',gif:'png',bmp:'png',tiff:'png'};
const ab=u=>u.byteOffset===0&&u.byteLength===u.buffer.byteLength?u.buffer:u.buffer.slice(u.byteOffset,u.byteOffset+u.byteLength);
const cat=a=>{let n=0;for(const x of a)n+=x.length;const o=new Uint8Array(n);let p=0;for(const x of a){o.set(x,p);p+=x.length}return o};
const be=(u,o)=>((u[o]<<24)|(u[o+1]<<16)|(u[o+2]<<8)|u[o+3])>>>0;
const str=(u,a,b)=>String.fromCharCode(...u.subarray(a,b));
// ---- кодеки
const jd=async b=>{const m=await lib('jpeg');await once('jd',()=>m.initDec(lf));return m.decode(b,{preserveOrientation:true})};
const je=async(i,o)=>{const m=await lib('jpeg');await once('je',()=>m.initEnc(lf));return new Uint8Array(await m.encode(i,o))};
const wd=async b=>{const m=await lib('webp');await once('wd',()=>m.initDec(lf));return m.decode(b)};
const we=async(i,o)=>{const m=await lib('webp');await once('we',()=>m.initEnc(lf));return new Uint8Array(await m.encode(i,o))};
const ad=async b=>{const m=await lib('avif');await once('ad',()=>m.initDec(lf));const r=await m.decode(b);if(!r)throw new Error('Не удалось прочитать AVIF');return r};
const ae=async(i,o)=>{const m=await lib('avif');await once('ae',()=>m.initEnc(lf));return new Uint8Array(await m.encode(i,o))};
const oxi=async(d,lv=2)=>{const o=await lib('oxipng');await once('ox',()=>o.init(V('squoosh_oxipng_bg.wasm')));return new Uint8Array(d instanceof ImageData?o.optimise_raw(d.data,d.width,d.height,lv,false,true):o.optimise(d,lv,false,true))};
const rsz=async(i,w,h)=>(await lib('resize')).resize(i,{width:w,height:h,method:'lanczos3'});
// ---- определение формата
function sniff(u){
 const s=(o,t)=>{for(let i=0;i<t.length;i++)if(u[o+i]!==t.charCodeAt(i))return false;return true};
 if(u[0]===255&&u[1]===216)return'jpeg';
 if(u[0]===137&&s(1,'PNG'))return'png';
 if(s(0,'GIF8'))return'gif';
 if(s(0,'RIFF')&&s(8,'WEBP'))return'webp';
 if(s(0,'BM'))return'bmp';
 if((s(0,'II')&&u[2]===42&&!u[3])||(s(0,'MM')&&!u[2]&&u[3]===42))return'tiff';
 if(s(4,'ftyp'))return /avif|avis/.test(str(u,8,Math.min(u.length,64)))?'avif':'heic';
 if(/<svg[\s>]/i.test(new TextDecoder().decode(u.subarray(0,Math.min(u.length,4096)))))return'svg';
 return null}
function anim(u,k){
 if(k==='gif'){let n=0;for(let i=0;i+2<u.length;i++)if(u[i]===0x21&&u[i+1]===0xF9&&u[i+2]===4&&++n>1)return true;return false}
 if(k==='png'){const h=str(u,0,Math.min(u.length,4096));return h.includes('acTL')}
 if(k==='webp')return str(u,12,16)==='VP8X'&&(u[20]&2)>0;
 if(k==='avif')return str(u,8,12)==='avis';
 return false}
// ---- метаданные
const crcT=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc=u=>{let c=-1;for(let i=0;i<u.length;i++)c=crcT[(c^u[i])&255]^(c>>>8);return(c^-1)>>>0};
const isSrgb=p=>p.length<4300&&/sRGB/.test(str(p,0,Math.min(p.length,600)));
async function readMeta(u,k,strip){
 const m={icc:null,tiff:null,q:null};
 try{
 if(k==='jpeg'){const parts=[];let p=2;
  while(p+4<u.length&&u[p]===255){const t=u[p+1];if(t===0xDA)break;if(t===0xD8||t===1||(t>=0xD0&&t<=0xD7)){p+=2;continue}
   const l=(u[p+2]<<8)|u[p+3],s=u.subarray(p,p+2+l);
   if(t===0xDB&&m.q==null&&(s[4]>>4)===0){let sum=0;for(let i=5;i<69;i++)sum+=s[i];const sc=sum/3688*100;m.q=Math.round(Math.max(1,Math.min(100,sc<=100?(200-sc)/2:5000/sc)))}
   if(t===0xE2&&str(s,4,15)==='ICC_PROFILE')parts.push([s[16],s.slice(18)]);
   if(t===0xE1&&!strip&&str(s,4,8)==='Exif')m.tiff=s.slice(10);
   p+=2+l}
  if(parts.length)m.icc=cat(parts.sort((a,b)=>a[0]-b[0]).map(x=>x[1]))}
 else if(k==='png'){let p=8;while(p<u.length){const l=be(u,p),t=str(u,p+4,p+8);
   if(t==='iCCP'){let i=p+8;while(u[i])i++;m.icc=(await lib('fflate')).unzlibSync(u.subarray(i+2,p+8+l))}
   if(t==='IDAT')break;p+=12+l}}
 else if(k==='webp'){let p=12;while(p+8<=u.length){const t=str(u,p,p+4),l=u[p+4]|(u[p+5]<<8)|(u[p+6]<<16)|(u[p+7]<<24);
   if(t==='ICCP')m.icc=u.slice(p+8,p+8+l);if(t==='EXIF'&&!strip)m.tiff=u.slice(p+8,p+8+l);p+=8+l+(l&1)}}
 }catch{}
 return m}
function fixOrient(t){try{const le=t[0]===0x49,g=(o,n)=>{let v=0;for(let i=0;i<n;i++)v|=t[o+(le?i:n-1-i)]<<(8*i);return v>>>0};
 const o=g(4,4),n=g(o,2);for(let i=0;i<n;i++){const e=o+2+i*12;if(g(e,2)===0x112){t[e+8]=le?1:0;t[e+9]=le?0:1}}}catch{}}
const seg=(m,pl)=>{const o=new Uint8Array(4+pl.length);o[0]=255;o[1]=m;o[2]=(pl.length+2)>>8;o[3]=(pl.length+2)&255;o.set(pl,4);return o};
function jpegMeta(u,icc,tiff){const s=[];
 if(tiff){fixOrient(tiff);const pl=cat([E.encode('Exif\0\0'),tiff]);if(pl.length<65530)s.push(seg(0xE1,pl))}
 if(icc&&!isSrgb(icc)){const n=Math.ceil(icc.length/65000);for(let i=0;i<n;i++)s.push(seg(0xE2,cat([E.encode('ICC_PROFILE\0'),new Uint8Array([i+1,n]),icc.subarray(i*65000,(i+1)*65000)])))}
 if(!s.length)return u;let p=2;if(u[2]===255&&u[3]===0xE0)p=4+((u[4]<<8)|u[5]);
 return cat([u.subarray(0,p),...s,u.subarray(p)])}
async function pngIcc(u,icc){if(!icc||isSrgb(icc))return u;const F=await lib('fflate');
 const d=cat([E.encode('ICC'),new Uint8Array([0,0]),F.zlibSync(icc)]),td=cat([E.encode('iCCP'),d]),ch=new Uint8Array(12+d.length),dv=new DataView(ch.buffer);
 dv.setUint32(0,d.length);ch.set(td,4);dv.setUint32(8+d.length,crc(td));return cat([u.subarray(0,33),ch,u.subarray(33)])}
function pngClean(u,strip){if(!strip)return u;const keep=['IHDR','PLTE','tRNS','IDAT','IEND','iCCP','sRGB','gAMA','cHRM','sBIT'],o=[u.subarray(0,8)];let p=8;
 while(p<u.length){const l=be(u,p);if(keep.includes(str(u,p+4,p+8)))o.push(u.subarray(p,p+12+l));p+=12+l}return cat(o)}
function webpAdd(u,icc,tiff){
 if(icc&&isSrgb(icc))icc=null;if(!icc&&!tiff)return u;
 const ch=(t,d)=>{const o=new Uint8Array(8+d.length+(d.length&1));o.set(E.encode(t));new DataView(o.buffer).setUint32(4,d.length,true);o.set(d,8);return o};
 const cs=[];let p=12;while(p+8<=u.length){const t=str(u,p,p+4),l=new DataView(u.buffer,u.byteOffset+p+4,4).getUint32(0,true);cs.push([t,u.subarray(p+8,p+8+l)]);p+=8+l+(l&1)}
 let x=cs[0][0]==='VP8X'?cs.shift()[1].slice():null;
 if(!x){const[t,d]=cs[0];let w,h,a=cs.some(c=>c[0]==='ALPH');
  if(t==='VP8L'){const b=d[1]|(d[2]<<8)|(d[3]<<16)|(d[4]<<24);w=(b&16383)+1;h=((b>>14)&16383)+1;a=(b>>>28&1)===1}
  else{w=((d[6]|(d[7]<<8))&16383);h=((d[8]|(d[9]<<8))&16383)}
  x=new Uint8Array(10);x[0]=a?16:0;const v=w-1,k=h-1;x[4]=v&255;x[5]=(v>>8)&255;x[6]=v>>16;x[7]=k&255;x[8]=(k>>8)&255;x[9]=k>>16}
 if(icc)x[0]|=32;if(tiff)x[0]|=8;
 const out=[ch('VP8X',x)];if(icc)out.push(ch('ICCP',icc));for(const[t,d]of cs)if(t!=='ICCP'&&t!=='EXIF')out.push(ch(t,d));if(tiff)out.push(ch('EXIF',tiff));
 const body=cat(out),r=new Uint8Array(12+body.length);r.set(E.encode('RIFF'));new DataView(r.buffer).setUint32(4,4+body.length,true);r.set(E.encode('WEBP'),8);r.set(body,12);return r}
// ---- пиксели
async function decodeAny(u,k){
 if(k==='png')return(await lib('png')).decode(ab(u));
 if(k==='jpeg')return jd(ab(u));if(k==='webp')return wd(ab(u));if(k==='avif')return ad(ab(u));
 if(k==='heic'){const l=await(await lib('heic')).default,im=new l.HeifDecoder().decode(u);if(!im||!im.length)throw new Error('Не удалось прочитать HEIC');
  const h=im[0],o=new ImageData(h.get_width(),h.get_height());await new Promise((a,b)=>h.display(o,r=>r?a():b(new Error('Не удалось прочитать HEIC'))));return o}
 if(k==='tiff'){const U=(await lib('utif')).default,b=ab(u),f=U.decode(b);if(!f.length)throw new Error('Не удалось прочитать TIFF');U.decodeImage(b,f[0]);const p=U.toRGBA8(f[0]);return new ImageData(new Uint8ClampedArray(p.buffer,p.byteOffset,p.length),f[0].width,f[0].height)}
 const bm=await createImageBitmap(new Blob([u])),c=new OffscreenCanvas(bm.width,bm.height),x=c.getContext('2d',{willReadFrequently:true});x.drawImage(bm,0,0);const r=x.getImageData(0,0,bm.width,bm.height);bm.close();return r}
const hasAlpha=d=>{for(let i=3;i<d.length;i+=4)if(d[i]<255)return true;return false};
function flat(i){const o=new ImageData(i.width,i.height),s=i.data,d=o.data;for(let j=0;j<s.length;j+=4){const a=s[j+3];d[j]=(s[j]*a+255*(255-a))/255;d[j+1]=(s[j+1]*a+255*(255-a))/255;d[j+2]=(s[j+2]*a+255*(255-a))/255;d[j+3]=255}return o}
const luma=d=>{const n=d.length>>2,o=new Uint8Array(n);for(let i=0,j=0;j<n;i+=4,j++)o[j]=(d[i]*77+d[i+1]*150+d[i+2]*29)>>8;return o};
function ssim(a,b,w,h){if(a.length!==b.length)return 0;const C1=6.5025,C2=58.5225;let s=0,n=0;
 for(let y=0;y+8<=h;y+=4)for(let x=0;x+8<=w;x+=4){let sa=0,sb=0,aa=0,bb=0,ab=0;
  for(let j=0;j<8;j++){let i=(y+j)*w+x;for(let k=0;k<8;k++,i++){const p=a[i],q=b[i];sa+=p;sb+=q;aa+=p*p;bb+=q*q;ab+=p*q}}
  const ma=sa/64,mb=sb/64;s+=((2*ma*mb+C1)*(2*(ab/64-ma*mb)+C2))/((ma*ma+mb*mb+C1)*(aa/64-ma*ma+bb/64-mb*mb+C2));n++}
 return n?s/n:1}
const same=(a,b)=>{if(!b||a.width!==b.width||a.height!==b.height)return false;const x=new Uint32Array(a.data.buffer,a.data.byteOffset,a.data.length>>2),y=new Uint32Array(b.data.buffer,b.data.byteOffset,b.data.length>>2);for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;return true};
// квантизация палитры (median cut + дизеринг Флойда–Стейнберга)
function quant(img,n){const{width:w,height:h,data:d}=img,B=1<<19,cnt=new Uint32Array(B),sum=new Float64Array(B*4);
 const key=(r,g,b,a)=>(r>>3)|((g>>3)<<5)|((b>>3)<<10)|((a>>4)<<15);
 for(let i=0;i<d.length;i+=4){const k=key(d[i],d[i+1],d[i+2],d[i+3]);cnt[k]++;sum[k*4]+=d[i];sum[k*4+1]+=d[i+1];sum[k*4+2]+=d[i+2];sum[k*4+3]+=d[i+3]}
 const ks=[];for(let k=0;k<B;k++)if(cnt[k])ks.push(k);
 const info=b=>{const mn=[255,255,255,255],mx=[0,0,0,0];let t=0;for(const k of b){const c=cnt[k];t+=c;for(let j=0;j<4;j++){const v=sum[k*4+j]/c;if(v<mn[j])mn[j]=v;if(v>mx[j])mx[j]=v}}let ch=0,r=0;for(let j=0;j<4;j++)if(mx[j]-mn[j]>r){r=mx[j]-mn[j];ch=j}return{b,ch,s:b.length>1?r*Math.sqrt(t):0,t}};
 const bx=[info(ks)];
 while(bx.length<n){let bi=-1,bs=0;bx.forEach((x,i)=>{if(x.s>bs){bs=x.s;bi=i}});if(bi<0)break;
  const x=bx[bi],c=x.ch;x.b.sort((p,q)=>sum[p*4+c]/cnt[p]-sum[q*4+c]/cnt[q]);let acc=0,m=0;for(;m<x.b.length-1;m++){acc+=cnt[x.b[m]];if(acc>=x.t/2)break}
  bx.splice(bi,1,info(x.b.slice(0,m+1)),info(x.b.slice(m+1)))}
 const pal=bx.map(x=>{let r=0,g=0,b=0,a=0,t=0;for(const k of x.b){r+=sum[k*4];g+=sum[k*4+1];b+=sum[k*4+2];a+=sum[k*4+3];t+=cnt[k]}return[r/t,g/t,b/t,a/t]});
 const map=new Int16Array(B).fill(-1),near=(r,g,b,a)=>{let bi=0,bd=1e18;for(let i=0;i<pal.length;i++){const p=pal[i],e=(p[0]-r)**2+(p[1]-g)**2+(p[2]-b)**2+(p[3]-a)**2*2;if(e<bd){bd=e;bi=i}}return bi};
 const o=new ImageData(w,h),od=o.data;let e0=new Float32Array((w+2)*3),e1=new Float32Array((w+2)*3);
 for(let y=0;y<h;y++){e1.fill(0);for(let x=0;x<w;x++){const i=(y*w+x)*4,j=(x+1)*3;
   const r=Math.max(0,Math.min(255,d[i]+e0[j])),g=Math.max(0,Math.min(255,d[i+1]+e0[j+1])),b=Math.max(0,Math.min(255,d[i+2]+e0[j+2])),a=d[i+3];
   const k=key(r|0,g|0,b|0,a);let pi=map[k];if(pi<0)pi=map[k]=near((k&31)*8+4,((k>>5)&31)*8+4,((k>>10)&31)*8+4,((k>>15)&15)*16+8);
   const p=pal[pi];od[i]=p[0];od[i+1]=p[1];od[i+2]=p[2];od[i+3]=Math.round(p[3]);
   const er=(r-od[i])*.85,eg=(g-od[i+1])*.85,eb=(b-od[i+2])*.85;
   e0[j+3]+=er*7/16;e0[j+4]+=eg*7/16;e0[j+5]+=eb*7/16;e1[j-3]+=er*3/16;e1[j-2]+=eg*3/16;e1[j-1]+=eb*3/16;e1[j]+=er*5/16;e1[j+1]+=eg*5/16;e1[j+2]+=eb*5/16;e1[j+3]+=er/16;e1[j+4]+=eg/16;e1[j+5]+=eb/16}
  const t=e0;e0=e1;e1=t}
 return o}
// быстрый поиск качества: SSIM на уменьшенной яркостной копии, затем проверка на полном размере
const dc=new WeakMap(),dn=(l,w,h)=>{let r=dc.get(l);if(!r){const f=Math.ceil(Math.max(w,h)/DS);if(f<2)r={d:l,w,h};else{const nw=Math.floor(w/f),nh=Math.floor(h/f),o=new Uint8Array(nw*nh),n=f*f;for(let y=0;y<nh;y++)for(let x=0;x<nw;x++){let s=0;for(let j=0;j<f;j++){let i=(y*f+j)*w+x*f;for(let k=0;k<f;k++)s+=l[i++]}o[y*nw+x]=s/n}r={d:o,w:nw,h:nh}}dc.set(l,r)}return r};
const Q=(ref,u8,dl,W,H)=>({u8,ss:async()=>{const c=await dl(),a=dn(ref,W,H),b=dn(c,W,H);return ssim(a.d,b.d,a.w,a.h)},fs:async()=>ssim(ref,await dl(),W,H)});
async function search(lo,hi,enc,goal,g,st){const c=new Map(),get=async q=>{if(!c.has(q))c.set(q,await enc(q));return c.get(q)};
 const ok=async q=>{const r=await get(q);if(r.s==null)r.s=await r.ss();return r.s>=TH};
 let a=lo,b=hi;if(g>lo&&g<hi){if(await ok(g))b=g;else a=g}
 while(b-a>1){const m=(a+b)>>1;if(await ok(m))b=m;else a=m}
 let q=b;
 for(let t=0;t<3&&q<hi;t++){const r=await get(q);if(r.f==null)r.f=(TH===THR&&r.s!=null)?r.s:await r.fs();if(r.f>=THR)break;q=Math.min(hi,q+st)}
 if(goal&&(await get(q)).u8.length<=goal){let a2=q,h=hi;if((await get(h)).u8.length<=goal)a2=h;else while(h-a2>1){const m=(a2+h)>>1;if((await get(m)).u8.length<=goal)a2=m;else h=m}q=a2}
 return{u8:(await get(q)).u8,q}}
function svg(u,strip){let s=new TextDecoder().decode(u);
 if(strip)s=s.replace(/<!--[\s\S]*?-->/g,'').replace(/<metadata[\s\S]*?<\/metadata>/gi,'').replace(/\s(?:inkscape|sodipodi):[\w-]+="[^"]*"/g,'').replace(/<sodipodi:[^>]*\/>/g,'');
 s=s.replace(/<\?xml[\s\S]*?\?>/g,'').replace(/<!DOCTYPE[^>\[]*>/gi,'').replace(/>\s+</g,'><').replace(/\s{2,}/g,' ').trim();
 const o=E.encode(s);return o.length>=u.length?keep(u,'svg'):{u8:o,ext:'svg',identical:true}}
const keep=(u,k,note)=>({u8:u,ext:k==='jpeg'?'jpg':k,identical:true,kept:true,note});
// ---- основной конвейер
async function run(buf,o){
 const u=new Uint8Array(buf),kind=sniff(u);if(!kind)throw new Error('Не удалось определить формат файла');
 const orig=u.length,lossless=o.mode==='lossless',strip=!o.keep;
 if(kind==='svg')return svg(u,strip);
 if(anim(u,kind))return keep(u,kind,'Анимация сохранена без изменений');
 const want=o.fmt==='auto'?AUTO[kind]:o.fmt,meta=await readMeta(u,kind,strip);
 if(kind==='png'&&lossless&&!o.maxSide&&want==='png'){const r=await oxi(pngClean(u,strip),3);return r.length>=orig?keep(u,kind):{u8:r,ext:'png',identical:true}}
 let img=await decodeAny(u,kind),resized=false;const mx=Math.max(img.width,img.height);
 if(o.maxSide>0&&mx>o.maxSide){const k=o.maxSide/mx;img=await rsz(img,Math.max(1,Math.round(img.width*k)),Math.max(1,Math.round(img.height*k)));resized=true}
 const{width:W,height:H}=img,alpha=hasAlpha(img.data),goal=!lossless&&o.pct<100?orig*(1-o.pct/100):0;
 TH=Math.max(W,H)>DS?THS:THR;let lum=null;const lo=()=>lum||(lum=luma(img.data));
 const enc={
  async jpeg(){const f=alpha?flat(img):img;
   if(lossless){const q=kind==='jpeg'&&meta.q?Math.max(40,Math.min(99,meta.q)):95;return{u8:jpegMeta(await je(f,kind==='jpeg'?{quality:q,quant_table:0}:{quality:q}),meta.icc,meta.tiff),ext:'jpg'}}
   const lm=alpha?luma(f.data):lo(),hi=Math.min(95,kind==='jpeg'&&meta.q?Math.max(40,meta.q):95);
   const r=await search(25,hi,async q=>{const b=await je(f,{quality:q});return Q(lm,b,async()=>luma((await jd(ab(b))).data),W,H)},goal,80,3);
   return{u8:jpegMeta(r.u8,meta.icc,meta.tiff),ext:'jpg'}},
  async webp(){
   if(lossless){const t=webpAdd(await we(img,{lossless:1,exact:1,quality:75,method:4}),meta.icc,meta.tiff);return{u8:t,ext:'webp',chk:async()=>same(img,await wd(ab(t)))}}
   const r=await search(25,95,async q=>{const b=await we(img,{quality:q,method:4});return Q(lo(),b,async()=>luma((await wd(ab(b))).data),W,H)},goal,78,3);
   return{u8:webpAdd(r.u8,meta.icc,meta.tiff),ext:'webp'}},
  async avif(){
   if(lossless){const b=await ae(img,{lossless:true,speed:8});return{u8:b,ext:'avif',chk:async()=>same(img,await ad(ab(b)))}}
   const r=await search(20,90,async q=>{const b=await ae(img,{quality:q,speed:8});return Q(lo(),b,async()=>luma((await ad(ab(b))).data),W,H)},goal,55,3);
   return{u8:r.u8,ext:'avif'}},
  async png(){const li=await pngIcc(await oxi(img,2),meta.icc);if(lossless)return{u8:li,ext:'png',identical:!resized};
   const NS=[8,12,16,24,32,48,64,96,128,192,256];
   const r=await search(0,NS.length-1,async i=>{const qi=quant(img,NS[i]);return Q(lo(),await oxi(qi,2),async()=>luma(qi.data),W,H)},goal,5,1);
   const qp=await pngIcc(r.u8,meta.icc);return qp.length<li.length?{u8:qp,ext:'png'}:{u8:li,ext:'png',identical:!resized}}};
 const gfx=/^(png|gif|bmp|tiff)$/.test(kind),list=want==='best'?(lossless&&kind==='jpeg'?['jpeg']:['webp',...(W*H>3.6e7?[]:['avif']),...(gfx||lossless?['png']:[]),...(alpha||(lossless&&kind!=='jpeg')?[]:['jpeg'])]):[want];
 let best=null;for(const f of list){const r=await enc[f]();if(!best||r.u8.length<best.u8.length)best=r}
 if(lossless&&best.chk)best.identical=resized?false:await best.chk();
 if(!resized&&best.u8.length>=orig)return keep(u,kind);
 const out={u8:best.u8,ext:best.ext,identical:!!best.identical,w:W,h:H,mp:W*H};
 if(goal){const rc=Math.round((1-best.u8.length/orig)*100);if(rc<o.pct){out.goal=o.pct;out.reached=Math.max(0,rc)}}
 return out}
self.onmessage=async e=>{const{id,buf,opts}=e.data;
 try{const r=await run(buf,opts),u=r.u8,b=u.byteOffset===0&&u.byteLength===u.buffer.byteLength?u.buffer:u.slice().buffer;
  self.postMessage({id,ok:1,res:{buf:b,ext:r.ext,mime:MIME[r.ext],identical:!!r.identical,kept:!!r.kept,note:r.note||'',goal:r.goal||0,reached:r.reached||0,w:r.w||0,h:r.h||0,mp:r.mp||0}},[b])}
 catch(err){self.postMessage({id,ok:0,error:String(err&&err.message||err)})}};
