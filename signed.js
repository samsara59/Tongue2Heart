// The published mean mesh has consistently wound faces (outwards from
// each structure). A boundary or a non-manifold edge gets no signed label.
export function normalStudy(mean,faces){
  const n=mean.length/3,normal=new Float64Array(3*n),neighbors=Array.from({length:n},()=>new Set());
  const edges=new Map(),valid=new Uint8Array(n).fill(1);
  for(let i=0;i<faces.length;i+=3){
    const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2];
    const x=mean[b]-mean[a],y=mean[b+1]-mean[a+1],z=mean[b+2]-mean[a+2];
    const u=mean[c]-mean[a],v=mean[c+1]-mean[a+1],w=mean[c+2]-mean[a+2];
    for(let k=0;k<3;k++){
      const j=faces[i+k],l=faces[i+(k+1)%3],key=Math.min(j,l)*n+Math.max(j,l);
      normal[3*j]+=y*w-z*v;normal[3*j+1]+=z*u-x*w;normal[3*j+2]+=x*v-y*u;
      neighbors[j].add(l);neighbors[l].add(j);
      // Both directed edge occurrences are required exactly once.
      edges.set(key,(edges.get(key)||0)+(j<l?1:100));
    }
  }
  for(const [key,count] of edges)if(count!==101)valid[Math.floor(key/n)]=valid[key%n]=0;
  const rings=neighbors.map((first,i)=>{
    const ring=new Set();
    for(const j of first)for(const k of neighbors[j])if(k!==i&&!first.has(k))ring.add(k);
    const len=Math.hypot(normal[3*i],normal[3*i+1],normal[3*i+2]);
    if(len<1e-9||ring.size<3)valid[i]=0;
    for(let k=0;k<3;k++)normal[3*i+k]/=len||1;
    return Array.from(ring);
  });
  // Subtract the movement of the same two-edge neighborhood, using one
  // fixed reference normal. A rigid translation has zero local contrast.
  function project(field,i,local){
    if(!valid[i])return null;
    let sum=0;
    for(let axis=0;axis<3;axis++){
      let d=field[3*i+axis];
      if(local){
        let total=0;
        for(const j of rings[i])total+=field[3*j+axis];
        d-=total/rings[i].length;
      }
      sum+=normal[3*i+axis]*d;
    }
    return sum;
  }
  function measure(i,full,effect){
    return {outward:valid[i]?Array.from(normal.subarray(3*i,3*i+3)):null,ringSize:rings[i].length,
      meanNormalMM:project(full,i,false),featureNormalMM:project(effect,i,false),
      meanLocalMM:project(full,i,true),featureLocalMM:project(effect,i,true)};
  }
  function map(field,local){
    const values=new Float32Array(n);
    let limit=0;
    for(let i=0;i<n;i++){
      const value=project(field,i,local);
      if(value===null){values[i]=NaN;continue;}
      values[i]=value;limit=Math.max(limit,Math.abs(value));
    }
    return {values,limit};
  }
  return {measure,map};
}
