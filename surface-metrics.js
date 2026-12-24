// The support of the two central columns is the middle half of the
// anterior mean projection. Freeze membership and edge weights across runs.
export function centralVertices(ids,gates){
  const mask=new Uint8Array(ids.length/4);
  for(let i=0;i<ids.length;i++){
    const column=ids[i]%6;
    if(gates[i]>0&&(column===2||column===3))mask[i>>2]=1;
  }
  return mask;
}

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function offset(mean,i,j){
  return [0,1,2].map(k=>mean[3*j+k]-mean[3*i+k]);
}
function unit(v){
  const length=Math.hypot(...v);
  return length>1e-10?v.map(x=>x/length):null;
}

// Orientations are measured on the actual three-dimensional triangles.
// No display zoom, smooth shading or viewport projection enters this metric.
export function surfaceMetrics(mean,faces,mask){
  const n=mean.length/3;
  const neighbors=Array.from({length:n},()=>new Set()),links=new Map();
  for(let f=0;f<faces.length;f+=3){
    for(let k=0;k<3;k++){
      const i=faces[f+k],j=faces[f+(k+1)%3];
      neighbors[i].add(j);neighbors[j].add(i);
      if(!(mask[i]&&mask[j]))continue;
      const key=Math.min(i,j)*n+Math.max(i,j);
      const side=links.get(key);
      if(!side)links.set(key,{i,j,f,other:-1,count:1});
      else{
        side.count++;
        if(side.i===j&&side.j===i)side.other=f;
      }
    }
  }
  const edges=[];
  for(const e of links.values()){
    if(e.count!==2||e.other<0)continue;
    if(![e.f,e.other].every(f=>mask[faces[f]]&&mask[faces[f+1]]&&mask[faces[f+2]]))continue;
    e.weight=Math.hypot(...offset(mean,e.i,e.j));
    if(e.weight>0)edges.push(e);
  }
  function normals(full,effect){
    const v=Float64Array.from(mean,(x,k)=>x+full[k]-(effect?effect[k]:0));
    const out=new Float64Array(faces.length);
    for(let f=0;f<faces.length;f+=3){
      const a=3*faces[f],b=3*faces[f+1],c=3*faces[f+2];
      const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2];
      const u=v[c]-v[a],r=v[c+1]-v[a+1],s=v[c+2]-v[a+2];
      const ax=y*s-z*r,ay=z*u-x*s,az=x*r-y*u,len=Math.hypot(ax,ay,az);
      if(len<1e-10){out[f]=NaN;continue;}
      out[f]=ax/len;out[f+1]=ay/len;out[f+2]=az/len;
    }
    return out;
  }
  const angle=(v,f,g)=>Math.acos(Math.min(1,Math.max(-1,
    v[f]*v[g]+v[f+1]*v[g+1]+v[f+2]*v[g+2])))*180/Math.PI;
  let cached,base;
  function bends(full,effect){
    if(full!==cached){cached=full;base=normals(full);}
    const masked=normals(full,effect);
    const values=new Float64Array(n),weight=new Float64Array(n);
    let total=0,kept=0,hidden=0,count=0,absolute=0;
    for(const {i,j,f,other,weight:w} of edges){
      const a=angle(base,f,other),b=angle(masked,f,other);
      if(!Number.isFinite(a+b))continue;
      kept+=a*w;hidden+=b*w;absolute+=Math.abs(a-b)*w;total+=w;count++;
      values[i]+=(a-b)*w;values[j]+=(a-b)*w;weight[i]+=w;weight[j]+=w;
    }
    if(!total)return null;
    let limit=0;
    for(let i=0;i<n;i++){
      if(!weight[i]){values[i]=NaN;continue;}
      values[i]/=weight[i];limit=Math.max(limit,Math.abs(values[i]));
    }
    return {values,limit,summary:{edges:count,keptDeg:kept/total,maskedDeg:hidden/total,
      changeDeg:(kept-hidden)/total,meanAbsoluteChangeDeg:absolute/total}};
  }

  // Take a path along mesh edges, constrained to the same connected surface.
  // Abscissa is signed arc length on the mean. Each ordinate is the change
  // at that vertex relative to its own two-edge neighborhood.
  function profile(origin,normal,values){
    if(!normal||!Number.isFinite(values[origin]))return [];
    const axis=Math.abs(normal[0])<.87?0:1;
    const tangent=unit(normal.map((v,k)=>Number(k===axis)-v*normal[axis]));
    const used=new Set([origin]);
    function walk(sign){
      let last=origin,x=0;
      const result=[];
      for(let step=0;step<4;step++){
        let best=.15,next=-1;
        for(const j of neighbors[last]){
          if(used.has(j)||!Number.isFinite(values[j]))continue;
          const dir=unit(offset(mean,last,j));
          if(dir&&sign*dot(dir,tangent)>best){best=sign*dot(dir,tangent);next=j;}
        }
        if(next<0)break;
        x+=sign*Math.hypot(...offset(mean,last,next));
        result.push({vertex:next,x,mm:values[next]});
        last=next;used.add(next);
      }
      return result;
    }
    const left=walk(-1),right=walk(1);
    if(!left.length||!right.length)return [];
    return [...left.reverse(),{vertex:origin,x:0,mm:values[origin]},...right];
  }
  return {bends,profile};
}
