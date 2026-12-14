'use strict';
const BrowserDesk=(()=>{
  const worker=new Worker('static/infer.js'),pending=new Map();
  let sequence=0,profiles,gallery,pack;
  worker.onmessage=({data})=>{const p=pending.get(data.id);if(p){pending.delete(data.id);if(data.error)p.reject(Error(data.error));else p.resolve(data.v);}};
  worker.onerror=e=>{for(const p of pending.values())p.reject(Error(e.message||'Browser worker failed.'));pending.clear();};
  function call(type,r,transfer=[]){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});worker.postMessage({id,type,r},transfer);});}
  async function manifest(name){const r=await fetch(name+'.json');if(!r.ok)throw Error('Missing '+name+' manifest.');return r.json();}
  const models=()=>profiles||(profiles=manifest('profiles').catch(e=>{profiles=null;throw e;}));
  const photos=()=>gallery||(gallery=manifest('gallery').catch(e=>{gallery=null;throw e;}));
  async function photo(name){const [path,offset,len]=(await photos())[name];
    if(pack?.path!==path)pack={path,data:fetch(path).then(r=>{if(!r.ok)throw Error('Could not load field photos.');return r.blob();})};
    const current=pack;try{return(await current.data).slice(offset,offset+len,'image/jpeg');}catch(e){if(pack===current)pack=null;throw e;}}
  function canvas(w,h){return Object.assign(document.createElement('canvas'),{width:w,height:h});}
  function tile(img,box,max){
    const [x,y,x1,y1]=box,w=x1-x,h=y1-y,s=Math.min(1,max/Math.max(w,h)),c=canvas(Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s)));
    c.getContext('2d').drawImage(img,x,y,w,h,0,0,c.width,c.height);return c;
  }
  function gray(a){const c=canvas(448,448),g=c.getContext('2d'),p=g.createImageData(448,448);
    for(let i=0;i<a.length;i++){const j=4*i;p.data[j]=p.data[j+1]=p.data[j+2]=a[i];p.data[j+3]=255;}g.putImageData(p,0,0);return c;}
  function resizeMask(mask,w,h){const c=canvas(w,h),g=c.getContext('2d');g.imageSmoothingEnabled=false;g.drawImage(mask,0,0,w,h);return c;}
  async function request(path,opts={}){
    const u=new URL(path,'https://local.invalid'),q=u.searchParams,route=u.pathname;
    if(route==='/profiles')return {options:(await models()).options,device:'Browser CPU'};
    if(route==='/gallery')return Object.keys(await photos());
    if(route==='/measure')return call('measure',JSON.parse(opts.body));
    const start=performance.now(),blob=q.has('photo')?await photo(q.get('photo')):opts.body;
    if(!blob||blob.size>20*1024*1024)throw Error('Choose a photo up to 20 MB.');
    let src;try{src=await createImageBitmap(blob,{imageOrientation:'from-image'});}catch{throw Error('Try a JPEG, PNG or WebP photo.');}
    try{
      if(src.width*src.height>32000000)throw Error('Choose a photo up to 32 megapixels.');
      const full=[0,0,src.width,src.height];
      if(route==='/preview')return {image:tile(src,full,1250).toDataURL('image/jpeg',.93),size:full.slice(2)};
      const box=q.has('box')?q.get('box').split(',').map(Number):full,[x,y,x1,y1]=box,w=x1-x,h=y1-y;
      if(!box.every(Number.isInteger)||w<=0||h<=0||x<0||y<0||x1>src.width||y1>src.height)throw Error('Invalid region.');
      const id=q.get('id'),profile=(await models()).options[id],useDefault=!q.has('threshold')||q.get('threshold')==='default',tau=useDefault?profile.tau:Number(q.get('threshold'));
      const c=tile(src,box,Infinity),rgba=c.getContext('2d').getImageData(0,0,w,h).data;c.width=c.height=1;
      const out=await call('predict',{id,tau,useDefault,w,h,rgba},[rgba.buffer]);
      const mask=gray(out.mask),prob=gray(out.prob).toDataURL('image/png'),base={profile,width:w,height:h,threshold:tau,default_threshold:useDefault,inference_ms:out.ms};
      if(route==='/review'){
        const v=tile(src,box,960);return {...base,image:v.toDataURL('image/jpeg',.93),grid:[v.width,v.height],score:prob,mask:resizeMask(mask,v.width,v.height).toDataURL('image/png')};
      }
      const v=tile(src,box,1600),g=v.getContext('2d'),pixels=g.getImageData(0,0,v.width,v.height),m=resizeMask(mask,v.width,v.height).getContext('2d').getImageData(0,0,v.width,v.height).data;
      for(let i=0;i<m.length;i+=4)if(m[i]){for(let k=0;k<3;k++)pixels.data[i+k]=.22*pixels.data[i+k]+.78*[255,88,54][k];}
      g.putImageData(pixels,0,0);
      return {...base,mask:mask.toDataURL('image/png'),prob,overlay:v.toDataURL('image/png'),native:w===448&&h===448?null:resizeMask(mask,w,h).toDataURL('image/png'),device:'Browser CPU',area:100*out.mask.reduce((a,b)=>a+Number(b>0),0)/out.mask.length,pipeline_ms:performance.now()-start};
    }finally{src.close();}
  }
  return {request};
})();
