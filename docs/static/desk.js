'use strict';
const $=id=>document.getElementById(id), can=$('canvas'), ctx=can.getContext('2d');
const headers={'X-Crack-App':'local'}, status=s=>$('status').textContent=s;
let options={}, source=null, full=null, size=null, box=null, result=null, base=null, pred=null, ref=null;
let origin=null, dirty=false, history=[], tool='view', drag=null, epoch=0, measureEpoch=0, stats=null, measured=null, defaultTau=true;
const selected=()=>options[$('model').value];
const makeCanvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const image=url=>new Promise((ok,no)=>{const im=new Image();im.onload=()=>ok(im);im.onerror=()=>no(Error('Could not read image.'));im.src=url;});
function menu(id,items,prefer){const el=$(id);el.replaceChildren(...items.map(([v,t])=>new Option(t,v)));if([...el.options].some(o=>o.value===String(prefer)))el.value=prefer;}
const unique=xs=>[...new Set(xs)].map(v=>[v,v]);
const json=(path,opts)=>BrowserDesk.request(path,opts);
function postSource(url,params={}){
 if(source.gallery)params.photo=source.name;
 return json(url+'?'+new URLSearchParams(params),{method:'POST',headers,body:source.gallery?null:source.file});
}
function safe(fn){return async(...a)=>{try{await fn(...a);}catch(e){status(e.message);}};}
function protect(){return !dirty||window.confirm('Leave this region and discard unsaved reference edits?');}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
function clearReference(){ref=null;origin=null;dirty=false;history=[];updateRef();}
function updateRef(){
 $('refState').textContent=origin?(origin.description+(dirty?' · Unsaved reference':' · Reference ready')):'Start a reference or load a saved binary mask to compare.';
 for(const id of ['brush','erase','saveGT','saveNative'])$(id).disabled=!ref;
 $('undo').disabled=!history.length;
}
function clearPrediction(keepRef=false){result=base=pred=null;stats=measured=null;++measureEpoch;
 if(!keepRef)clearReference();
 $('timing').textContent='';refreshStats();sync();}
function sync(){
 for(const id of ['copy','blank','saveModel','saveScore','saveView'])$(id).disabled=!pred;
 for(const id of ['csv','export'])$(id).disabled=!measured;
 for(const id of ['run','roi','whole','ruler'])$(id).disabled=!full;
 $('which').options[1].disabled=!ref;
 if(!ref)$('which').value='model';
}
function setTool(t){tool=t;drag=null;for(const [id,k] of [['roi','roi'],['ruler','ruler'],['brush','brush'],['erase','erase']])$(id).setAttribute('aria-pressed',String(k===t));}
function showSource(){setTool('view');$('view').value='source';draw();}
function profiles(level){
 const entries=Object.entries(options);const old=selected()?.method;
 if(level===0)menu('ds',unique(entries.map(([,v])=>v.ds)),'DeepCrack');
 const ds=entries.filter(([,v])=>v.ds===$('ds').value);
 if(level<=1)menu('seed',unique(ds.map(([,v])=>String(v.seed))),$('seed').value);
 const items=ds.filter(([,v])=>v.seed==$('seed').value);
 if(level<=2)menu('model',items.map(([k,v])=>[k,v.label]),items.find(([,v])=>v.method===old)?.[0]??items.find(([,v])=>v.method==='residual_pair')?.[0]);
 setDefault();
}
function setDefault(){defaultTau=true;$('tau').value=selected().tau;$('tauValue').value=Number(selected().tau).toFixed(3)+' · default';}
async function loadSource(s){
 if(!protect()){if(source?.gallery)$('gallery').value=source.name;return;}
 const n=++epoch; source=s;full=size=box=null;clearPrediction();setTool('view');ctx.clearRect(0,0,can.width,can.height);
 $('photoName').textContent=s.name;$('dimensions').textContent='';$('scale').value='';$('note').value='';
 status('Opening photo…');let v=await postSource('/preview');let im=await image(v.image);if(n!==epoch)return;
 full=im;size=v.size;box=[0,0,...size];showSource();sync();await run();
}
async function maskArray(url){
 const im=await image(url), c=makeCanvas(im.width,im.height), g=c.getContext('2d');g.drawImage(im,0,0);
 const pixels=g.getImageData(0,0,c.width,c.height).data, bits=new Uint8Array(c.width*c.height);
 for(let i=0;i<bits.length;i++)bits[i]=Number(pixels[4*i]>=128);return bits;
}
async function run(){
 if(!full)return;const n=++epoch;
 clearPrediction(true);setTool('view');$('view').value='source';draw();status('Running the selected model… The first use loads its weights.');
 const data=await postSource('/review',{id:$('model').value,threshold:defaultTau?'default':$('tau').value,box:box.join(',')});
 const [im,bits]=await Promise.all([image(data.image),maskArray(data.mask)]);if(n!==epoch)return;
 result=data;base=im;pred=bits;$('view').value='model';draw();sync();updateRef();
 $('timing').textContent='Inference and fusion · '+result.inference_ms.toFixed(1)+' ms';
 status('Prediction ready. Draw or import a reference to compare masks.');await analyze();
}
function draw(){
 if(!full)return;const view=$('view').value;
 const srcView=view==='source'||!base;const im=srcView?full:base;
 if(can.width!==im.width||can.height!==im.height){can.width=im.width;can.height=im.height;}
 ctx.drawImage(im,0,0);
 if(srcView){
   if(!size||!box)return;
   ctx.save();ctx.scale(can.width/size[0],can.height/size[1]);
   const b=tool==='roi'&&drag?[...drag.start,...drag.end]:box;
   ctx.strokeStyle='#75daff';ctx.lineWidth=3*size[0]/can.width;ctx.strokeRect(b[0],b[1],b[2]-b[0],b[3]-b[1]);
   if(tool==='ruler'&&drag){ctx.strokeStyle='#ffe08a';ctx.beginPath();ctx.moveTo(...drag.start);ctx.lineTo(...drag.end);ctx.stroke();}
   ctx.restore();
 }else if(pred){
   const pix=ctx.getImageData(0,0,can.width,can.height);const p=pix.data;
   for(let i=0;i<pred.length;i++){
     const j=i*4, m=pred[i], r=ref?.[i];
     if(view==='mask'){p[j]=p[j+1]=p[j+2]=255*m;continue;}
     let rgb;
     if(view==='model'&&m)rgb=[25,158,255];
     if(view==='reference'&&r)rgb=[115,91,255];
     if(view==='diff'&&(m||r))rgb=m&&r?[191,227,255]:m?[255,150,62]:[201,113,255];
     if(rgb)for(let k=0;k<3;k++)p[j+k]=Math.round(.30*p[j+k]+.70*rgb[k]);
   }ctx.putImageData(pix,0,0);
 }
 $('dimensions').textContent=size.join(' × ')+' px  ·  Region ['+box.join(', ')+']';
 $('legend').textContent=({source:'Cyan rectangle · inference region',model:'Blue · predicted crack',reference:'Violet · reference crack',diff:'Ice blue · agreement   /   Orange · model only   /   Violet · reference only',mask:'White · predicted crack'})[view];
}
function point(e,native){
 const rect=can.getBoundingClientRect(),dims=native?size:[can.width,can.height];
 return [e.clientX-rect.left,e.clientY-rect.top].map((x,i)=>Math.max(0,Math.min(dims[i]-(native?0:1),Math.floor(x*dims[i]/[rect.width,rect.height][i]))));
}
function brushLine(a,b){
 const [w,h]=result.grid;const radius=Math.max(1,Math.min(100,Math.round(Number($('radius').value))||1));
 const steps=Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])));
 for(let k=0;k<=steps;k++){
   const x=Math.round(a[0]+(b[0]-a[0])*k/steps),y=Math.round(a[1]+(b[1]-a[1])*k/steps);
   for(let dy=Math.max(-radius,-y);dy<=Math.min(radius,h-1-y);dy++){
     const dx=Math.floor(Math.sqrt(radius*radius-dy*dy));
     ref.fill(tool==='brush'?1:0,(y+dy)*w+Math.max(0,x-dx),(y+dy)*w+Math.min(w,x+dx+1));
   }
 }dirty=true;
}
can.onpointerdown=e=>{
 if(!full||tool==='view'||e.button!==0||drag)return;
 const native=['roi','ruler'].includes(tool);if(!native&&(!ref||!pred))return;
 const pt=point(e,native);can.setPointerCapture(e.pointerId);drag={id:e.pointerId,start:pt,end:pt};
 if(!native){history.push(ref.slice());if(history.length>16)history.shift();brushLine(pt,pt);updateRef();}draw();
};
can.onpointermove=e=>{if(!drag||e.pointerId!==drag.id)return;const native=['roi','ruler'].includes(tool),pt=point(e,native);
 if(!native)brushLine(drag.end,pt);drag.end=pt;draw();};
async function finish(e,cancel=false){
 if(!drag||drag.id!==e.pointerId)return;
 const t=tool, native=['roi','ruler'].includes(t),a=drag.start,b=cancel?drag.end:point(e,native);
 if(!native&&!cancel)brushLine(drag.end,b);
 drag=null;if(can.hasPointerCapture(e.pointerId))can.releasePointerCapture(e.pointerId);
 if(native&&cancel){draw();return;}
 if(t==='roi'){
   const sel=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];
   if(sel[2]-sel[0]<4||sel[3]-sel[1]<4){draw();status('Drag a rectangle at least four source pixels wide and high.');return;}
   if(!protect()){draw();return;}box=sel;clearReference();await run();
 }else if(t==='ruler'){
   const px=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(px>=2){const val=prompt('Known length of this line on the surface (mm)');if(val!==null&&+val>0&&Number.isFinite(+val))$('scale').value=String(+val/px);}
   setTool('view');draw();await analyze();
 }else{draw();await analyze();}
}
can.onpointerup=safe(e=>finish(e));can.onpointercancel=safe(e=>finish(e,true));
function startReference(kind){
 if(!pred||!protect())return;
 ref=kind==='model'?pred.slice():new Uint8Array(pred.length);
 origin=kind==='model'?{description:'Model-assisted reference',profile:result.profile,threshold:result.threshold}:{description:'Manually drawn reference'};
 dirty=true;history=[];editTool('brush');updateRef();sync();analyze().catch(e=>status(e.message));
}
function editTool(t){if(!ref||!pred)return;setTool(t);$('view').value='reference';draw();}
function pack(arr){const bytes=new Uint8Array(Math.ceil(arr.length/8));for(let i=0;i<arr.length;i++)if(arr[i])bytes[i>>3]|=1<<(i%8);
 let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
function cards(id,rows){
 const el=$(id);el.replaceChildren(...rows.map(([label,value])=>{const d=document.createElement('div');d.className='reading';const span=document.createElement('span'),b=document.createElement('b');span.textContent=label;b.textContent=value;d.append(span,b);return d;}));
}
function refreshStats(){
 const g=stats?.[$('which').value],a=stats?.agreement, unit=g?.unit||'px';
 const n=(v,s='',mult=1)=>v==null?'—':(v*mult).toLocaleString(undefined,{maximumFractionDigits:2})+s;
 cards('geometry',[['Crack coverage',n(g?.coverage,'%')],['Projected area',n(g?.area,' '+unit+'²')],['Centerline length',n(g?.length,' '+unit)],['Mean width',n(g?.mean_width,' '+unit)],['Connected regions',n(g?.components)]]);
 cards('metrics',['dice','iou','precision','recall'].map((k,i)=>[['Dice','IoU','Precision','Recall'][i],n(a?.[k],'%',100)]));
 $('counts').textContent=a?'TP '+a.tp+' · FP '+a.fp+' · FN '+a.fn+' · TN '+a.tn:'Add a reference to calculate agreement.';
}
async function analyze(){
 const seq=++measureEpoch;stats=measured=null;refreshStats();sync();if(!pred||!result)return;
 const raw=$('scale').value;const scale=raw===''?null:Number(raw);
 if(scale!==null&&(!Number.isFinite(scale)||scale<=0||scale>1e6)){status('Enter a positive scale up to 1,000,000 or clear the scale field.');return;}
 const req={grid:result.grid,size:[result.width,result.height],scale,model:pack(pred),reference:ref?pack(ref):null};
 const v=await json('/measure',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(req)});
 if(seq!==measureEpoch)return;stats=v;measured={source:source.name,source_size:size,roi_xyxy:box,review_grid:result.grid,profile:result.profile,threshold:result.threshold,validation_default:result.default_threshold,mm_per_source_pixel:scale,inference_ms:result.inference_ms,reference_origin:origin,measurements:v};
 refreshStats();sync();
}
function stem(){return source.name.replace(/\.[^.]+$/,'')+'__roi_'+box.join('_')+'__'+result.grid.join('x');}
function download(url,name){const link=document.createElement('a');link.href=url;link.download=name;link.click();}
function saveBits(bits,suffix,native=false){
 if(!bits)return;const c=makeCanvas(...result.grid),g=c.getContext('2d'),p=g.createImageData(c.width,c.height);
 for(let i=0;i<bits.length;i++){p.data.fill(bits[i]*255,4*i,4*i+3);p.data[i*4+3]=255;}g.putImageData(p,0,0);
 let out=c;if(native){out=makeCanvas(result.width,result.height);const g2=out.getContext('2d');g2.imageSmoothingEnabled=false;g2.drawImage(c,0,0,out.width,out.height);}
 download(out.toDataURL('image/png'),stem()+suffix+'.png');
}
function exportData(csv){
 if(!measured)return;const out={...measured,field_note:$('note').value};let text;
 if(csv){
   const flat={};function flatten(obj,key=''){for(const [k,v] of Object.entries(obj)){let path=key?key+'.'+k:k;if(v&&typeof v==='object'&&!Array.isArray(v))flatten(v,path);else flat[path]=Array.isArray(v)?v.join(' '):v;}}flatten(out);
   const row=xs=>xs.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',');
   text=row(Object.keys(flat))+'\r\n'+row(Object.values(flat))+'\r\n';
 }else text=JSON.stringify(out,null,2);
 const url=URL.createObjectURL(new Blob([text],{type:csv?'text/csv':'application/json'}));download(url,stem()+(csv?'.csv':'.json'));setTimeout(()=>URL.revokeObjectURL(url),2000);
}
$('about').onclick=()=>$('aboutDialog').showModal();$('closeAbout').onclick=()=>$('aboutDialog').close();
$('file').onchange=safe(async e=>{const f=e.target.files[0];e.target.value='';if(f){await loadSource({name:f.name,file:f});}});
$('gallery').onchange=safe(()=>loadSource({name:$('gallery').value,gallery:true}));
$('run').onclick=safe(run);
for(const [id,level] of [['ds',1],['seed',2],['model',3]])$(id).onchange=safe(async()=>{profiles(level);await run();});
$('tau').oninput=()=>{defaultTau=false;$('tauValue').value=Number($('tau').value).toFixed(3);};
$('tau').onchange=safe(run);$('default').onclick=safe(async()=>{setDefault();await run();});
$('roi').onclick=()=>{showSource();setTool('roi');status('Drag across the full photo to segment a rectangle.');};
$('whole').onclick=safe(async()=>{if(box.join()!==[0,0,...size].join()){if(!protect())return;box=[0,0,...size];clearReference();}await run();});
$('ruler').onclick=()=>{showSource();setTool('ruler');status('Drag along a known length on the surface.');};
$('view').onchange=()=>{setTool('view');if(['reference','diff'].includes($('view').value)&&!ref){$('view').value=pred?'model':'source';status('Create or import the reference first.');}draw();};
$('copy').onclick=()=>startReference('model');$('blank').onclick=()=>startReference('blank');$('brush').onclick=()=>editTool('brush');$('erase').onclick=()=>editTool('erase');
$('undo').onclick=safe(async()=>{if(!history.length)return;ref=history.pop();dirty=true;updateRef();draw();await analyze();});
$('saveNative').onclick=()=>{if(result&&ref){saveBits(ref,'__GT_native',true);dirty=false;updateRef();}};
$('saveView').onclick=()=>download(can.toDataURL('image/png'),stem()+'__'+$('view').value+'_view.png');
$('saveGT').onclick=()=>{if(!result||!ref)return;saveBits(ref,'__GT');dirty=false;updateRef();};$('saveModel').onclick=()=>saveBits(pred,'__model');$('saveScore').onclick=()=>download(result.score,stem()+'__scores448.png');
$('importGT').onchange=safe(async e=>{
 const f=e.target.files[0];e.target.value='';if(!f||!result)return;const token=epoch;
 const url=URL.createObjectURL(f);try{
   const im=await image(url);
   if(token!==epoch)return;
   if(f.name.includes('__roi_')&&![stem()+'__GT.png',stem()+'__GT_native.png'].includes(f.name))throw Error('The saved filename identifies a different image, region or grid.');
   const gridMatch=im.width===result.grid[0]&&im.height===result.grid[1];
   const roiMatch=im.width===result.width&&im.height===result.height;
   const fullMatch=im.width===size[0]&&im.height===size[1];
   if(!(gridMatch||roiMatch||fullMatch))throw Error('Use a binary PNG matching the review grid, full-resolution region, or oriented source image.');
   const c=makeCanvas(...result.grid),g=c.getContext('2d');g.imageSmoothingEnabled=false;
   if(!gridMatch&&!roiMatch&&fullMatch)g.drawImage(im,box[0],box[1],result.width,result.height,0,0,c.width,c.height);
   else g.drawImage(im,0,0,c.width,c.height);const p=g.getImageData(0,0,c.width,c.height).data,b=new Uint8Array(c.width*c.height);
   for(let i=0;i<b.length;i++){let k=4*i,x=p[k];if(p[k+3]!==255||p[k+1]!==x||p[k+2]!==x||![0,1,255].includes(x))throw Error('Use an opaque binary grayscale PNG (0/1 or 0/255).');b[i]=Number(x>0);}
   if(!protect())return;ref=b;origin={description:'Imported reference',file:f.name};dirty=false;history=[];editTool('brush');updateRef();sync();await analyze();
 }finally{URL.revokeObjectURL(url);}
});
$('which').onchange=refreshStats;$('scale').onchange=safe(analyze);$('export').onclick=()=>exportData(false);$('csv').onclick=()=>exportData(true);
safe(async()=>{sync();updateRef();refreshStats();const [pr,names]=await Promise.all([json('/profiles'),json('/gallery')]);options=pr.options;
 if(!Object.keys(options).length)throw Error('No model checkpoints available.');profiles(0);$('device').textContent=pr.device.toUpperCase();
 menu('gallery',names.map(n=>[n,n]));if(names.length)await loadSource({gallery:true,name:names[0]});else status('Open a photo or add JPEGs to experiments/mobile.');
})();
