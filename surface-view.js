import * as T from './vendor/three.js';

const $=id=>document.getElementById(id);
const fmt=(value,k=3)=>Math.abs(value).toFixed(k);
const difference=(v,k=3)=>Math.abs(v)<.5*10**(-k)?'≈0':(v>0?'+':'−')+fmt(v,k);
const accent=v=>v>0?'#b64523':v<0?'#145dab':'#405751';

// Plot the actual responses along the mesh walk, without curve fitting.
function profilePlot(points){
  if(!points?.length)return '<p>此处无法提取可靠的双侧路径。</p>';
  const width=Math.max(...points.map(p=>Math.abs(p.x))),peak=points.find(p=>p.x===0);
  const scale=Math.max(.0005,...points.map(p=>Math.abs(p.mm)));
  const x=p=>177+140*p.x/width,y=p=>63-40*p.mm/scale;
  const path=points.map(p=>x(p)+','+y(p)).join(' ');
  return '<svg viewBox="0 0 354 138" role="img" aria-label="沿白线的局部凹凸差，单位毫米">'+
    '<text x="8" y="13">局部位移差 · mm</text><text x="346" y="13" text-anchor="end">标记处 '+difference(peak.mm)+'</text>'+
    '<path stroke="#ced9d6" stroke-dasharray="4 3" d="M25 63H329 M177 22V106"/>'+
    '<text x="7" y="36" fill="#b64523">凸</text><text x="7" y="67">0</text><text x="7" y="103" fill="#145dab">凹</text>'+
    '<polyline points="'+path+'" stroke="#315a57" stroke-width="2.1" fill="none" stroke-linejoin="round"/>'+
    points.map(p=>'<circle cx="'+x(p)+'" cy="'+y(p)+'" r="'+(p===peak?5.5:3.6)+'" fill="'+accent(p.mm)+'" stroke="white" stroke-width="1.2"><title>'+difference(p.mm,4)+' mm</title></circle>').join('')+
    '<text x="24" y="129">−'+fmt(width,1)+'</text><text x="177" y="129" text-anchor="middle">取样点</text><text x="332" y="129" text-anchor="end">+'+fmt(width,1)+' mm</text></svg>';
}

function bendPlot(probes){
  const scores=probes.filter(p=>p.curve);
  const limit=Math.max(.000001,...scores.map(p=>Math.abs(p.smoothness.changeDeg)));
  return '<div class="bendTitle">逐段遮挡对照 · 保留时减去遮挡时</div>'+scores.map(p=>{
    const d=p.smoothness.changeDeg;
    return '<div class="bendRow"><b>'+p.tag+'</b><span><i style="'+(d<0?'right':'left')+
      ':50%;width:'+49*Math.abs(d)/limit+'%;background:'+accent(d)+'"></i></span><em style="color:'+accent(d)+'">'+
      difference(d,4)+'°</em></div>';
  }).join('')+'<div class="bendEnds"><span>更平缓</span><span>0</span><span>转折更大</span></div>';
}

function choices(el,probes,chosen,select,union){
  el.replaceChildren();
  function add(tag,index,pressed){
    const button=document.createElement('button');
    button.textContent=tag;button.setAttribute('aria-pressed',String(pressed));
    button.onclick=()=>select(index);el.append(button);
  }
  if(union)add('全部',-1,!chosen);
  for(const p of probes)add(p.tag,p.id-1,p===chosen);
}

// Mark two visible examples of opposite signs. Only the frontmost surface
// is eligible. These are local vertex averages, not whole-region scores.
function markBends(ctx,camera,object,position,values,region){
  const ray=new T.Raycaster(),{width:w,height:h}=ctx.canvas;
  const ordered=Array.from(values.keys()).filter(i=>Number.isFinite(values[i])&&Math.abs(values[i])>=.005)
    .sort((i,j)=>Math.abs(values[j])-Math.abs(values[i]));
  const picks=[];
  for(const sign of [-1,1]){
    let tries=0;
    for(const i of ordered){
      if(Math.sign(values[i])!==sign)continue;
      const world=position(i),p=world.clone().project(camera),x=(1+p.x)*w/2,y=(1-p.y)*h/2;
      if(picks.some(a=>Math.hypot(a.x-x,a.y-y)<62))continue;
      if(++tries>96)break;
      ray.setFromCamera(p,camera);
      ray.far=ray.ray.origin.distanceTo(world)-.00001;
      if(ray.intersectObject(object,false).length)continue;
      picks.push({x,y,i});break;
    }
  }
  picks.sort((a,b)=>a.x-b.x);
  const labels=[];
  for(const [k,{x,y,i}] of picks.entries()){
    const d=values[i],color=accent(d),text=difference(d,2)+'°',name=region(i);
    const left=picks.length===1?x>w/2:k===0;
    const bx=left?8:w-176,by=Math.max(8,Math.min(h-98,y-45+(y<h/2?-65:65)));
    ctx.beginPath();ctx.moveTo(left?bx+168:bx,by+45);ctx.lineTo(x,y);
    ctx.strokeStyle='white';ctx.lineWidth=10;ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=5;ctx.stroke();
    ctx.beginPath();ctx.arc(x,y,12,0,2*Math.PI);
    ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='white';ctx.stroke();
    ctx.beginPath();ctx.roundRect(bx,by,168,90,16);ctx.fill();
    ctx.fillStyle='white';ctx.textAlign='center';ctx.font='600 27px system-ui';
    ctx.fillText(name,bx+84,by+34);
    ctx.font='bold 35px system-ui';ctx.fillText(text,bx+84,by+76);
    labels.push(name+' '+text);
  }
  ctx.canvas.setAttribute('aria-label','中部局部转角变化示例 '+labels.join('，'));
}

export function createSurfacePanel({renderer,scene,mesh,mean,select,region}){
  // A separate scene keeps its draw range and colors out of the OBJ,
  // the four-way comparison, and the interactive full heart.
  const study=scene.clone(),object=study.children.find(o=>o.isMesh);
  const g=object.geometry=mesh.geometry.clone(),attr=g.attributes;
  object.material=mesh.material.clone();object.material.roughness=.76;
  const n=mean.length/3,scale=object.scale.x;
  const position=i=>new T.Vector3().fromBufferAttribute(attr.position,i).multiplyScalar(scale);
  const cold=new T.Color(0x155bc4),hot=new T.Color(0xe34b20),mid=new T.Color(0xffefd3),off=new T.Color(0xb2c1c3);
  const color=new T.Color();
  function image(canvas,field,signal,point){
    const {values,limit}=signal;
    for(let i=0;i<n;i++){
      const value=values[i];
      if(!Number.isFinite(value))color.copy(off);
      else color.copy(mid).lerp(value<0?cold:hot,Math.sqrt(Math.min(1,Math.abs(value)/(limit||1))));
      color.toArray(attr.color.array,i*3);
    }
    for(let i=0;i<mean.length;i++)attr.position.array[i]=mean[i]+field[i];
    attr.position.needsUpdate=attr.color.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();
    const aim=new T.Vector3(0,0,1),index=g.index.array;
    let start=0,end=index.length;
    if(point){
      const group=point.group;
      start=group.first;end=start+group.count;
      aim.fromArray(point.signed.outward);
    }
    g.setDrawRange(start,end-start);
    const box=new T.Box3();
    for(let i=start;i<end;i++)box.expandByPoint(position(index[i]));
    const center=box.getCenter(new T.Vector3());
    const camera=new T.OrthographicCamera(-1,1,1,-1,.01,30);
    if(Math.abs(aim.y)>.96)camera.up.set(0,0,1);
    camera.position.copy(center).addScaledVector(aim,7);camera.lookAt(center);
    camera.updateMatrixWorld(true);
    const bounds=new T.Box3();
    for(let i=start;i<end;i++)bounds.expandByPoint(position(index[i]).applyMatrix4(camera.matrixWorldInverse));
    const size=bounds.getSize(new T.Vector3()),middle=bounds.getCenter(new T.Vector3());
    const aspect=canvas.width/canvas.height,h=Math.max(size.y,size.x/aspect)*.55;
    camera.left=middle.x-h*aspect;camera.right=middle.x+h*aspect;
    camera.top=middle.y+h;camera.bottom=middle.y-h;
    camera.updateProjectionMatrix();
    renderer.render(study,camera);
    const ctx=canvas.getContext('2d'),w=canvas.width,height=canvas.height;
    ctx.clearRect(0,0,w,height);ctx.drawImage(renderer.domElement,0,0,w,height);
    if(!point)markBends(ctx,camera,object,position,values,region);
    if(point){
      const xy=id=>{
        const p=position(id).project(camera);return [(p.x+1)*w/2,(1-p.y)*height/2];
      };
      ctx.lineJoin='round';ctx.lineCap='round';
      ctx.beginPath();
      for(const [j,p] of point.profile.entries()){
        const [a,b]=xy(p.vertex);if(!j)ctx.moveTo(a,b);else ctx.lineTo(a,b);
      }
      ctx.lineWidth=8;ctx.strokeStyle='#122a3599';ctx.stroke();
      ctx.lineWidth=4;ctx.strokeStyle='white';ctx.stroke();
      const [a,b]=xy(point.vertex);
      ctx.beginPath();ctx.arc(a,b,14,0,Math.PI*2);ctx.fillStyle=accent(point.signed.featureLocalMM);
      ctx.fill();ctx.lineWidth=6;ctx.stroke();
    }
  }
  const key=(el,left,right,max,unit)=>{
    el.innerHTML='<span>'+left+'</span><i></i><span>'+right+'</span><b>±'+fmt(max,unit==='°'?2:3)+unit+'</b>';
  };
  let previous,chosenTooth,chosenCrack,lastActive;
  function update(state,active){
    if(!document.body.classList.contains('closeUp')){previous=null;return;}
    if(state===previous&&active===lastActive)return;
    lastActive=active;
    const teeth=state.probes.filter(p=>p.channel==='marks'&&p.signed?.featureLocalMM!=null);
    const cracks=state.probes.filter(p=>p.channel==='cracks'&&p.curve);
    if(state!==previous){
      chosenTooth=teeth.slice().sort((a,b)=>a.signed.featureLocalMM-b.signed.featureLocalMM)[0];
      if(chosenTooth?.signed.featureLocalMM>=0)chosenTooth=teeth.slice().sort((a,b)=>b.signed.featureLocalMM-a.signed.featureLocalMM)[0];
      chosenCrack=null;
    }
    if(active<0)chosenCrack=null;
    previous=state;
    const pick=state.probes[active];
    if(teeth.includes(pick))chosenTooth=pick;
    if(cracks.includes(pick))chosenCrack=pick;
    const tooth=chosenTooth,curve=chosenCrack?.curve||state.union;
    $('toothCard').hidden=!tooth;$('centerCard').hidden=!curve;
    $('noSurface').hidden=!!(tooth&&curve);
    $('noSurface').querySelector('span').textContent=(!tooth&&!curve?'没有可比较的标记':!tooth?'没有可比较的齿痕点':'没有可比较的中央裂纹段')+'，未生成对应读数。';
    if(tooth){
      choices($('toothChoices'),teeth,tooth,select,false);
      const d=tooth.signed.featureLocalMM;
      $('toothStat').innerHTML='<strong style="color:'+accent(d)+'">'+(Math.abs(d)<.0005?'约 0':(d<0?'更凹 ':'更凸 ')+fmt(d))+' mm</strong><span>'+tooth.tag+' · '+tooth.region+'</span>';
      image($('toothMap'),state.full,tooth.relief,tooth);
      key($('toothKey'),'更凹','更凸',tooth.relief.limit,' mm');
      $('profileGraph').innerHTML=profilePlot(tooth.profile);
      $('toothNote').textContent='白线沿网格取样，圆点是响应峰值。曲线显示扣除周围移动后的差值，纵轴放大。不能据此认定存在缺损。';
    }
    if(curve){
      choices($('crackChoices'),cracks,chosenCrack,select,true);
      const s=curve.summary,d=s.changeDeg;
      const desc=Math.abs(d)<.00005?'变化约为零':d<0?'转角减小':'转角增大';
      $('bendStat').innerHTML='<strong style="color:'+accent(d)+'">平均'+desc+' '+difference(d,4)+'°</strong><span>'+(chosenCrack?.tag||'全部裂纹段')+'</span>';
      image($('bendMap'),state.full,curve,null);
      key($('bendKey'),'更平缓','转折更大',curve.limit,'°');
      $('bendGraph').innerHTML=bendPlot(cracks);
      const pct=s.maskedDeg>1e-8?'（'+difference(100*d/s.maskedDeg,3)+'%）':'';
      $('bendNote').textContent='中部平均转角从遮挡时的 '+fmt(s.maskedDeg,4)+'° 变为保留时的 '+fmt(s.keptDeg,4)+'°'+pct+'。图中数字为局部变化，灰区未计入。';
    }
  }
  return {update};
}
