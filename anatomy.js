// Dimensionless spatial thought experiment. No patient data or fitted drug parameters.
export const parts=['LV','MYO','RV','LA','RA','AO','PA','LAA','PV','SVC','IVC'];
export const names=['左心室','心肌','右心室','左心房','右心房','主动脉','肺动脉','左心耳','肺静脉','上腔静脉','下腔静脉'];
export const zones=['整个结构','上 1/3','中 1/3','下 1/3'];
export function readHeart(buffer){
  const [n,t,d,version]=new Uint32Array(buffer,0,4);
  if(version!==3||n!==11571||t!==23080||d!==32)throw Error('网格不匹配');
  const xyz=new Float32Array(buffer,16,3*n),index=new Uint32Array(buffer,16+12*n,t*3);
  const start=16+12*(n+t);
  const brief=buffer.byteLength===start+n;
  if(!brief&&buffer.byteLength!==start+4*d+6*n*d+n)throw Error('网格长度不匹配');
  const labels=new Uint8Array(buffer,brief?start:start+4*d+6*n*d,n);
  return {n,t,d,xyz,index,labels,scale:brief?null:new Float32Array(buffer,start,d),
    basis:brief?null:new Int16Array(buffer,start+4*d,3*n*d)};
}
export function geometry(buffer){
  return surfaceGeometry(readHeart(buffer));
}
export function surfaceGeometry({n,xyz,index,labels}){
  const area=new Float64Array(n),bounds=names.map(()=>[Infinity,-Infinity]);
  for(let k=0;k<index.length;k+=3){
    const a=index[k],b=index[k+1],c=index[k+2];
    if(labels[a]!==labels[b]||labels[a]!==labels[c])throw Error('三角面跨结构');
    const [x,y,z]=[0,1,2].map(i=>xyz[3*b+i]-xyz[3*a+i]);
    const [u,v,w]=[0,1,2].map(i=>xyz[3*c+i]-xyz[3*a+i]);
    const share=Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)/6;
    area[a]+=share;area[b]+=share;area[c]+=share;
  }
  const vertical=new Float64Array(n),radius=new Float64Array(n),zone=new Uint8Array(n);
  let lo=Infinity,hi=-Infinity,maxR=0;
  for(let i=0;i<n;i++){
    const h=xyz[3*i+1],b=bounds[labels[i]];
    b[0]=Math.min(b[0],h);b[1]=Math.max(b[1],h);
    lo=Math.min(lo,h);hi=Math.max(hi,h);
    radius[i]=Math.hypot(xyz[3*i],xyz[3*i+2]);
    maxR=Math.max(maxR,radius[i]);
  }
  for(let i=0;i<n;i++){
    const h=xyz[3*i+1],b=bounds[labels[i]];
    vertical[i]=2*(h-lo)/(hi-lo)-1;radius[i]=2*radius[i]/maxR-1;
    zone[i]=Math.min(3,1+Math.floor(3*(b[1]-h)/(b[1]-b[0])));
  }
  return {n,xyz,index,labels,area,vertical,radius,zone,total:area.reduce((a,b)=>a+b,0)};
}
// Dijkstra distances never cross a disconnected component or an anatomical label.
export function patch(g,part,zone,seed,radius){
  const label=parts.indexOf(part);
  if(!g.adj){
    g.adj=Array.from({length:g.n},()=>new Map());
    for(let i=0;i<g.index.length;i+=3)for(let k=0;k<3;k++){
      const a=g.index[i+k],b=g.index[i+(k+1)%3];
      const w=Math.hypot(...[0,1,2].map(j=>g.xyz[3*a+j]-g.xyz[3*b+j]));
      g.adj[a].set(b,w);g.adj[b].set(a,w);
    }
  }
  if(seed==null){
    let best=-Infinity;
    for(let i=0;i<g.n;i++){
      if(g.labels[i]!==label||g.zone[i]!==zone)continue;
      if(g.xyz[3*i+2]>best){best=g.xyz[3*i+2];seed=i;}
    }
  }
  if(seed==null||g.labels[seed]!==label||radius<=0)throw Error('无有效起点');
  const todo=new Set([seed]),distance=new Float64Array(g.n).fill(Infinity);
  distance[seed]=0;
  while(todo.size){
    let i;for(const j of todo)if(i==null||distance[j]<distance[i])i=j;
    todo.delete(i);
    for(const [j,w] of g.adj[i]){
      const d=distance[i]+w;
      if(d>=radius||d>=distance[j])continue;
      distance[j]=d;todo.add(j);
    }
  }
  const mask=distance.map(d=>Math.max(0,1-d/radius));
  return {mask,seed,radius,part,zone:g.zone[seed]};
}
