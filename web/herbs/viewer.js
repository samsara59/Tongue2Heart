import * as T from '../vendor/three.js';
import {OrbitControls} from '../vendor/OrbitControls.js';
import {names} from '../anatomy.js';
export function createDisplay(g,onPick,scope=document){
  const $=id=>scope===document?document.getElementById(id):scope.querySelector('[data-ui="'+id+'"]');
  let site;
  const el=$('heart'),renderer=new T.WebGLRenderer({canvas:el,antialias:true,alpha:true,preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,1,2500);
  const orbit=new OrbitControls(camera,el);
  orbit.enablePan=false;orbit.minDistance=135;orbit.maxDistance=900;
  scene.add(new T.HemisphereLight(0xfff8f0,0xe5efff,1.25));
  for(const [x,y,z,value] of [[-3,5,4,1.9],[3,1,-3,2.6],[3,-1,2,.45]]){
    const light=new T.DirectionalLight(0xffffff,value);light.position.set(x,y,z);scene.add(light);
  }
  const geom=new T.BufferGeometry(),colors=new T.BufferAttribute(new Float32Array(3*g.n),3);
  geom.setAttribute('position',new T.BufferAttribute(g.xyz.slice(),3));geom.setAttribute('color',colors);
  geom.setIndex(new T.BufferAttribute(g.index,1));geom.computeVertexNormals();
  const ranges=names.map(()=>({start:-1,n:0}));
  for(let i=0;i<g.index.length;i+=3){
    const range=ranges[g.labels[g.index[i]]];
    if(range.start<0)range.start=i;
    if(range.start+range.n!==i)throw Error('结构编号顺序异常');
    range.n+=3;
  }
  const materials=ranges.map(({start,n},i)=>{
    geom.addGroup(start,n,i);
    return new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.67});
  });
  const solid=new T.Mesh(geom,materials);
  const marker=new T.Mesh(new T.SphereGeometry(2.1,24,16),new T.MeshBasicMaterial({color:0xffffff,depthTest:false}));
  marker.renderOrder=2;scene.add(solid,marker);
  function render(){renderer.render(scene,camera);}
  function reset(){
    const pos=geom.attributes.position;
    const center=new T.Vector3(0,4,0);
    let distance=460;
    if($('isolate').checked&&site){
      const box=new T.Box3();
      for(let i=0;i<g.n;i++)if(g.labels[i]===g.labels[site.seed])box.expandByPoint(new T.Vector3().fromBufferAttribute(pos,i));
      box.getCenter(center);distance=box.getSize(new T.Vector3()).length()*1.75;
    }
    const direction=new T.Vector3(.2,.16,1);
    if(site?.field){
      const vertex=new T.Vector3().fromBufferAttribute(pos,site.seed);
      direction.fromBufferAttribute(geom.attributes.normal,site.seed);
      const box=new T.Box3();
      for(let i=0;i<g.n;i++)if(g.labels[i]===g.labels[site.seed])box.expandByPoint(new T.Vector3().fromBufferAttribute(pos,i));
      if(direction.dot(vertex.clone().sub(box.getCenter(new T.Vector3())))<0)direction.negate();
      if($('isolate').checked){
        center.copy(vertex);distance=Math.max(orbit.minDistance,site.radius*10);
      }
    }
    camera.position.copy(direction).normalize().multiplyScalar(distance*Math.max(1,.98/camera.aspect)).add(center);
    orbit.target.copy(center);orbit.update();render();
  }
  function resize(){
    if(!el.clientHeight||!el.clientWidth)return;
    renderer.setSize(el.clientWidth,el.clientHeight,false);
    camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix();reset();
  }
  new ResizeObserver(resize).observe(el);resize();orbit.addEventListener('change',render);
  $('home').onclick=reset;
  const ray=new T.Raycaster();
  let start;
  el.addEventListener('pointerdown',e=>{start=[e.clientX,e.clientY];});
  el.addEventListener('pointerup',e=>{
    if(!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>4)return;
    const b=el.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-b.left)/b.width-1,1-2*(e.clientY-b.top)/b.height),camera);
    const hit=ray.intersectObject(solid,false)[0];if(!hit)return;
    const v=[hit.face.a,hit.face.b,hit.face.c].sort((a,b)=>new T.Vector3().fromArray(g.xyz,3*a).distanceTo(hit.point)-new T.Vector3().fromArray(g.xyz,3*b).distanceTo(hit.point))[0];
    onPick(v);
  });
  const on=new T.Color(0xe7954d),off=new T.Color(0x5b98a5),base=new T.Color(0x8daaa5),hot=new T.Color();
  const ink=new T.Color();
  function update(selected){
    site=selected;
    const label=g.labels[site.seed],range=ranges[label],alone=$('isolate').checked;
    geom.setDrawRange(alone?range.start:0,alone?range.n:g.index.length);
    materials.forEach((material,i)=>{
      material.transparent=i!==label;
      material.depthWrite=i===label;
      material.opacity=i===label?1:.14;
    });
    if(site.field){
      hot.set(site.tint);
      for(let i=0;i<g.n;i++){
        ink.copy(g.labels[i]===label?base:off);
        ink.lerp(hot,Math.sqrt(Math.min(1,site.field[i]/site.limit))).toArray(colors.array,3*i);
      }
      marker.scale.setScalar(.45);
    }else for(let i=0;i<g.n;i++)(g.labels[i]===label?on:off).toArray(colors.array,3*i);
    colors.needsUpdate=true;
    marker.visible=!!site.picked;
    marker.position.fromArray(g.xyz,3*site.seed);
    render();
  }
  function replace(next){
    if(next.n!==g.n||next.index!==g.index)throw Error('全心网格拓扑改变');
    g=next;
    geom.attributes.position.array.set(g.xyz);
    geom.attributes.position.needsUpdate=true;
    geom.computeVertexNormals();geom.computeBoundingSphere();
  }
  return {update,reset,replace};
}
