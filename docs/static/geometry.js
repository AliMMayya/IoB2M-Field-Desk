// Zhang thinning lookup from scikit-image 0.25.2. See scikit-image-LICENSE.txt.
const lut=[0, 0, 0, 1, 0, 0, 1, 3, 0, 0, 3, 1, 1, 0, 1, 3, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 2, 0, 3, 0, 3, 3, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 3, 0, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 3, 0, 2, 0, 0, 0, 3, 1, 0, 0, 1, 3, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3, 1, 3, 0, 0, 1, 3, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 0, 1, 0, 0, 0, 0, 2, 2, 0, 0, 2, 0, 0, 0];
function unpack(text,n){
  const b=atob(text),a=new Uint8Array(n);if(b.length!==Math.ceil(n/8))throw Error('Invalid mask length.');
  for(let i=0;i<n;i++)a[i]=(b.charCodeAt(i>>3)>>(i%8))&1;return a;
}
function geometry(mask,w,h,dx,dy,scale){
  const stride=w+2,s=new Uint8Array(stride*(h+2));let count=0;
  for(let y=0;y<h;y++){s.set(mask.subarray(y*w,(y+1)*w),(y+1)*stride+1);for(let x=0;x<w;x++)count+=mask[y*w+x];}
  const shifts=[-stride-1,-stride,-stride+1,1,stride+1,stride,stride-1,-1],active=new Int32Array(count),tmp=new Int32Array(count);
  let n=0;for(let i=0;i<s.length;i++)if(s[i])active[n++]=i;
  const visited=s.slice();let components=0;
  for(const i of active){
    if(!visited[i])continue;
    components++;let k=1;tmp[0]=i;visited[i]=0;
    while(k){const a=tmp[--k];for(const d of shifts){const b=a+d;if(visited[b]){visited[b]=0;tmp[k++]=b;}}}
  }
  let changed;
  do{changed=false;
    for(const phase of [1,2]){
      let removed=0,keep=0;
      for(let j=0;j<n;j++){const i=active[j];let bits=0;for(let t=0;t<8;t++)bits|=s[i+shifts[t]]<<t;
        if(lut[bits]===phase||lut[bits]===3)tmp[removed++]=i;else active[keep++]=i;}
      for(let j=0;j<removed;j++)s[tmp[j]]=0;
      n=keep;if(removed)changed=true;
    }
  }while(changed);
  let hor=0,vert=0,diag=0;
  for(let j=0;j<n;j++){const i=active[j];hor+=s[i+1];vert+=s[i+stride];
    if(!s[i+stride]){if(!s[i+1])diag+=s[i+stride+1];if(!s[i-1])diag+=s[i+stride-1];}}
  const z=scale||1,area=count*dx*dy*z*z,length=(hor*dx+vert*dy+diag*Math.hypot(dx,dy))*z;
  return {components,area,length,coverage:100*count/(w*h),mean_width:length?area/length:null,unit:scale?'mm':'px'};
}
function measure(r){
  const [w,h]=r.grid,n=w*h,p=unpack(r.model,n),geom=m=>geometry(m,w,h,r.size[0]/w,r.size[1]/h,r.scale);
  const out={model:geom(p),reference:null,agreement:null};
  if(r.reference){const ref=unpack(r.reference,n);let tp=0,fp=0,fn=0;
    for(let i=0;i<n;i++){if(p[i]&&ref[i])tp++;else if(p[i])fp++;else if(ref[i])fn++;}
    const ratio=(a,b)=>b?a/b:null;
    out.reference=geom(ref);out.agreement={tp,fp,fn,tn:n-tp-fp-fn,dice:ratio(2*tp,2*tp+fp+fn),iou:ratio(tp,tp+fp+fn),precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn)};
  }return out;
}
