'use strict';
importScripts('../runtime/ort.wasm.min.js','geometry.js');
const root=new URL('../',location.href), G=448, N=G*G;
ort.env.wasm.wasmPaths=new URL('runtime/',root).href;
ort.env.wasm.numThreads=1;
let catalog, sessions=new Map();
async function load(key){
  if(sessions.has(key))return sessions.get(key);
  const asset=catalog.assets[key], bytes=new Uint8Array(asset.bytes);
  let pos=0;
  for(const part of asset.parts){
    const res=await fetch(new URL(part,root));
    if(!res.ok)throw Error('Could not load '+part);
    const a=new Uint8Array(await res.arrayBuffer());bytes.set(a,pos);pos+=a.length;
  }
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if(pos!==bytes.length||Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')!==asset.sha256)throw Error('Incomplete model file. Refresh and retry.');
  const s=await ort.InferenceSession.create(bytes,{executionProviders:['wasm']});sessions.set(key,s);return s;
}
function weights(n){
  const scale=n/G, r=Math.max(1,scale);
  return Array.from({length:G},(_,i)=>{
    const mid=(i+.5)*scale, a=Math.max(0,Math.floor(mid-r+.5)),b=Math.min(n,Math.floor(mid+r+.5));
    const v=Array.from({length:b-a},(_,j)=>Math.max(0,1-Math.abs((j+a+.5-mid)/r)));
    const sum=v.reduce((a,b)=>a+b,0);return [a,v.map(x=>Math.round(4194304*x/sum))];
  });
}
function prepare({rgba,w,h}){
  const wx=weights(w),wy=weights(h),tmp=new Uint8Array(h*G*3),out=new Float32Array(3*N),gray=new Float32Array(N);
  const norm=[.485,.456,.406],std=[.229,.224,.225];
  for(let y=0;y<h;y++)for(let x=0;x<G;x++){
    const [a,v]=wx[x],s=[2097152,2097152,2097152];
    for(let j=0;j<v.length;j++){let i=(y*w+a+j)*4;for(let c=0;c<3;c++)s[c]+=rgba[i+c]*v[j];}
    for(let c=0;c<3;c++)tmp[(y*G+x)*3+c]=Math.min(255,Math.floor(s[c]/4194304));
  }
  for(let y=0;y<G;y++)for(let x=0;x<G;x++){
    const [a,v]=wy[y],s=[2097152,2097152,2097152];
    for(let j=0;j<v.length;j++){let i=((a+j)*G+x)*3;for(let c=0;c<3;c++)s[c]+=tmp[i+c]*v[j];}
    const rgb=s.map(v=>Math.min(255,Math.floor(v/4194304))),i=y*G+x;
    for(let c=0;c<3;c++)out[c*N+i]=(Math.fround(rgb[c]/255)-Math.fround(norm[c]))/Math.fround(std[c]);
    gray[i]=Math.floor((19595*rgb[0]+38470*rgb[1]+7471*rgb[2]+32768)/65536)/255;
  }
  return {input:new ort.Tensor('float32',out,[1,3,G,G]),gray};
}
function blur(a,width){
  const reflect=i=>i<0?-i:i>=G?2*G-i-2:i;
  const r=width>>1,tmp=new Float64Array(N), out=new Float32Array(N);
  for(let y=0;y<G;y++)for(let x=0;x<G;x++){
    let z=0;for(let d=-r;d<=r;d++)z+=a[y*G+reflect(x+d)];tmp[y*G+x]=z;
  }
  for(let y=0;y<G;y++)for(let x=0;x<G;x++){
    let z=0;for(let d=-r;d<=r;d++)z+=tmp[reflect(y+d)*G+x];out[y*G+x]=z/(width*width);
  }
  return out;
}
function logistic(head,maps,gray){
  const f={},F=Math.fround;
  for(let j=0;j<maps.length;j++){
    const p=maps[j];f[j+'p']=p;f[j+'logit']=p.map(x=>Math.log(F(F(x+1/255)/F(1-x+1/255))));
    for(const w of [3,9])if(head.columns.includes(j+'mean'+w))f[j+'mean'+w]=blur(p,w);
  }
  if(maps.length===2)f.agreement=maps[0].map((a,i)=>Math.min(a,maps[1][i]));
  for(const w of [5,15])if(head.columns.includes('dark'+w)){
    const mu=blur(gray,w),sq=blur(gray.map(x=>x*x),w);
    f['dark'+w]=mu.map((x,i)=>Math.max(-4,Math.min(4,(x-gray[i])/Math.sqrt(Math.max(0,sq[i]-F(x*x))+.0004))));
  }
  const z=new Float32Array(N).fill(head.bias);
  for(let j=0;j<head.columns.length;j++){
    const col=f[head.columns[j]],k=F(head.weights[j]);for(let i=0;i<N;i++)z[i]+=F(k*col[i]);
  }
  return z.map(v=>1/(1+Math.exp(-v)));
}
function roundEven(v){const lo=Math.floor(v);return v-lo===.5?lo+lo%2:Math.round(v);}
async function predict(r){
  if(!catalog)catalog=await(await fetch(new URL('profiles.json',root))).json();
  const p=catalog.options[r.id],keys=p.names.map(n=>p.ds+'-'+p.seed+'-'+n);
  const needed=p.head?[...keys,p.head]:keys;
  for(const [k,s] of sessions)if(!needed.includes(k)){await s.release();sessions.delete(k);}
  for(const k of needed)await load(k);
  const {input,gray}=prepare(r),start=performance.now(),maps=[];
  for(const k of keys){const result=await sessions.get(k).run({input});maps.push(Float32Array.from(result.output.data,v=>v/255));}
  let s=maps[0];
  if(p.head){
    const data=new Float32Array(maps.length*N);maps.forEach((m,j)=>data.set(m,j*N));
    s=(await sessions.get(p.head).run({maps:new ort.Tensor('float32',data,[1,maps.length,G,G])})).output.data;
  }else if(p.logistic)s=logistic(p.logistic,maps,gray);
  else if(p.method==='minimum')s=s.map((v,i)=>Math.min(v,maps[1][i]));
  else if(p.method==='mean')s=s.map((v,i)=>(v+maps[1][i])/2);
  const prob=new Uint8Array(N),mask=new Uint8Array(N),tau=Math.fround(r.tau);
  const cutoff=p.logistic&&r.useDefault?p.logistic.cutoff:Math.fround(255*r.tau);
  for(let i=0;i<N;i++){
    prob[i]=roundEven(Math.fround(s[i]*255));mask[i]=(p.logistic?prob[i]>cutoff:s[i]>tau)?255:0;
  }
  return {prob,mask,ms:performance.now()-start};
}
let queue=Promise.resolve();
onmessage=({data})=>{queue=queue.then(async()=>{
  try{const v=data.type==='measure'?measure(data.r):await predict(data.r);
    postMessage({id:data.id,v},v.mask?[v.mask.buffer,v.prob.buffer]:[]);
  }catch(e){postMessage({id:data.id,error:String(e.message||e)});}
});};
