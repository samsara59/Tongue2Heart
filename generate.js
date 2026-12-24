// Browser equivalent of observations.py. Images and feature maps stay local.
import { exampleMarks } from './landmarks.js';
const N=56,W=28,A=W*W;
let model;
let runtime;
export async function createSession(name) {
  runtime ||= import('./vendor/ort.wasm.min.mjs').then(ort=>{
    ort.env.wasm.numThreads=1;
    ort.env.wasm.wasmPaths=new URL('./vendor/',import.meta.url).href;
    return ort;
  });
  const ort=await runtime;
  const session=await ort.InferenceSession.create('./assets/'+name+'.onnx',{executionProviders:['wasm']});
  return {ort,session};
}

export function demoMask(){
  const c=document.createElement('canvas');
  c.width=c.height=N;
  const ctx=c.getContext('2d');
  ctx.scale(N/200,N/200);
  const body=document.querySelector('#sample path');
  ctx.fill(new Path2D(body.getAttribute('d')));
  const rgba=ctx.getImageData(0,0,N,N).data;
  return Float32Array.from({length:N*N},(_,i)=>rgba[i*4+3]>127?1:0);
}


export function demo(){
  const fg=demoMask(),f=new Float32Array(4*N*N);
  f.set(fg);
  const cracks=fissureSamples(null);
  for(let i=0;i<fg.length;i++)if(fg[i]){
    const x=(i%N+.5)/N,y=(Math.floor(i/N)+.5)/N;
    const peak=points=>Math.exp(-Math.min(...points.map(p=>(p.u-x)**2+(p.v-y)**2))/.004);
    f[N*N+i]=.24+.08*Math.cos(23*x+41*y)+peak(cracks)*.3;
    f[2*N*N+i]=.02+.82*peak(cracks);
    f[3*N*N+i]=.01+.78*peak(exampleMarks);
  }
  return condition(f);
}

export function fromImage(rgb,responses,fg){
  const f=new Float32Array(4*N*N);
  f.set(fg);
  const gray=i=>(rgb[i]*.299+rgb[i+1]*.587+rgb[i+2]*.114)/255;
  for(let i=0;i<fg.length;i++)if(fg[i]){
    let sum=0;
    const x0=i%N*4,y0=Math.floor(i/N)*4;
    for(let y=y0;y<y0+4;y++)for(let x=x0;x<x0+4;x++){
      const p=4*(224*y+x),g=gray(p);
      if(x<223)sum+=Math.abs(gray(p+4)-g);
      if(y<223)sum+=Math.abs(gray(p+896)-g);
    }
    f[N*N+i]=Math.min(1,sum*12/16);
    for(let k=0;k<2;k++)f[(2+k)*N*N+i]=1/(1+Math.exp(-responses[k*N*N+i]/2));
  }
  return condition(f);
}

function condition(f){
  let x0=N,x1=0,y0=N,y1=0;
  const inside=[];
  for(let i=0;i<N*N;i++)if(f[i]){
    const x=i%N,y=Math.floor(i/N);
    inside.push({u:(x+.5)/N,v:(y+.5)/N});
    x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
  }
  if(x1-x0<6||y1-y0<6)throw Error('请让舌体居中并靠近镜头。');
  const w=x1-x0+1,h=y1-y0+1,s=Math.max(w,h);
  const left=x0+(w-s)/2,top=y0+(h-s)/2, maps=new Float32Array(4*A);
  for(let i=0;i<A;i++){
    const x=Math.floor(left+(i%W+.5)*s/W),y=Math.floor(top+(Math.floor(i/W)+.5)*s/W);
    if(x<0||x>=N||y<0||y>=N)continue;
    for(let k=0;k<4;k++)maps[k*A+i]=f[k*N*N+y*N+x];
  }
  function nearest(u,v){
    let best=Infinity,cell;
    for(const c of inside){
      const d=(c.u-u)**2+(c.v-v)**2;
      if(d<best){cell=c;best=d;}
    }
    return cell;
  }
  const regions=[['舌根侧',.5,.13],['图左缘',.1,.5],['舌中央',.5,.5],['图右缘',.9,.5],['舌尖侧',.5,.87]]
    .map(([zone,x,y])=>({...nearest((x0+w*x)/N,(y0+h*y)/N),zone,source:'五区取样'}));
  const cells=layout(maps);
  function locate(m){
    const x=(N*m.u-left)*W/s,y=(N*m.v-top)*W/s;
    let best=Infinity,center=-1;
    for(let j=0;j<A;j++)if(cells[j]>=0){
      const d=(j%W+.5-x)**2+(Math.floor(j/W)+.5-y)**2;
      if(d<best){best=d;center=j;}
    }
    return {center,cell:cells[center],distance:Math.sqrt(best)};
  }
  function ablate(m,kind){
    const patch=maps.slice(),{center,cell}=locate(m);
    const channels=kind==='marks'?[3]:kind==='cracks'?[2]:[0,1,2,3];
    for(let j=0;j<A;j++)if(cells[j]===cell){
      const d=(j%W-center%W)**2+(Math.floor(j/W)-Math.floor(center/W))**2;
      if(d<=9)for(const k of channels)patch[k*A+j]=0;
    }
    return {cell,patch};
  }
  return {nearest,regions,maps,cells,locate,ablate};
}

// The same four Gaussian draws are used for the full input and every ablation.
function sample(seed){
  if(!seed)return new Float32Array(4);
  let s=seed>>>0;
  const uniform=()=>((s=(Math.imul(1664525,s)+1013904223)>>>0)+.5)/4294967296;
  return Float32Array.from({length:4},()=>Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform()));
}

// Keep the chart fixed for every ablation, including silhouette probes.
function layout(maps){
  const cells=new Int16Array(A).fill(-1);
  let top=W,bottom=0;
  for(let j=0;j<A;j++)if(maps[j]>.5){
    top=Math.min(top,Math.floor(j/W));bottom=Math.max(bottom,Math.floor(j/W));
  }
  for(let y=top;y<=bottom;y++){
    let l=W,r=0;
    for(let x=0;x<W;x++)if(maps[y*W+x]>.5){l=Math.min(l,x);r=Math.max(r,x);}
    for(let x=l;x<=r;x++)if(maps[y*W+x]>.5){
      cells[y*W+x]=6*Math.floor(4*(y+.5-top)/(bottom-top+1))+Math.floor(6*(x+.5-l)/(r-l+1));
    }
  }
  return cells;
}

export function localFeatures(maps,cells=layout(maps)){
  const out=new Float64Array(24*12),count=new Uint16Array(24);
  for(let j=0;j<A;j++)if(cells[j]>=0){
    const x=(j%W+.5)/W-.5,y=(Math.floor(j/W)+.5)/W-.5;
    const fg=maps[j],t=maps[A+j],c=maps[2*A+j],b=maps[3*A+j],id=cells[j];
    const vals=[x*fg,y*fg,fg,t,c,b,Math.fround(t*t),Math.fround(c*c),Math.fround(b*b),y*c,x*b,Math.abs(x)*fg];
    for(let k=0;k<12;k++)out[12*id+k]+=vals[k];
    count[id]++;
  }
  return Float32Array.from(out,(v,j)=>v/(j%12===2?32:count[Math.floor(j/12)]||1));
}

export async function generate(input,marks,kind,seed,compare){
  model ||= createSession('directions');
  const {ort,session}=await model;
  const central=marks.some(m=>m.channel==='cracks')?input.maps.slice():null;
  const combined=1+marks.length+Number(compare);
  const n=combined+Number(!!central)+Number(!!seed),local=new Float32Array(n*288),noise=new Float32Array(n*4);
  const draw=sample(seed),cells=[];
  local.set(localFeatures(input.maps,input.cells));
  for(let i=0;i<n;i++)noise.set(draw,4*i);
  for(const [i,m] of marks.entries()){
    const {cell,patch}=input.ablate(m,m.channel||kind);
    if(m.channel==='cracks'){
      // Joint ablation uses the union, even when several sampled patches overlap.
      for(let j=2*A;j<3*A;j++)if(patch[j]===0)central[j]=0;
    }
    cells.push(cell);local.set(localFeatures(patch,input.cells),(i+1)*288);
  }
  if(compare){
    const m=input.maps.slice();
    for(let i=3*A;i<4*A;i++)m[i]*=.5;
    local.set(localFeatures(m,input.cells),(marks.length+1)*288);
  }
  if(central)local.set(localFeatures(central,input.cells),combined*288);
  // Choose the direction once on the zero-noise input, also when resampling.
  if(seed){
    local.copyWithin((n-1)*288,0,288);noise.fill(0,(n-1)*4);
  }
  const result=await session.run({local:new ort.Tensor('float32',local,[n,24,12]),
    noise:new ort.Tensor('float32',noise,[n,4])});
  const w=result.weights.data,size=24*32;
  if(w.length!==size*4*n||!w.every(Number.isFinite))throw Error('全心生成参数异常。');
  return Array.from('ABCD',(direction,d)=>{
    const get=i=>w.slice((i*4+d)*size,(i*4+d+1)*size);
    const rmse=result.rmse.data[(seed?n-1:0)*4+d];
    if(!Number.isFinite(rmse))throw Error('方向评分异常。');
    return {direction,seed,rmse,weights:get(0),withoutCracks:central?get(combined):null,half:compare?get(marks.length+1):null,
      variants:marks.map((m,i)=>{
        const source=cells[i],y=Math.floor(source/6),x=source%6;
        return {...m,sourceCell:source,targetCell:(d%2?3-y:y)*6+(d>=2?5-x:x),altered:get(i+1)};
      })};
  });
}

// Sample only the central two columns. One representative per longitudinal
// band avoids counting several dark pixels on one crack as separate lesions.
export function fissureSamples(data){
  if(!data)return [[.5,.15],[.5,.36],[.5,.56],[.5,.78]].map(([u,v],row)=>({
    u,v,row,source:'裂纹示例',channel:'cracks'
  }));
  if(data.params.fissure<.25)return [];
  const {pix}=data.graph,bands=[[],[],[],[]];
  for(let j=0;j<pix.length;j++)if(pix[j]){
    const point={u:((j%224)+.5)/224,v:(Math.floor(j/224)+.5)/224};
    const {cell,distance}=data.condition.locate(point);
    if(distance>1.2||![2,3].includes(cell%6))continue;
    const row=Math.floor(cell/6);
    const y=Math.floor(j/224)>>2;
    const mask=data.mask56.subarray(y*56,y*56+56);
    const l=mask.indexOf(1),r=mask.lastIndexOf(1);
    if(l<0)continue;
    // Prefer continuous, near-midline dark ridges over isolated shadows.
    let support=0;
    for(let dy=-5;dy<=5;dy++)for(let dx=-3;dx<=3;dx++)if(pix[j+dy*224+dx])support++;
    const offset=Math.abs(56*point.u-(l+r+1)/2)/(r-l+1);
    bands[row].push({...point,row,score:Math.min(support,12)-offset*48});
  }
  const picked=[];
  for(const band of bands){
    if(band.length<3)continue;
    const p=band.sort((a,b)=>b.score-a.score).find(a=>picked.every(b=>Math.hypot(a.u-b.u,a.v-b.v)>.105));
    if(p)picked.push({u:p.u,v:p.v,row:p.row,channel:'cracks',source:'中央暗线候选'});
  }
  return picked;
}
