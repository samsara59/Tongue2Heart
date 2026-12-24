import * as T from './vendor/three.js';

const $=id=>document.getElementById(id);
const ink='#143a41',muted='#49656b',blue='#1158ad',red='#b83916',green='#07776e';
const hue=d=>d<0?blue:d>0?red:muted;
const signed=(v,k)=>Math.abs(v)<.5*10**(-k)?'≈0':(v>0?'+':'−')+Math.abs(v).toFixed(k);
const relief=d=>d==null?'凹凸未定':Math.abs(d)<.0005?'约 0 mm':(d>0?'更凸 ':'更凹 ')+Math.abs(d).toFixed(3)+' mm';

// Two visible examples of the central angle field. Retain their vertex IDs
// during rotation so that all leaders remain attached to the same surface.
function examples(mesh,camera,world,signal,w,h){
  const ray=new T.Raycaster(),values=signal.values;
  const ordered=Array.from(values.keys()).filter(i=>Number.isFinite(values[i])&&Math.abs(values[i])>=.005)
    .sort((i,j)=>Math.abs(values[j])-Math.abs(values[i]));
  const picks=[];
  for(const sign of [-1,1]){
    let tries=0;
    for(const i of ordered){
      if(Math.sign(values[i])!==sign)continue;
      const vertex=world(i),p=vertex.clone().project(camera);
      if(picks.some(a=>Math.hypot((a.x-p.x)*w,(a.y-p.y)*h)<.18*h))continue;
      if(++tries>96)break;
      ray.setFromCamera(p,camera);
      ray.far=ray.ray.origin.distanceTo(vertex)-.00001;
      if(ray.intersectObject(mesh,false).length)continue;
      picks.push({x:p.x,y:p.y,i});break;
    }
  }
  return picks.map(a=>a.i);
}

function pen(ctx){
  ctx.lineCap=ctx.lineJoin='round';
  function text(t,x,y,size=14,fill=ink,weight=500,align='left',max=1450){
    ctx.fillStyle=fill;ctx.font=weight+' '+size+'px "Segoe UI","Microsoft YaHei","PingFang SC",sans-serif';
    ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(t,x,y,max);
  }
  function rect(x,y,w,h,r,fill,stroke,width=1){
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
  }
  function path(pts,stroke,width=1.5,dash=false){
    ctx.beginPath();ctx.strokeStyle=stroke;ctx.lineWidth=width;
    if(dash)ctx.setLineDash([4,4]);
    pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
    ctx.setLineDash([]);
  }
  function marker(x,y,r,fill,diamond=false,stroke='white'){
    ctx.save();ctx.translate(x,y);ctx.beginPath();
    if(diamond){ctx.rotate(Math.PI/4);ctx.rect(-r,-r,2*r,2*r);}
    else ctx.arc(0,0,r,0,2*Math.PI);
    ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke();ctx.restore();
  }
  return {text,rect,path,marker};
}

function layout(items,w,h){
  const narrow=w<540,top=narrow?99:98,bottom=h-(narrow?125:100);
  const sorted=items.sort((a,b)=>a.x-b.x);
  const half=Math.ceil(items.length/2);
  const sides=[sorted.slice(0,half),sorted.slice(half)];
  for(const [side,group] of sides.entries()){
    group.sort((a,b)=>a.y-b.y);
    const gap=Math.min(narrow?50:68,(bottom-top)/Math.max(1,group.length-1));
    let prev=top-gap;
    for(const [j,a] of group.entries()){
      a.left=!side;a.tight=gap<48;a.small=narrow;
      a.w=narrow?Math.min(90,w*.245):Math.min(140,w*.209);
      a.h=Math.min(gap-4,a.point?.curve?59:49);
      a.by=Math.max(prev+gap,Math.min(a.y,bottom-gap*(group.length-1-j)));
      a.bx=side?w-a.w-(narrow?4:14):narrow?4:14;
      prev=a.by;
    }
  }
}

function annotate(draw,items,active){
  const {path,marker,rect,text}=draw;
  for(const {x,y,bx,by,w,left,value,rear} of items){
    const end=left?bx+w:bx;
    const trace=[[x,y],[end+(left?8:-8),by],[end,by]];
    path(trace,'#ffffffcc',4.4);path(trace,hue(value),1.6,rear);
  }
  for(const {x,y,mx,my,bx,by,w,h,small,tight,point:p,name,value,index,button} of items){
    const accent=hue(value),selected=index===active,top=by-h/2;
    if(p){
      path([[mx,my],[x,y]],'#174e52',1.7);
      marker(mx,my,4.5,'white',false,green);
    }
    marker(x,y,selected?7:5.4,accent,!p);
    rect(bx,top,w,h,9,selected?'#fff7db':'#fffffff7',selected?'#ce9221':'#cbdbdc',selected?2:1);
    const cx=bx+w/2,compact=small||tight;
    if(!p){
      if(h<34)text('◆ '+name+' '+signed(value,2)+'°',cx,by,11,accent,700,'center',w-5);
      else{
        text('◆ '+name,cx,by-9,compact?10:13,ink,700,'center',w-4);
        text((compact?'':value>0?'转折增大 ':'更平缓 ')+signed(value,2)+'°',cx,by+9,compact?11:14,accent,700,'center',w-5);
      }
      continue;
    }
    const angle=p.smoothness?.changeDeg,tag=p.tag;
    const color=p.channel==='marks'?'#18556a':'#99520b';
    if(h<33){
      text(tag+' '+(angle!=null?signed(angle,4)+'°':relief(value)),cx,by,11,accent,700,'center',w-5);
    }else{
      const hasAngle=angle!=null&&h>=44,first=by-(hasAngle?17:9);
      if(!compact){
        const r=bx+9;rect(r,first-8,31,17,6,color);
        text(tag,r+15.5,first,12,'white',700,'center',29);
        text(name,r+38,first,13,ink,700,'left',w-53);
      }else text(tag+' '+name,cx,first,11,color,700,'center',w-6);
      text(relief(value),cx,by+(hasAngle?1:9),compact?11:14,accent,700,'center',w-6);
      if(hasAngle)text('中部 '+signed(angle,4)+'°',cx,by+17,compact?10:12,hue(angle),600,'center',w-6);
    }
    Object.assign(button.style,{left:cx+'px',top:by+'px',width:w+'px',height:h+'px'});
    button.setAttribute('aria-pressed',String(selected));
    button.title=tag+' · '+name+' · '+relief(value)+(angle!=null?' · 单段中部平均转角 '+signed(angle,4)+'°':'');
    button.setAttribute('aria-label',button.title);
  }
}

// The WebGL mesh, reference wire and label overlay share the live camera.
// The heatmap encodes only angle changes. The circles encode local offsets.
export function createSurfacePanel({mesh,camera,world,region,layer,canvas}){
  const overlay=$('surfaceInk'),ctx=overlay.getContext('2d');
  const cool=new T.Color(0x1457ce),warm=new T.Color(0xe13916);
  const mid=new T.Color(0xffe6cb),off=new T.Color(0xdea68e),color=new T.Color();
  let state,signal,tooth,crack,active=-1,spots,origin;
  function update(next,idx,source){
    if(next!==state||idx<0){tooth=null;crack=null;}
    state=next;active=idx;origin=source;
    const selected=state.probes[active];
    if(selected?.curve)crack=selected;
    if(selected?.channel==='marks')tooth=selected;
    const curve=crack?.curve||state.union;
    if(curve!==signal)spots=null;
    signal=curve;
    const attr=mesh.geometry.attributes.color;
    for(let i=0;i<attr.count;i++){
      const v=signal?.values[i];
      if(!Number.isFinite(v))color.copy(off);
      else color.copy(mid).lerp(v<0?cool:warm,Math.min(1,Math.pow(Math.abs(v)/(signal.limit||1),.4)));
      color.toArray(attr.array,3*i);
    }
    attr.needsUpdate=true;
    $('fullLabels').hidden=active<0;
    $('saveOverview').disabled=false;
  }
  function render(){
    if(!state)return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    if(overlay.width!==2*w||overlay.height!==2*h){overlay.width=2*w;overlay.height=2*h;}
    ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,w,h);
    const draw=pen(ctx),{path,text,rect,marker}=draw;
    const xy=p=>{
      const front=p.dot(camera.position)>0;
      const v=p.project(camera);
      return {x:(v.x+1)*w/2,y:(1-v.y)*h/2,rear:!front};
    };
    const at=i=>xy(world(i)),items=[];
    const teeth=state.probes.filter(p=>p.channel==='marks'&&p.profile?.length);
    const featured=tooth||teeth.slice().sort((a,b)=>a.signed.featureLocalMM-b.signed.featureLocalMM)[0];
    if(featured?.profile?.length){
      const route=featured.profile.map(p=>{const {x,y}=at(p.vertex);return [x,y];});
      path(route,'#153c47b0',5);path(route,'white',2.8);
      featured.profile.forEach((p,i)=>marker(...route[i],2.3,hue(p.mm)));
    }
    for(const [index,p] of state.probes.entries()){
      const button=layer.children[index];
      button.hidden=true;
      if(p.vertex==null)continue;
      const point=at(p.vertex);
      if(point.x<0||point.x>w||point.y<0||point.y>h)continue;
      button.hidden=false;
      const ref=xy(new T.Vector3().fromArray(p.ref).multiplyScalar(mesh.scale.x));
      items.push({...point,index,button,point:p,name:p.region,value:p.signed?.featureLocalMM,mx:ref.x,my:ref.y});
    }
    if(signal){
      spots??=examples(mesh,camera,world,signal,w,h);
      for(const i of spots){
        const p=at(i);
        if(p.x>=0&&p.x<=w&&p.y>=0&&p.y<=h)items.push({...p,name:region(i),value:signal.values[i]});
      }
    }
    layout(items,w,h);
    annotate(draw,items,active);
    const narrow=w<540,margin=narrow?8:20,center=w/2;
    const s=signal?.summary;
    const title=s?(crack?crack.tag+' 单段':'全部裂纹段')+' · 中部平均转角 '+signed(s.changeDeg,4)+'°':'未检出中央裂纹候选';
    const note=s?'遮挡 '+s.maskedDeg.toFixed(4)+'°  →  保留 '+s.keptDeg.toFixed(4)+'°':'未计算转角差';
    rect(0,0,w,66,0,'#f5f9f8f5');
    if(!narrow){
      text('齿痕与裂纹 · 全心叠加',margin,22,18,ink,700,'left',w*.43);
      text(origin,margin,47,13,muted,500,'left',w*.41);
      text(title,w-margin,22,16,hue(s?.changeDeg),700,'right',w*.50);
      text(note,w-margin,47,13,muted,500,'right');
    }else{
      text(title,center,15,15,hue(s?.changeDeg),700,'center',w-16);
      text(note,center,35,12,muted,500,'center',w-16);
      text(origin,center,53,11,muted,500,'center',w-16);
    }
    const key=featured?'白线为 '+featured.tag+' 取样路径':'未检测到可取样的齿痕';
    const lines=narrow?['● T 齿痕  /  C 裂纹　蓝凹 · 红凸（mm）','◆ 中部转角　蓝色更平缓 · 红色转折增大','青色线框为平均心脏　'+key,'保留减遮挡 · 模型响应，无法判断真实缺陷']:
      ['●  T 齿痕  /  C 裂纹     蓝凹 · 红凸（mm）        ◆  中部转角     蓝色更平缓 · 红色转折增大（°）',
       '青色线框与空心点为均值　·　'+key+'　·　保留减遮挡，无法判断真实缺陷'];
    const start=h-(narrow?91:63);
    rect(0,start,w,h-start,0,'#f5f9f8f5');
    lines.forEach((t,i)=>text(t,center,start+(narrow?14:19)+i*(narrow?20:25),narrow?11.5:i?12:13.5,i?muted:ink,i?500:600,'center',w-15));
    overlay.setAttribute('aria-label',[origin,title,note,key,...items.map(a=>a.button?.title||a.name+' 局部转角 '+signed(a.value,2)+'°')].join('，'));
  }
  function save(){
    const out=document.createElement('canvas');
    out.width=overlay.width;out.height=overlay.height;
    const c=out.getContext('2d');c.fillStyle='#f5f9f8';c.fillRect(0,0,out.width,out.height);
    c.drawImage(canvas,0,0,out.width,out.height);c.drawImage(overlay,0,0);
    out.toBlob(blob=>{
      if(!blob)return;
      const link=document.createElement('a');link.download='Tongue2Heart-overview.png';
      link.href=URL.createObjectURL(blob);link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
    });
  }
  $('saveOverview').onclick=save;
  return {update,render};
}
