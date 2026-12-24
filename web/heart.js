import * as T from './vendor/three.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { anchorMarks,indent } from './landmarks.js';

// Reader for the specific unpacked HRA v1.3 GLB. All vertices share atlas coordinates.
function parts(buffer) {
  const view = new DataView(buffer);
  const bytes = view.getUint32(12,true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,bytes)));
  function read(id) {
    const a = meta.accessors[id], v = meta.bufferViews[a.bufferView];
    const C = a.componentType === 5123 ? Uint16Array : Float32Array;
    return new C(buffer,28+bytes+(v.byteOffset||0)+(a.byteOffset||0),a.count*(a.type==='VEC3'?3:1)).slice();
  }
  return meta.nodes.filter(n => n.mesh !== undefined).map(n => {
    const prim = meta.meshes[n.mesh].primitives[0];
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(read(prim.attributes.POSITION),3));
    g.setIndex(new T.BufferAttribute(read(prim.indices),1));
    g.translate(-0.01872734, -0.47708879, -0.0375809);
    g.scale(14,14,14);
    const name = n.name.slice(5);
    const color = ({left_cardiac_atrium:0xe99279, right_cardiac_atrium:0x7598bd,
      heart_left_ventricle:0xd75449,heart_right_ventricle:0x496e99,interventricular_septum:0xf5be89})[name]
      || (name.includes('valve') ? 0xffe7b4 : 0xbf635c);
    const obj = new T.Mesh(g,new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:0.39}));
    obj.name=name;
    obj.userData.base=g.attributes.position.array.slice();
    return obj;
  });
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
  const response=await fetch('./assets/heart.glb');
  if(!response.ok)throw Error('无法加载心脏模板');
  const meshes=parts(await response.arrayBuffer());
  scene.add(...meshes);
  let anchors=[],active=-1,stamp='';
  const layer=document.getElementById('markers');
  function render(){
    renderer.render(scene,camera);
    for(const [i,a] of anchors.entries()){
      const pt=new T.Vector3(...a.xyz).project(camera);
      const pin=layer.children[i];
      pin.style.left=(pt.x+1)*50+'%';pin.style.top=(1-pt.y)*50+'%';
      pin.hidden=Math.abs(pt.x)>.97||Math.abs(pt.y)>.97||!meshes.find(m=>m.name===a.name).visible;
      pin.classList.toggle('rear',new T.Vector3(...a.dir).dot(camera.position)<0);
      pin.setAttribute('aria-pressed',String(active===i));
    }
  }
  controls.addEventListener('change',render);
  const reset=()=>{
    camera.position.set(2.6,4,1).normalize().multiplyScalar(4.84*Math.max(1,1.05/camera.aspect));
    controls.target.set(0,-.02,0);
    controls.update();render();
  };
  const resize=()=>{
    const {clientWidth:w,clientHeight:h}=canvas;
    if(!w||!h)return;
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();render();
  };
  new ResizeObserver(resize).observe(canvas);resize();reset();
  function update(params,strength,wire,cut,marks,index){
    const {ratio,fissure,branch,texture}=params;
    active=index;
    if(stamp!==JSON.stringify(marks)){
      stamp=JSON.stringify(marks);
      anchors=anchorMarks(marks,meshes);
      layer.replaceChildren(...anchors.map((a,i)=>{
        const pin=document.createElement('button');
        pin.className='pin';pin.textContent=a.id;pin.title=a.zone+' → '+a.region+'（假设）';
        pin.onclick=()=>select(i);
        return pin;
      }));
    }
    const shift=[0,0,0];
    const squeeze=(ratio-.9)*.33, tilt=(texture-.45)*.26;
    for(const mesh of meshes){
      const pos=mesh.geometry.attributes.position, base=mesh.userData.base;
      for(let i=0;i<base.length;i+=3){
        const x=base[i],y=base[i+1],z=base[i+2];
        indent(x,y,z,anchors,strength,shift);
        const angle=strength*(.32*fissure+.14*branch)*y;
        const co=Math.cos(angle),si=Math.sin(angle);
        const u=x*(1+strength*squeeze)+strength*tilt*y;
        const v=z*(1+strength*.16*(texture-.5));
        pos.array[i]=co*u+si*v-shift[0];
        pos.array[i+1]=y*(1-strength*squeeze*.55)-shift[1];
        pos.array[i+2]=co*v-si*u-shift[2];
      }
      pos.needsUpdate=true;
      mesh.geometry.computeVertexNormals();
      mesh.geometry.computeBoundingSphere();
      mesh.visible=!(cut && mesh.name==='heart_right_ventricle');
      mesh.material.wireframe=wire;
    }
    for(const a of anchors){
      const p=meshes.find(m=>m.name===a.name).geometry.attributes.position.array;
      a.xyz=Array.from(p.subarray(a.vertex*3,a.vertex*3+3));
      a.localOffset=a.dir.map(d=>-d*strength*a.amplitude);
      a.depthPct=100*strength*a.amplitude/1.47609;
    }
    render();
    return anchors;
  }
  function focus(i){
    const a=anchors[i];
    if(!a)return;
    controls.target.set(...a.xyz).multiplyScalar(.64);
    camera.position.set(...a.dir).multiplyScalar(3.4).add(controls.target);
    controls.update();render();
  }
  function obj(){
    const lines=['# Tongue2Heart - illustrative deformation only, arbitrary units',
      '# Based on Browne & Schlehlein, HuBMAP Heart Male v1.3, CC BY 4.0',
      '# https://doi.org/10.48539/HBM564.WKNG.249 https://creativecommons.org/licenses/by/4.0/'];
    let offset=1;
    for(const m of meshes){
      const p=m.geometry.attributes.position.array, f=m.geometry.index.array;
      lines.push('o '+m.name);
      for(let i=0;i<p.length;i+=3)lines.push('v '+p[i].toFixed(6)+' '+p[i+1].toFixed(6)+' '+p[i+2].toFixed(6));
      for(let i=0;i<f.length;i+=3)lines.push('f '+(offset+f[i])+' '+(offset+f[i+1])+' '+(offset+f[i+2]));
      offset+=p.length/3;
    }
    return lines.join('\n');
  }
  return {reset,update,obj,focus,zoom(factor){
    const d=camera.position.sub(controls.target);
    d.setLength(T.MathUtils.clamp(d.length()*factor,controls.minDistance,controls.maxDistance));
    camera.position.add(controls.target);controls.update();render();
  }};
}
