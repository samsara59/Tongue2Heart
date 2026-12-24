import {surfaceMetrics,centralVertices} from './surface-metrics.js';
import {createSurfacePanel} from './surface-view.js';
import {describePin} from './point-report.js';
import {normalStudy} from './signed.js';
import {meanLayer,drawLeaders} from './superpose.js';
import * as T from './vendor/three.js';
import { OrbitControls } from './vendor/OrbitControls.js';

const SCALE=1/92;
const codes=['LV','MYO','RV','LA','RA','AO','PA','LAA','PV','SVC','IVC'];
const names=['左心室','心肌','右心室','左心房','右心房','主动脉','肺动脉','左心耳','肺静脉','上腔静脉','下腔静脉'];
const palette=[0xb9413b,0xda5c4d,0x4a75a5,0xf1937c,0x86a8ca,0xca453a,0x538fa3,0xe98160,0xed8869,0x5288ae,0x5288ae];
function wholeHeart(buffer,chart){
  let offset=0;
  function read(type,n){
    const a=new type(buffer,offset,n);
    offset+=a.byteLength;return a;
  }
  const [n,t,d,version]=read(Uint32Array,4);
  if(n!==11571||t!==23080||d!==32||version!==3)throw Error('网格版本不匹配。');
  const mean=read(Float32Array,3*n),faces=read(Uint32Array,3*t);
  const scale=read(Float32Array,d),basis=read(Int16Array,3*n*d);
  const labels=read(Uint8Array,n);
  if(offset!==buffer.byteLength)throw Error('形状模型不完整。');
  const colors=new Float32Array(3*n);
  const swatches=palette.map(c=>new T.Color(c));
  for(let i=0;i<n;i++)swatches[labels[i]].toArray(colors,3*i);
  const ranges=codes.map(()=>({first:-1,count:0}));
  for(let i=0;i<faces.length;i+=3){
    const range=ranges[labels[faces[i]]];
    if(range.first<0)range.first=i;
    if(range.first+range.count!==i)throw Error('网格分组无序');
    range.count+=3;
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(mean.slice(),3));
  g.setAttribute('color',new T.BufferAttribute(colors.slice(),3));
  g.setIndex(new T.BufferAttribute(faces,1));
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.46}));
  mesh.scale.setScalar(SCALE);
  if(chart.byteLength!==n*20)throw Error('分区模型不完整。');
  const idx=new Uint8Array(chart,0,n*4),gates=new Float32Array(chart,n*4,4*n);
  function displacement(weights){
    const a=weights.map((v,i)=>v*scale[i%d]),out=new Float32Array(3*n),tmp=new Float64Array(d);
    let j=0;
    for(let v=0;v<n;v++){
      tmp.fill(0);
      for(let l=4*v;l<4*v+4;l++)if(gates[l]){
        const base=idx[l]*d;
        for(let k=0;k<d;k++)tmp[k]+=gates[l]*a[base+k];
      }
      for(let c=0;c<3;c++){
        let sum=0;
        for(let k=0;k<d;k++)sum+=tmp[k]*basis[j++];
        out[3*v+c]=sum;
      }
    }
    return out;
  }
  const coordinates=(a,i)=>Array.from(a.subarray(3*i,3*i+3));
  function radius(delta){
    const center=[0,0,0];
    for(let j=0;j<mean.length;j++)center[j%3]+=(mean[j]+delta[j])/n;
    let sq=0;
    for(let j=0;j<mean.length;j++)sq+=(mean[j]+delta[j]-center[j%3])**2;
    return Math.sqrt(sq/n);
  }
  // Compare the same one-ring of faces in all three geometries. This is a
  // local surface measurement, independent of pose and display magnification.
  const incident=Array.from({length:n},()=>[]);
  for(let i=0;i<faces.length;i++)incident[faces[i]].push(i-i%3);
  function surfaceChange(vertex,full,delta){
    const point=(id,field,subtract)=>new T.Vector3().fromArray(mean,3*id)
      .add(field?new T.Vector3().fromArray(field,3*id):new T.Vector3())
      .sub(subtract?new T.Vector3().fromArray(subtract,3*id):new T.Vector3());
    const area=(field,subtract)=>incident[vertex].reduce((sum,f)=>{
      const [a,b,c]=[0,1,2].map(k=>point(faces[f+k],field,subtract));
      return sum+b.sub(a).cross(c.sub(a)).length()/2;
    },0);
    const meanMM2=area(),generatedMM2=area(full),maskedMM2=area(full,delta);
    return {faces:incident[vertex].length,meanMM2,generatedMM2,maskedMM2,
      vsMeanPct:meanMM2>1e-8?100*(generatedMM2/meanMM2-1):null,
      afterMaskPct:generatedMM2>1e-8?100*(maskedMM2/generatedMM2-1):null};
  }
  const study=normalStudy(mean,faces);
  const metric=surfaceMetrics(mean,faces,centralVertices(idx,gates));
  function explain(result){
    const full=result.field??displacement(result.weights);
    result.radii=result.half?[radius(full),radius(displacement(result.half))]:null;
    const probes=result.variants.map(({altered,...m},k)=>{
      const delta=displacement(result.weights.map((x,i)=>x-altered[i]));
      let vertex=-1,peak=0;
      const map=new Float32Array(n);
      for(let j=0;j<n;j++){
        const p=j*3;
        map[j]=delta[p]**2+delta[p+1]**2+delta[p+2]**2;
        if(map[j]>peak){peak=map[j];vertex=j;}
      }
      const curve=m.channel==='cracks'?metric.bends(full,delta):null;
      const zone=m.zone||('图'+(m.side<0?'左':'右')+(m.t<.33?'上':m.t<.67?'中':'下')+'缘');
      const base={...m,zone,id:k+1,peakMM:Math.sqrt(peak),vertex,smoothness:curve?.summary,curve};
      if(peak<1e-10)return {...base,vertex:null,region:'无可测变化',peakMM:0};
      const stats=codes.map((code,i)=>({code,name:names[i],meanMM:0,vertices:0}));
      for(let j=0;j<n;j++){
        const r=stats[labels[j]];
        r.vertices++;r.meanMM+=Math.sqrt(map[j]);
      }
      for(const r of stats)r.meanMM/=r.vertices;
      const group=labels[vertex];
      const ref=coordinates(mean,vertex),meanDelta=coordinates(full,vertex),change=coordinates(delta,vertex);
      const xyz=meanDelta.map((v,i)=>v+ref[i]);
      const signed=study.measure(vertex,full,delta);
      const relief=m.channel==='marks'?study.map(delta,true):null;
      const profile=relief?metric.profile(vertex,signed.outward,relief.values):undefined;
      return {...base,signed,profile,relief,group:ranges[group],effect:delta,region:names[group],code:codes[group],structures:stats,ref,xyz,
        meanDelta,meanDistanceMM:Math.hypot(...meanDelta),delta:change,surface:surfaceChange(vertex,full,delta),
        afterMaskDelta:change.map(v=>-v),maskedXYZ:xyz.map((v,i)=>v-change[i]),map};
    });
    const union=result.withoutCracks?metric.bends(full,displacement(result.weights.map((v,i)=>v-result.withoutCracks[i]))):null;
    result.centralSmoothness=union?.summary||null;
    return {probes,full,union};
  }
  return {n,mean,colors,mesh,explain,ranges,labels,displacement,study};
}

export async function createViewer(canvas,select){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(31,1,.1,50);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false; controls.minDistance=2; controls.maxDistance=14;
  scene.add(new T.HemisphereLight(0xfff9f0,0xe7e1f8,.92));
  for(const [x,y,z,col,intensity] of [[-3,5,4,0xfff4eb,2.15],[1,3,-3,0xffeed9,2.3],[3,-1,2,0xd6ebff,0.62]]){
    const light=new T.DirectionalLight(col,intensity);
    light.position.set(x,y,z);scene.add(light);
  }
  const buffers=await Promise.all(['whole-heart','spatial','reference-p95'].map(async name=>{
    const response=await fetch('./assets/'+name+'.bin');
    if(!response.ok)throw Error('无法加载全心模型。');
    return response.arrayBuffer();
  }));
  const {mesh,mean,colors,explain,n,ranges,labels,displacement,study}=wholeHeart(...buffers);
  const p95=new Float32Array(buffers[2]);
  if(p95.length!==n||!p95.every(v=>v>0))throw Error('参考分布不完整。');
  function deviation(field){
    const values=new Float32Array(n);
    const stats=names.map((name,i)=>({name,code:codes[i],meanMM:0,vertices:0,above:0,peakRatio:0,vertex:null}));
    let above=0,total=0;
    for(let i=0;i<n;i++){
      const p=3*i,mm=Math.hypot(field[p],field[p+1],field[p+2]),part=stats[labels[i]];
      total+=mm;part.meanMM+=mm;part.vertices++;
      values[i]=mm/p95[i];
      if(values[i]>1){part.above++;above++;}
      if(values[i]>part.peakRatio){
        part.peakRatio=values[i];part.vertex=i;part.peakMM=mm;part.p95MM=p95[i];
      }
    }
    for(const p of stats)p.meanMM/=p.vertices;
    stats.sort((a,b)=>b.meanMM-a.meanMM);
    return {values,summary:{meanMM:total/n,above,vertices:n,stats}};
  }
  scene.add(mesh);
  // One fixed camera for all four full meshes, independent of the detail view.
  const preview=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  preview.setSize(432,376,false);
  const still=new T.PerspectiveCamera(31,432/376,.1,50),target=new T.Vector3(0,.1,0);
  still.position.set(.42,.34,1).normalize().multiplyScalar(4.35).add(target);
  still.lookAt(target);
  const gallery=scene.clone(),model=gallery.children.find(o=>o.isMesh);
  model.geometry=mesh.geometry.clone();model.material=mesh.material.clone();
  function compare(results,showHeat,point){
    const diffs=[],distances=[],g=model.geometry,attr=g.attributes;
    let limit=0;
    for(const r of results)r.field??=displacement(r.weights);
    for(const [i,a] of results.entries())for(const [j,b] of results.entries())if(j>i){
      const lengths=new Float32Array(n),sums=new Float64Array(codes.length),counts=new Uint32Array(codes.length);
      let total=0,peak=0;
      for(let v=0;v<n;v++){
        const p=v*3,x=a.field,y=b.field;
        const mm=Math.hypot(x[p]-y[p],x[p+1]-y[p+1],x[p+2]-y[p+2]);
        total+=mm;sums[labels[v]]+=mm;counts[labels[v]]++;lengths[v]=mm;peak=Math.max(mm,peak);
      }
      if(i===0){distances[j]=lengths;limit=Math.max(peak,limit);}
      diffs.push({from:a.direction,to:b.direction,meanMM:total/n,peakMM:peak,
        structures:codes.map((code,i)=>({code,name:names[i],meanMM:sums[i]/counts[i]})).sort((a,b)=>b.meanMM-a.meanMM)});
    }
    const peaks=[];
    if(point>=0){
      limit=0;
      for(const [i,r] of results.entries()){
        const mark=r.variants[point],delta=displacement(r.weights.map((w,k)=>w-mark.altered[k]));
        let peak=0,vertex=0;
        const distancesAtPoint=new Float32Array(n);
        for(let v=0;v<n;v++){
          const p=3*v,mm=Math.hypot(delta[p],delta[p+1],delta[p+2]);
          if(mm>peak){peak=mm;vertex=v;}
          distancesAtPoint[v]=mm;
        }
        distances[i]=distancesAtPoint;
        peaks.push({cell:mark.targetCell,mm:peak,region:peak<1e-5?'无可测变化':names[labels[vertex]]});
        limit=Math.max(peak,limit);
      }
    }
    const cool=new T.Color(0x36648c),warm=new T.Color(0xffd354),hot=new T.Color(0xd53e27),tmp=new T.Color();
    for(const [i,r] of results.entries()){
      for(let k=0;k<mean.length;k++)attr.position.array[k]=mean[k]+r.field[k];
      attr.color.array.set(colors);
      if(showHeat||point>=0)for(let v=0;v<n;v++){
        const t=(distances[i]?.[v]||0)/(limit||1);
        if(t<.5)tmp.copy(cool).lerp(warm,2*t);else tmp.copy(warm).lerp(hot,2*t-1);
        tmp.toArray(attr.color.array,v*3);
      }
      attr.position.needsUpdate=attr.color.needsUpdate=true;
      g.computeVertexNormals();g.computeBoundingSphere();
      preview.render(gallery,still);
      const canvas=document.querySelector('#dir'+r.direction+' canvas'),ctx=canvas.getContext('2d');
      ctx.clearRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(preview.domElement,0,0);
    }
    return {diffs,limit,peaks};
  }
  const isolate=document.getElementById('structure');
  names.forEach((name,i)=>isolate.add(new Option(name,codes[i])));
  let group=-1;
  const drawMean=meanLayer(mesh,renderer,camera),traces=document.getElementById('traces');
  let state,previous,active=-1,amount=1,heat=false,stacked=false,displayScale=1;
  const layer=document.getElementById('markers');
  const pos=mesh.geometry.attributes.position;
  const world=i=>new T.Vector3().fromBufferAttribute(pos,i).multiplyScalar(SCALE);
  let unified=false;
  const panel=createSurfacePanel({mesh,camera,world,region:i=>names[labels[i]],layer,canvas});
  function render(){
    renderer.render(scene,camera);
    if(!state)return;
    if(stacked)drawMean(unified ? .135 : .40);
    if(unified){panel.render();return;}
    const points=[],w=layer.clientWidth,h=layer.clientHeight;
    for(const [i,a] of state.probes.entries()){
      const pin=layer.children[i];
      pin.hidden=a.vertex===null||(group>=0&&labels[a.vertex]!==group)||!amount||(active>=0&&active!==i);
      if(pin.hidden)continue;
      const v=world(a.vertex),pt=v.clone().project(camera);
      const u=(pt.x+1)*w/2,vv=(1-pt.y)*h/2;
      const ref=new T.Vector3().fromArray(a.ref).multiplyScalar(SCALE).project(camera);
      points.push({pin,x:u,y:vv,u,v:vv,mu:(ref.x+1)*w/2,mv:(1-ref.y)*h/2});
      pin.hidden=Math.abs(pt.x)>.97||Math.abs(pt.y)>.97;
      pin.classList.toggle('rear',v.dot(camera.position)<0);
      pin.setAttribute('aria-pressed',String(active===i));
    }
    if(stacked){drawLeaders(traces,points,w,h);return;}
    // Separate labels in screen space only. Leaders end on exact peak vertices.
    const gap=w<480?29:37;
    for(let step=0;step<20;step++)for(const [i,a] of points.entries()){
      for(const b of points.slice(i+1)){
        const dx=b.x-a.x,dy=b.y-a.y;
        const d=Math.hypot(dx,dy);
        if(d>=gap)continue;
        const k=(gap-d)*.5,tx=d?dx/d:1,ty=d?dy/d:0;
        a.x-=tx*k;a.y-=ty*k;b.x+=tx*k;b.y+=ty*k;
      }
    }
    for(const {pin,x,y,u,v} of points){
      pin.style.left=x+'px';pin.style.top=y+'px';
      const angle=Math.atan2(v-y,u-x),len=Math.hypot(v-y,u-x);
      pin.style.setProperty('--reach',Math.max(0,len-gap*.34)+'px');
      pin.style.setProperty('--turn',angle+'rad');
    }
  }
  controls.addEventListener('change',render);
  const reset=()=>{
    group=codes.indexOf(isolate.value);
    const range=ranges[group]||{first:0,count:mesh.geometry.index.count};
    mesh.geometry.setDrawRange(range.first,range.count);
    let center=new T.Vector3(0,.10,0),distance=4.65;
    if(group>=0){
      const box=new T.Box3();
      for(let i=0;i<n;i++)if(labels[i]===group)box.expandByPoint(world(i));
      center=box.getCenter(new T.Vector3());
      distance=Math.max(2.1,box.getSize(new T.Vector3()).length()*1.9);
    }
    if(unified){
      center.set(0,.065,0);
      camera.position.set(0,0,Math.max(5.45,(canvas.clientWidth<540?6.3:5.2)/camera.aspect)).add(center);
    }else camera.position.set(.42,.34,1).normalize().multiplyScalar(distance*Math.max(1,1.05/camera.aspect)).add(center);
    controls.target.copy(center);controls.update();render();
  };
  isolate.onchange=reset;
  const resize=()=>{
    const {clientWidth:w,clientHeight:h}=canvas;
    if(!w||!h)return;
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
    if(unified)reset();else render();
  };
  new ResizeObserver(resize).observe(canvas);resize();reset();
  function update(result,strength,wire,cut,index,highlight,superpose,amplify,mode,source){
    const old=unified;
    unified=document.body.classList.contains('closeUp');
    if(unified){
      isolate.value='all';group=-1;mesh.geometry.setDrawRange(0,mesh.geometry.index.count);
      strength=1;superpose=true;amplify=false;cut=wire=highlight=false;
    }
    if(old!==unified){
      for(const button of layer.children){button.removeAttribute('style');button.removeAttribute('aria-label');}
      renderer.setPixelRatio(unified?2:Math.min(devicePixelRatio,2));
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(w&&h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
    }
    active=index;amount=strength;
    stacked=superpose&&amount===1;
    displayScale=stacked&&amplify?5:1;
    traces.hidden=!stacked||unified;
    if(!stacked)traces.replaceChildren();
    layer.classList.toggle('labeled',stacked);
    if(previous!==result){
      previous=result;
      state=explain(result);
      state.deviation=deviation(state.full);
      result.reference=state.deviation.summary;
      layer.replaceChildren(...state.probes.map((a,i)=>{
        const b=document.createElement('button');
        b.className='pin';b.dataset.channel=a.channel||'other';
        const badge=document.createElement('b'),name=document.createElement('strong'),value=document.createElement('small');
        badge.textContent=a.tag||a.id;name.textContent=a.region;
        b.append(badge,name,value,document.createElement('small'));
        b.onclick=()=>select(i);return b;
      }));
    }
    state.probes.forEach((p,i)=>describePin(layer.children[i],p,mode));
    const g=mesh.geometry,attr=g.attributes.color;
    const selected=state.probes[active];
    heat=!!(!unified&&amount&&selected?.map);
    attr.array.set(colors);
    if(unified)panel.update(state,active,source);
    else if(stacked&&!heat){
      const body=new T.Color(0xe4795c);
      for(let i=0;i<n;i++)body.toArray(attr.array,3*i);
    }
    const signedHeat=heat&&stacked&&mode!=='distance';
    const key=document.getElementById('signedKey');
    key.hidden=!signedHeat;
    if(signedHeat){
      const {values,limit}=study.map(selected.effect,mode==='local');
      const neutral=new T.Color(0xecebe4),cold=new T.Color(0x1854bd),hot=new T.Color(0xd63117),tmp=new T.Color();
      for(let i=0;i<n;i++){
        const v=values[i]||0;
        tmp.copy(neutral).lerp(v<0?cold:hot,Math.abs(v)/(limit||1)).toArray(attr.array,3*i);
      }
      const label=limit<.0005?'<0.001':limit.toFixed(3);
      key.textContent=(mode==='local'?'蓝凹 · 红凸':'蓝内移 · 红外移')+'　±'+label+' mm';
    }else if(heat){
      const cool=new T.Color(0x36648c),warm=new T.Color(0xffd354),hot=new T.Color(0xd53e27);
      const tmp=new T.Color();
      for(let i=0;i<n;i++){
        const ratio=Math.sqrt(selected.map[i])/selected.peakMM;
        if(ratio<.65)tmp.copy(cool).lerp(warm,ratio/.65);else tmp.copy(warm).lerp(hot,(ratio-.65)/.35);
        tmp.toArray(attr.array,i*3);
      }
    }
    const reference=highlight&&!heat&&!stacked&&amount===1;
    if(reference){
      const low=new T.Color(0x31557c),middle=new T.Color(0x4cbaa9),high=new T.Color(0xffce64);
      const above=new T.Color(0xd65833),tmp=new T.Color();
      for(let i=0;i<n;i++){
        const value=state.deviation.values[i];
        if(value<=.5)tmp.copy(low).lerp(middle,2*value);
        else if(value<=1)tmp.copy(middle).lerp(high,2*value-1);
        else tmp.copy(above);
        tmp.toArray(attr.array,3*i);
      }
    }
    layer.hidden=reference;
    document.getElementById('refScale').hidden=!reference;
    document.querySelector('.legend').hidden=heat||reference||stacked;
    document.getElementById('scale').hidden=!heat||stacked;
    document.getElementById('stackLegend').hidden=!stacked||unified;
    document.getElementById('stackSolid').textContent=heat?'遮挡对照':'生成面';
    document.getElementById('stackZoom').textContent=displayScale===1?'实际比例':'位移显示 ×5';
    document.getElementById('stackZoom').classList.toggle('zoomed',displayScale!==1);
    attr.needsUpdate=true;
    for(let i=0;i<mean.length;i++)pos.array[i]=mean[i]+amount*displayScale*state.full[i];
    pos.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();
    mesh.material.wireframe=wire;
    mesh.material.transparent=cut;mesh.material.opacity=cut ? .29 : 1;
    mesh.material.depthWrite=!cut;
    if(old!==unified)reset();else render();
    return state.probes.map(({map,effect,curve,relief,group,...a})=>a);
  }
  function focus(i){
    const a=state?.probes[i];
    if(!a||a.vertex===null)return;
    if(group>=0&&labels[a.vertex]!==group){isolate.value='all';reset();}
    const v=world(a.vertex);
    controls.target.copy(v).multiplyScalar(.63);
    camera.position.copy(v).normalize().multiplyScalar(3.5).add(controls.target);
    controls.update();render();
  }
  function obj(){
    const lines=['# Tongue2Heart - synthetic whole heart, centered mm, blend '+amount,
      '# OpenHeart-SSM | https://github.com/BraveDistribution/openheart-ssm | MIT',
      '# Copyright (c) 2026 Matej Gazda, Technical University of Kosice'];
    // The magnification control is a display aid only.
    const p=mean.map((v,i)=>v+amount*state.full[i]),f=mesh.geometry.index.array;
    for(let i=0;i<p.length;i+=3)lines.push('v '+p[i].toFixed(6)+' '+p[i+1].toFixed(6)+' '+p[i+2].toFixed(6));
    for(const [k,{first,count}] of ranges.entries()){
      lines.push('o '+codes[k]);
      for(let i=first;i<first+count;i+=3)lines.push('f '+(1+f[i])+' '+(1+f[i+1])+' '+(1+f[i+2]));
    }
    return lines.join('\n');
  }
  return {reset,update,obj,focus,compare,
    signedMaps:()=>({normal:study.map(state.probes[active].effect,false).values,
      local:study.map(state.probes[active].effect,true).values}),
    heatmap:()=>state.probes[active]?.map?.map(Math.sqrt),
    zoom(factor){
      const d=camera.position.sub(controls.target);
      d.setLength(T.MathUtils.clamp(d.length()*factor,controls.minDistance,controls.maxDistance));
      camera.position.add(controls.target);controls.update();render();
    }};
}
