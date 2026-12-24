import {findMarks} from './landmarks.js';
import {fromImage,createSession} from './generate.js';
// Approximate topology of dark ridge candidates. No pixel-level fissure labels available.
export function topology(input, n) {
  const pix=input.slice(), offsets=[-n,-n+1,1,n+1,n,n-1,-1,-n-1];
  const neighbors=i=>offsets.map(d=>pix[i+d]);
  const crossings=a=>a.reduce((s,v,k)=>s+(!v && a[(k+1)%8] ? 1 : 0),0);
  for(let i=0;i<n;i++)pix[i]=pix[n*n-1-i]=pix[i*n]=pix[i*n+n-1]=0;
  // Zhang-Suen thinning
  for(let round=0;round<n;round++){
    let changes=0;
    for(let pass=0;pass<2;pass++){
      const remove=[];
      for(let i=n;i<pix.length-n;i++){
        if(!pix[i])continue;
        const a=neighbors(i),count=a.reduce((u,v)=>u+v,0);
        if(count<2||count>6||crossings(a)!==1)continue;
        const [u,,r,,d,,l]=a;
        if(pass ? !(u*r*l || u*d*l) : !(u*r*d || r*d*l))remove.push(i);
      }
      for(const i of remove)pix[i]=0;
      changes+=remove.length;
    }
    if(!changes)break;
  }
  const visited=new Uint8Array(pix.length);
  let nodes=0,ends=0,components=0,length=0;
  for(let i=0;i<pix.length;i++){
    if(!pix[i]||visited[i])continue;
    const group=[i];visited[i]=1;
    for(let p=0;p<group.length;p++){
      for(const off of offsets){
        const j=group[p]+off;
        if(pix[j]&&!visited[j]){visited[j]=1;group.push(j);}
      }
    }
    if(group.length<5){for(const j of group)pix[j]=0;continue;}
    components++;length+=group.length;
    for(const j of group){
      const c=crossings(neighbors(j));
      if(c===1)ends++;
      if(c>=3)nodes++;
    }
  }
  return {nodes,ends,components,length,pix};
}

const sigmoid=v=>1/(1+Math.exp(-v));
const clip=(v,m=0,M=1)=>Math.max(m,Math.min(v,M));
export function measure(rgb,logits,maps,aspect){
  const n=56, a=n*n, edge=[], gray=new Float32Array(224*224);
  let x0=n,y0=n,x1=0,y1=0,count=0,contrast=0,bright=0;
  for(let i=0;i<gray.length;i++)gray[i]=rgb[i*4]*.299+rgb[i*4+1]*.587+rgb[i*4+2]*.114;
  const inside=i=>maps[2*a+i]>0;
  for(let i=0;i<a;i++){
    if(!inside(i))continue;
    const x=i%n,y=Math.floor(i/n);
    count++;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
    if(!x||!y||x===55||y===55||!inside(i-1)||!inside(i+1)||!inside(i-n)||!inside(i+n))edge.push(i);
  }
  if(count<0.055*a||count>.94*a)throw Error('舌体轮廓不清晰，请换一张舌头居中、光照均匀的照片。');
  const mask=new Uint8Array(gray.length);
  let samples=0;
  for(let y=5;y<219;y++)for(let x=5;x<219;x++){
    const i=y*224+x,j=(y>>2)*n+(x>>2);
    if(!inside(j)||!inside(j-1)||!inside(j+1)||!inside(j-n)||!inside(j+n))continue;
    samples++;bright+=gray[i];
    contrast+=Math.abs(gray[i]-gray[i+1])+Math.abs(gray[i]-gray[i+224]);
    if(maps[j]<-1.5||x/4<x0+.15*(x1-x0)||x/4>x1-.15*(x1-x0))continue;
    for(const d of [4,896,675,669]){
      if(Math.min(gray[i+d],gray[i-d])-gray[i]>10){mask[i]=1;break;}
    }
  }
  if(!samples||contrast/samples<1.4||bright/samples<24||bright/samples>246)throw Error('照片过暗、过亮或细节不足，请重新选择。');
  const graph=topology(mask,224);
  const ratio=aspect*(x1-x0+1)/(y1-y0+1);
  const params={ratio:clip(ratio,.52,1.5),scallop:sigmoid(logits[1]),fissure:sigmoid(logits[0]),
    texture:clip(contrast/samples/22),branch:clip((graph.nodes+.35*graph.components)/12)*sigmoid(logits[0])};
  const bounds=[x0,y0,x1,y1];
  const mask56=Float32Array.from(maps.subarray(2*a),v=>v>0?1:0);
  return {params,graph,edge,ratio,bounds,mask56,marks:findMarks(maps,bounds,params.scallop)};
}

let runtime;
async function load(){
  const [base,refine]=await Promise.all([createSession('tongue'),createSession('outline')]);
  return {...base,outline:refine.session};
}
export async function analyze(file){
  if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>16*1024**2)
    throw Error('请选择小于 16 MB 的 JPG、PNG 或 WebP 照片。');
  const img=await createImageBitmap(file).catch(()=>null);
  if(!img)throw Error('无法读取图片，请重新选择。');
  const aspect=img.width/img.height;
  if(Math.min(img.width,img.height)<112||aspect>3||aspect<.33){
    img.close();throw Error('请使用短边至少 112 像素的普通比例照片。');
  }
  const tmp=document.createElement('canvas');
  tmp.width=tmp.height=224;
  const ctx=tmp.getContext('2d');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,0,0,224,224);
  const rgb=ctx.getImageData(0,0,224,224).data, sz=224*224;
  const floats=new Float32Array(3*sz);
  for(let i=0;i<sz;i++)for(let k=0;k<3;k++)floats[sz*k+i]=rgb[4*i+k]/255;
  let result;
  try{
    runtime ||= load();
    const {ort,session,outline}=await runtime;
    const input={image:new ort.Tensor('float32',floats,[1,3,224,224])};
    result=await session.run(input);
    const refined=await outline.run(input);
    result.maps.data.set(refined.silhouette.data,2*56*56);
  }catch(e){
    runtime=null;img.close();console.error(e);
    throw Error('模型加载失败，请检查网络并使用新版浏览器重试。');
  }
  let data;
  try{data=measure(rgb,result.logits.data,result.maps.data,aspect);data.condition=fromImage(rgb,result.maps.data,data.mask56);}
  catch(e){img.close();throw e;}
  return {...data,img};
}

export function paint(canvas,data,overlay){
  const {img,edge,graph}=data;
  canvas.width=640;canvas.height=Math.round(640*img.height/img.width);
  const ctx=canvas.getContext('2d');
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  if(!overlay)return;
  ctx.scale(canvas.width/224,canvas.height/224);
  ctx.fillStyle='#91fce4';
  for(const i of edge)ctx.fillRect(i%56*4+1,Math.floor(i/56)*4+1,2,2);
  ctx.fillStyle='#ffea55';
  for(let i=0;i<graph.pix.length;i++)if(graph.pix[i])ctx.fillRect(i%224,Math.floor(i/224),1.5,1.5);
}
