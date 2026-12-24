import * as T from './vendor/three.js';

// Draw only the nearest wire surface of the mean. Its depth pass is separate
// from the generated solid so that the mean remains visible on both sides.
export function meanLayer(mesh,renderer,camera){
  const geometry=mesh.geometry.clone();
  const scene=new T.Scene();
  const depth=new T.Mesh(geometry,new T.MeshBasicMaterial({
    colorWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:2
  }));
  const lines=new T.Mesh(geometry,new T.MeshBasicMaterial({
    wireframe:true,color:0x007e85,transparent:true,opacity:.40,depthWrite:false,side:T.DoubleSide
  }));
  depth.scale.copy(mesh.scale);lines.scale.copy(mesh.scale);
  scene.add(depth,lines);
  return (opacity=.40)=>{
    lines.material.opacity=opacity;
    const {start,count}=mesh.geometry.drawRange;
    geometry.setDrawRange(start,count);
    renderer.autoClear=false;
    renderer.clearDepth();
    renderer.render(scene,camera);
    renderer.autoClear=true;
  };
}

const svgNS='http://www.w3.org/2000/svg';
function shape(tag,attrs){
  const el=document.createElementNS(svgNS,tag);
  for(const [name,val] of Object.entries(attrs))el.setAttribute(name,val);
  return el;
}

// Pin anchors use the identical zero-based vertex on the two geometries.
// Only labels move to avoid collisions. A dashed leader may cross the surface.
export function drawLeaders(traces,points,w,h){
  const compact=w<510;
  const sorted=points.filter(p=>!p.pin.hidden).sort((a,b)=>a.u-b.u);
  const leftCount=Math.round(sorted.length/2);
  const sides=sorted.length===1?[sorted.filter(p=>p.u<w/2),sorted.filter(p=>p.u>=w/2)]:
    [sorted.slice(0,leftCount),sorted.slice(leftCount)];
  const edges=[],dots=[];
  for(const [side,items] of sides.entries()){
    items.sort((a,b)=>a.v-b.v);
    const top=compact?43:84,bottom=h-(compact?24:50);
    const gap=Math.min(compact?29:67,(bottom-top)/Math.max(1,items.length-1));
    let last=top-gap;
    for(const [j,p] of items.entries()){
      const {pin,u,v,mu,mv}=p;
      pin.classList.toggle('dense',gap<44);
      pin.classList.toggle('tight',gap<61);
      const margin=compact?5:20;
      const x=side?w-margin-(compact?0:58)-pin.offsetWidth/2:margin+pin.offsetWidth/2;
      const y=Math.max(last+gap,Math.min(v,bottom-gap*(items.length-1-j)));
      last=y;
      pin.style.left=x+'px';pin.style.top=y+'px';
      const end=x+(side?-1:1)*pin.offsetWidth/2;
      const color=pin.dataset.sign==='positive'?'#bd411e':pin.dataset.sign==='negative'?'#215baf':
        pin.dataset.channel==='cracks'?'#8b4b09':'#155467';
      const d='M'+end+' '+y+' H'+(end+(side?-10:10))+' L'+u+' '+v;
      edges.push(shape('path',{d,stroke:'white','stroke-width':3,fill:'none',opacity:.86}),
        shape('path',{d,stroke:color,'stroke-width':1.4,fill:'none','stroke-dasharray':pin.classList.contains('rear')?'4 3':'none'}));
      dots.push(shape('line',{x1:mu,y1:mv,x2:u,y2:v,stroke:'#1e3744','stroke-width':2}),
        shape('circle',{cx:mu,cy:mv,r:5,fill:'white',stroke:'#007e85','stroke-width':2}),
        shape('circle',{cx:u,cy:v,r:3.7,fill:color,stroke:'white','stroke-width':1.3}));
    }
  }
  traces.replaceChildren(...edges,...dots);
}
