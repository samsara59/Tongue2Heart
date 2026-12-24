import * as T from './vendor/three.js';
import { OrbitControls } from './vendor/OrbitControls.js';

const SCALE=1/65;
function ventricles(buffer){
  let offset=0;
  function read(type,n){
    const a=new type(buffer,offset,n);
    offset+=a.byteLength;return a;
  }
  const [n,t,d,version]=read(Uint32Array,4);
  if(n!==99953||t!==199902||d!==20||version!==1)throw Error('网格版本不匹配。');
  const mean=read(Float32Array,3*n),faces=read(Uint32Array,3*t);
  const scale=read(Float32Array,d),basis=read(Int16Array,3*n*d);
  const labels=read(Uint8Array,n),mix=read(Uint8Array,n);
  if(offset!==buffer.byteLength)throw Error('形状模型不完整。');
  const colors=new Float32Array(3*n);
  const lv=new T.Color(0xd75449),rv=new T.Color(0x496e99),c=new T.Color();
  for(let i=0;i<n;i++){
    c.copy(rv).lerp(lv,mix[i]/255);
    if(labels[i]===1)c.set(0xe6ae73);
    c.toArray(colors,3*i);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(mean.slice(),3));
  g.setAttribute('color',new T.BufferAttribute(colors.slice(),3));
  g.setIndex(new T.BufferAttribute(faces,1));
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.46}));
  mesh.scale.setScalar(SCALE);
  function displacement(weights){
    const a=scale.map((v,i)=>v*weights[i]),out=new Float32Array(3*n);
    for(let i=0,j=0;i<out.length;i++){
      let sum=0;
      for(let k=0;k<d;k++)sum+=a[k]*basis[j++];
      out[i]=sum;
    }
    return out;
  }
  const coordinates=(a,i)=>Array.from(a.subarray(3*i,3*i+3));
  function explain(result){
    const full=displacement(result.weights);
    const probes=result.variants.map(({altered,...m},k)=>{
      const delta=displacement(result.weights.map((x,i)=>x-altered[i]));
      let vertex=-1,peak=0;
      const map=new Float32Array(n);
      for(let j=0;j<n;j++){
        const p=j*3;
        map[j]=delta[p]**2+delta[p+1]**2+delta[p+2]**2;
        if(map[j]>peak){peak=map[j];vertex=j;}
      }
      const zone=m.zone||('图'+(m.side<0?'左':'右')+(m.t<.33?'上':m.t<.67?'中':'下')+'缘');
      const base={...m,zone,id:k+1,peakMM:Math.sqrt(peak),vertex};
      if(peak<1e-10)return {...base,vertex:null,region:'无可测变化',peakMM:0};
      const name=['','心底','心外膜','左室内膜','右室内膜','心尖'][labels[vertex]];
      const part=labels[vertex]===2?(mean[vertex*3+1]>16?'上部':mean[vertex*3+1]<-16?'下部':'中部'):'';
      return {...base,region:name+part,ref:coordinates(mean,vertex),delta:coordinates(delta,vertex),
        xyz:coordinates(full,vertex).map((v,i)=>v+mean[3*vertex+i]),map};
    });
    return {probes,full};
  }
  return {n,mean,colors,mesh,explain};
}

export async function createViewer(canvas,select){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(31,1,.1,50);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false; controls.minDistance=2; controls.maxDistance=9;
  scene.add(new T.HemisphereLight(0xfff9f0,0xe7e1f8,.92));
  for(const [x,y,z,col,intensity] of [[-3,5,4,0xfff4eb,2.15],[1,3,-3,0xffeed9,2.3],[3,-1,2,0xd6ebff,0.62]]){
    const light=new T.DirectionalLight(col,intensity);
    light.position.set(x,y,z);scene.add(light);
  }
  const response=await fetch('./assets/ventricles.bin');
  if(!response.ok)throw Error('无法加载双心室模型。');
  const {mesh,mean,colors,explain,n}=ventricles(await response.arrayBuffer());
  scene.add(mesh);
  let state,previous,active=-1,amount=1,heat=false;
  const layer=document.getElementById('markers');
  const pos=mesh.geometry.attributes.position;
  const world=i=>new T.Vector3().fromBufferAttribute(pos,i).multiplyScalar(SCALE);
  function render(){
    renderer.render(scene,camera);
    if(!state)return;
    const points=[],w=layer.clientWidth,h=layer.clientHeight;
    for(const [i,a] of state.probes.entries()){
      const pin=layer.children[i];
      pin.hidden=a.vertex===null||!amount||(active>=0&&active!==i);
      if(pin.hidden)continue;
      const v=world(a.vertex),pt=v.clone().project(camera);
      const u=(pt.x+1)*w/2,vv=(1-pt.y)*h/2;
      points.push({pin,x:u,y:vv,u,v:vv});
      pin.hidden=Math.abs(pt.x)>.97||Math.abs(pt.y)>.97;
      pin.classList.toggle('rear',v.dot(camera.position)<0);
      pin.setAttribute('aria-pressed',String(active===i));
    }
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
    camera.position.set(.48,.65,1).normalize().multiplyScalar(4.32*Math.max(1,1.05/camera.aspect));
    controls.target.set(0,0,0);controls.update();render();
  };
  const resize=()=>{
    const {clientWidth:w,clientHeight:h}=canvas;
    if(!w||!h)return;
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();render();
  };
  new ResizeObserver(resize).observe(canvas);resize();reset();
  function update(result,strength,wire,cut,index){
    active=index;amount=strength;
    if(previous!==result){
      previous=result;
      state=explain(result);
      layer.replaceChildren(...state.probes.map((a,i)=>{
        const b=document.createElement('button');
        b.className='pin';b.textContent=a.id;b.title=a.zone+' · '+a.region;
        b.onclick=()=>select(i);return b;
      }));
    }
    const g=mesh.geometry,attr=g.attributes.color;
    const selected=state.probes[active];
    heat=!!(amount&&selected?.map);
    attr.array.set(colors);
    if(heat){
      const cool=new T.Color(0x36648c),warm=new T.Color(0xffd354),hot=new T.Color(0xd53e27);
      const tmp=new T.Color();
      for(let i=0;i<n;i++){
        const ratio=Math.sqrt(selected.map[i])/selected.peakMM;
        if(ratio<.65)tmp.copy(cool).lerp(warm,ratio/.65);else tmp.copy(warm).lerp(hot,(ratio-.65)/.35);
        tmp.toArray(attr.array,i*3);
      }
    }
    document.querySelector('.legend').hidden=heat;
    document.getElementById('scale').hidden=!heat;
    attr.needsUpdate=true;
    for(let i=0;i<mean.length;i++)pos.array[i]=mean[i]+amount*state.full[i];
    pos.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();
    mesh.material.wireframe=wire;
    mesh.material.transparent=cut;mesh.material.opacity=cut ? .29 : 1;
    mesh.material.depthWrite=!cut;
    render();
    return state.probes.map(({map,...a})=>a);
  }
  function focus(i){
    const a=state?.probes[i];
    if(!a||a.vertex===null)return;
    const v=world(a.vertex);
    controls.target.copy(v).multiplyScalar(.63);
    camera.position.copy(v).normalize().multiplyScalar(3.5).add(controls.target);
    controls.update();render();
  }
  function obj(){
    const lines=['# Tongue2Heart - synthetic biventricular shape, centered mm, blend '+amount,
      '# Schuler and Loewe, 2021, https://doi.org/10.5281/zenodo.4506463',
      '# CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ - rotated, truncated and resampled',
      'o ventricles'];
    const p=pos.array,f=mesh.geometry.index.array;
    for(let i=0;i<p.length;i+=3)lines.push('v '+p[i].toFixed(6)+' '+p[i+1].toFixed(6)+' '+p[i+2].toFixed(6));
    for(let i=0;i<f.length;i+=3)lines.push('f '+(1+f[i])+' '+(1+f[i+1])+' '+(1+f[i+2]));
    return lines.join('\n');
  }
  return {reset,update,obj,focus,
    heatmap:()=>state.probes[active]?.map?.map(Math.sqrt),
    zoom(factor){
      const d=camera.position.sub(controls.target);
      d.setLength(T.MathUtils.clamp(d.length()*factor,controls.minDistance,controls.maxDistance));
      camera.position.add(controls.target);controls.update();render();
    }};
}
