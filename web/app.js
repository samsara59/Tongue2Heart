import { createViewer } from './heart.js';
import { analyze,paint } from './features.js';
import { exampleMarks } from './landmarks.js';

const $=id=>document.getElementById(id);
const icons={
  book:'M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20',
  arrow:'M5 19L19 5M6 5H19V18',
  git:'M9 22V18Q9 16 10 16C2 15 2 8 5 6Q4 4 5 2Q7 2 9 4Q12 3 15 4Q17 2 19 2Q20 4 19 6C22 8 22 15 14 16Q15 16 15 18V22M9 20Q6 21 5 19L3 17',
  save:'M12 3V16M7 11L12 16L17 11M3 16V21H21V16',
  plus:'M5 12H19M12 5V19',minus:'M5 12H19', close:'M5 5L19 19M19 5L5 19',
  layers:'M2 8L12 3L22 8L12 13ZM2 12L12 17L22 12M2 16L12 21L22 16',
  mesh:'M12 2L21 7V17L12 22L3 17V7ZM12 2L3 17H21ZM3 7L12 22L21 7Z',
  reset:'M3 10A9 9 0 1 1 5 18M3 4V10H9',
  move:'M12 2V22M2 12H22M9 5L12 2L15 5M9 19L12 22L15 19M5 9L2 12L5 15M19 9L22 12L19 15',
  lock:'M7 10V7A5 5 0 0 1 17 7V10M5 10H19V21H5ZM12 14V17',
  image:'M20 13V19Q20 21 18 21H5Q3 21 3 19V6Q3 4 5 4H13M3 17L8 12L14 18L17 15L20 18M19 2V10M15 6H23M10 8h.1',
  outline:'M4 10Q4 3 12 3T20 10C20 17 16 21 12 21S4 17 4 10ZM12 6V10',
  scallop:'M3 4Q10 4 6 10Q2 16 9 15Q15 14 12 20Q19 22 21 15',
  crack:'M13 2L11 9L14 14L10 22M11 9L7 8L5 4M14 14L18 11L19 7',
  dots:'M5 5h.6M12 5h.6M19 5h.6M5 12h.6M12 12h.6M19 12h.6M5 19h.6M12 19h.6M19 19h.6'
};
for(const node of document.querySelectorAll('[data-icon]')){
  node.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(node.dataset.icon==='dots'?2.6:1.75)+'" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+icons[node.dataset.icon]+'"/></svg>';
}
const example={ratio:1.12,scallop:.61,fissure:.76,branch:.52,texture:.42};
let viewer,data=null,simulated=true,wire=false,cut=false,overlay=true,revision=0;
let active=-1,flipped=false,adding=false,pairs=[];
function select(index){
  active=index;cut=false;adding=false;message('');
  if(data&&!overlay){overlay=true;paint($('photo'),data,true);}
  refresh();viewer?.focus(index);
  if(innerWidth<=959)document.querySelector('.stage').scrollIntoView({block:'nearest'});
}
function drawPairs(){
  $('sample').hidden=!!data;
  $('photoPins').hidden=!overlay;
  $('samplePins').replaceChildren();$('photoPins').replaceChildren();
  $('origin').textContent=data?'规则假设':'手设示例';
  $('remove').hidden=!data||active<0;
  $('savePairs').disabled=!pairs.length;
  $('add').textContent=adding?'取消补标':'补标齿痕';
  $('photo').classList.toggle('adding',adding);
  $('flip').textContent=flipped?'恢复左右':'左右互换';
  const list=$('pairList');
  list.replaceChildren();
  if(!pairs.length)list.textContent=viewer?'未找到可靠候选，可点击「补标齿痕」自行指定。':'准备网格中…';
  for(const [i,p] of pairs.entries()){
    const pin=document.createElement('button');
    pin.className='pin';pin.style.left=(100*p.u)+'%';pin.style.top=(100*p.v)+'%';
    pin.textContent=p.id;pin.title=p.source+' · '+p.zone;
    pin.setAttribute('aria-pressed',String(active===i));
    pin.onclick=()=>select(i);
    $(data?'photoPins':'samplePins').append(pin);
    const row=document.createElement('button');
    row.innerHTML='<b>'+p.id+'</b><span>'+p.zone+' → '+p.region+'</span><small>'+p.depthPct.toFixed(1)+'%</small>';
    row.setAttribute('aria-pressed',String(active===i));
    row.onclick=()=>select(i);
    list.append(row);
  }
  const a=pairs[active];
  $('detail').textContent=a?a.source+' '+a.id+' · 顶点 '+a.vertex+' · XYZ ('+a.xyz.map(v=>v.toFixed(3)).join(', ')+')':'点选编号查看局部模拟内凹和三维坐标';
}
const initialHint=$('hint').textContent;
const pressed=(id,val)=>$(id).setAttribute('aria-pressed',String(val));
function refresh(){
  const p=data?.params||example;
  for(const id of ['ratio','scallop','fissure','texture'])$(id).textContent=(id==='ratio'&&data?data.ratio:p[id]).toFixed(2);
  $('branch').textContent=data?'识别分数 · 候选分叉 '+data.graph.nodes+' 处':'图像识别分数';
  $('tag').textContent=data?'本机提取':'示例参数';
  document.body.classList.toggle('live',!!data);
  $('hint').textContent=data?'青色标示舌体轮廓，黄色为候选暗线。齿痕框只能粗定位，自动编号可能漏检或重复，请对照原图修正。':initialHint;
  pressed('mapped',simulated);pressed('ref',!simulated);pressed('wire',wire);pressed('cut',cut);pressed('overlay',overlay);
  $('amount').value=simulated ? $('strength').value+'%':'0%';
  $('overlay').textContent=overlay?'隐藏标注':'显示标注';
  $('strength').disabled=!simulated;
  $('pick').hidden=!!data;$('preview').hidden=!data;
  const marks=(data?.marks||exampleMarks).map(m=>({...m,imageSide:m.side,side:flipped?-m.side:m.side}));
  pairs=viewer?.update(p,simulated?Number($('strength').value)/100:0,wire,cut,marks,active)||[];
  drawPairs();
}
refresh();
createViewer($('scene'),select).then(v=>{
  viewer=v;refresh();$('loading').hidden=true;$('download').disabled=false;
}).catch(e=>{console.error(e);$('loading').textContent='三维视图加载失败。请启用 WebGL 2 并刷新网页。';});
let lastStrength=75;
$('ref').onclick=()=>{if(simulated)lastStrength=$('strength').value;simulated=false;$('strength').value=0;refresh();};
$('mapped').onclick=()=>{if(!simulated)$('strength').value=lastStrength;simulated=true;refresh();};
$('wire').onclick=()=>{wire=!wire;refresh();};
$('cut').onclick=()=>{cut=!cut;refresh();};
$('strength').oninput=refresh;
$('reset').onclick=()=>{active=-1;cut=false;refresh();viewer?.reset();};
$('plus').onclick=()=>viewer?.zoom(.86);
$('minus').onclick=()=>viewer?.zoom(1.16);
function download(text,name){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([text],{type:'text/plain'}));
  link.download=name;
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
}
$('download').onclick=()=>download(viewer.obj(),simulated?'Tongue2Heart-simulation.obj':'HuBMAP-reference.obj');
$('savePairs').onclick=()=>download(JSON.stringify({
  note:'Simulated correspondence only. No measured heart defects. XYZ in centered display units, vertex index is zero-based within the named part.',
  atlas:'10.48539/HBM564.WKNG.249',flipped,strength:Number($('strength').value)/100,
  source:data?'tongue image':'demo',features:data?.params||example,pairs
},null,2),'Tongue2Heart-simulated-pairs.json');
$('flip').onclick=()=>{flipped=!flipped;refresh();if(active>=0)viewer?.focus(active);};
$('remove').onclick=()=>{
  if(active<0||!data)return;
  data.marks.splice(active,1);active=-1;viewer?.reset();refresh();
};
$('add').onclick=()=>{
  adding=!adding;overlay=true;paint($('photo'),data,true);
  message(adding?'点选照片中的一个齿痕位置。':'');refresh();
};
$('photo').onclick=e=>{
  if(!data||!adding)return;
  const rect=$('photo').getBoundingClientRect();
  const u=(e.clientX-rect.left)/rect.width,v=(e.clientY-rect.top)/rect.height;
  const [x0,y0,x1,y1]=data.bounds;
  const side=56*u<(x0+x1+1)/2?-1:1;
  const t=Math.min(1,Math.max(0,(56*v-y0)/(y1-y0+1)));
  if(data.marks.length>=12)return message('最多显示 12 个点，请先删除不需要的标记。',true);
  if(data.marks.some(m=>m.side===side&&Math.abs(m.t-t)<.045))
    return message('同侧已有相近点，请选择另一处。',true);
  data.marks.push({u,v,t,side,weight:.6,source:'手动'});
  select(data.marks.length-1);
};
$('about').onclick=()=>$('dialog').showModal();
$('dialog').onclick=e=>{if(e.target===$('dialog')){
  const {left,right,top,bottom}=e.target.getBoundingClientRect();
  if(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom)$('dialog').close();
}};
$('pick').onclick=$('replace').onclick=()=>$('file').click();
function message(s,err=false){
  $('status').textContent=s;$('status').hidden=!s;$('status').classList.toggle('error',err);
}
function clear(){
  revision++;data?.img.close();data=null;$('file').value='';
  active=-1;flipped=false;adding=false;overlay=true;viewer?.reset();cut=false;
  $('photo').width=0;message('');refresh();
}
$('clear').onclick=clear;
$('overlay').onclick=()=>{overlay=!overlay;adding=false;message('');paint($('photo'),data,overlay);refresh();};
async function upload(file){
  if(!file)return;
  clear();const r=revision;
  message('正在本机分析，首次加载需要下载模型…');
  try{
    const next=await analyze(file);
    if(r!==revision){next.img.close();return;}
    if(!simulated)$('strength').value=lastStrength;
    data=next;simulated=true;overlay=true;
    paint($('photo'),data,overlay);refresh();message('');
  }catch(e){if(r===revision)message(e.message,true);}
}
$('file').onchange=e=>upload(e.target.files[0]);
const area=document.querySelector('.input');
for(const type of ['dragover','dragleave','drop'])area.addEventListener(type,e=>{
  e.preventDefault();$('pick').classList.toggle('over',type==='dragover');
  if(type==='drop')upload(e.dataTransfer.files[0]);
});
fetch('./assets/evaluation.json').then(r=>r.json()).then(({metrics:m,counts:c})=>{
  $('metrics').textContent='裂纹 AUROC '+m.auc[0].toFixed(3)+'  ·  AP '+m.ap[0].toFixed(3)+'\n齿痕 AUROC '+m.auc[1].toFixed(3)+'  ·  AP '+m.ap[1].toFixed(3)+'\n舌体分割 Dice '+m.dice.toFixed(3)+'\nTMC-Tongue '+c.tmc+' 张 · SM-Tongue '+c.sm+' 张';
}).catch(()=>{$('metrics').textContent='无法读取测试报告，请查阅 GitHub。';});
