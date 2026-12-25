import {samples,pointRow,explainPoint,pointsCSV} from './point-report.js';
import { createViewer } from './heart.js';
import { syncExperiment } from './experiment.js';
import { analyze,paint } from './features.js';
import { exampleMarks } from './landmarks.js';
import { demo,generate,fissureSamples } from './generate.js';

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
let viewer,data=null,generated=true,wire=false,cut=false,overlay=true,revision=0;
let active=-1,seed=0,adding=false,pairs=[];
let stacked=true,amplify=false,measure='local';
let kind='joint',exampleInput=demo(),probe=[],cracks=fissureSamples(null);
const field=()=>data?.condition||exampleInput;
let result=null,stamp='',serial=0,identifier=0;
let choices,direction,bestIndex,comparison,showHeat=false,highlight=false,photoId=-1;
const sampling=()=>seed?'采样 '+seed:'零噪声';
const closeUp=()=>document.body.classList.contains('closeUp');
document.body.classList.add('closeUp');
const overview=enabled=>{
  if(enabled)document.body.classList.remove('closeUp');
  pressed('surfaceTab',closeUp());
  document.body.classList.toggle('comparing',enabled);
  pressed('viewFour',enabled);
  pressed('best',!enabled&&!closeUp()&&bestIndex===direction&&!seed&&generated&&Number($('strength').value)===100);
};
$('viewFour').onclick=()=>{overview(true);refresh();};
$('surfaceTab').onclick=()=>{
  document.body.classList.add('closeUp');
  stacked=generated=true;wire=cut=amplify=highlight=false;measure='local';$('strength').value=100;$('structure').value='all';
  overview(false);switchKind('joint');
};
$('fullLabels').onclick=()=>$('allPoints').click();
$('best').onclick=()=>{
  document.body.classList.remove('closeUp');
  kind='joint';seed=0;highlight=false;stacked=true;amplify=false;direction=bestIndex;cut=false;active=-1;generated=true;showHeat=false;
  $('strength').value=100;$('structure').value='all';viewer.reset();overview(false);refresh();
};
$('stack').onclick=()=>{
  stacked=true;highlight=false;generated=true;active=-1;cut=false;wire=false;
  $('strength').value=100;refresh();
};
for(const button of document.querySelectorAll('[data-measure]'))button.onclick=()=>{
  measure=button.dataset.measure;
  if(measure!=='local')document.body.classList.remove('closeUp');
  stacked=true;generated=true;highlight=false;$('strength').value=100;
  refresh();
};
$('amplify').onclick=()=>{
  amplify=!amplify;refresh();
};
$('allPoints').onclick=()=>{
  active=-1;$('structure').value='all';viewer.reset();refresh();
};
$('deviation').onclick=()=>{
  stacked=false;
  highlight=!highlight||active>=0||!generated||Number($('strength').value)!==100;
  active=-1;generated=true;$('strength').value=100;viewer?.reset();refresh();
};
function renderReference(){
  const profile=result.reference;
  $('referenceId').textContent=result.direction+' 组 · '+sampling()+' · 100%';
  $('referenceInfo').textContent='全心平均偏离 '+mm(profile.meanMM)+'。超过参考 P95 的顶点有 '+profile.above.toLocaleString('en-US')+' / 11,571 个。';
  const maximum=profile.stats[0].meanMM||1;
  $('rankingParts').replaceChildren(...profile.stats.slice(0,3).map(p=>{
    const button=document.createElement('button');
    button.innerHTML='<span>'+p.name+'</span><i style="width:'+100*p.meanMM/maximum+'%"></i><span>'+mm(p.meanMM)+'</span>';
    button.onclick=()=>{
      document.body.classList.remove('closeUp');
      $('structure').value=p.code;active=-1;generated=true;highlight=true;stacked=false;$('strength').value=100;
      overview(false);refresh();viewer.reset();document.querySelector('.stage').scrollIntoView({block:'nearest'});
    };
    return button;
  }));
}
function rankImage(){
  const sorted=choices.slice().sort((a,b)=>a.rmse-b.rmse),winner=sorted[0],next=sorted[1];
  bestIndex=choices.indexOf(winner);
  if(photoId!==identifier){
    photoId=identifier;direction=bestIndex;highlight=false;showHeat=false;stacked=true;amplify=false;
  }
  const modes=['上下同向、左右同向','上下反向、左右同向','上下同向、左右反向','上下反向、左右反向'];
  $('ranking').dataset.summary='本图优选 '+winner.direction+' 组 · '+modes[bestIndex];
  $('rankingNote').textContent='零噪声几何误差 '+winner.rmse.toFixed(5)+'，次选 '+next.direction+' 组 '+next.rmse.toFixed(5)+'。只评估分区拟合，无法推断本人的心脏结构。';
  $('best').disabled=$('viewFour').disabled=$('surfaceTab').disabled=false;
  for(const [i,card] of cards.entries()){
    card.querySelector('em').textContent=i===bestIndex?'本图优选':'';
    let score=card.querySelector('.fit');
    if(!score){score=document.createElement('div');score.className='fit';card.append(score);}
    score.textContent='误差 '+choices[i].rmse.toFixed(5);
  }
}

const report=fetch('./assets/directions.json').then(r=>r.json());
const cards=Array.from(document.querySelectorAll('#directions button'));
const mm=v=>v.toFixed(2)+' mm';
let galleryPoint=-1;
function showGallery(){
  galleryPoint=active;
  comparison=viewer.compare(choices,showHeat,galleryPoint);
  const {diffs,limit}=comparison;
  $('seedTag').textContent='· '+sampling();
  $('heatLegend').hidden=!showHeat&&active<0;
  $('heatLegend').querySelector('span').textContent=mm(limit);
  $('heatToggle').disabled=false;
  $('heatToggle').textContent=active>=0?'退出选点对照':showHeat?'显示结构配色':'显示与 A 的差异';
  pressed('heatToggle',showHeat||active>=0);
  for(const [i,card] of cards.entries()){
    card.disabled=false;
    const peak=comparison.peaks[i];
    card.querySelector('small').textContent=peak?peak.region+' · '+mm(peak.mm):i?'距 A 平均 '+mm(diffs[i-1].meanMM):'对照基准';
  }
  $('diffTable').replaceChildren(...diffs.map(d=>{
    const item=document.createElement('div'),top=d.structures[0];
    item.textContent=d.from+' / '+d.to+'　平均 '+mm(d.meanMM)+' · '+top.name+'最大 '+mm(top.meanMM);
    return item;
  }));
}
function showSelection(){
  const id=choices[direction].direction;
  for(const [i,card] of cards.entries())card.setAttribute('aria-pressed',String(i===direction));
  const d=direction?comparison.diffs[direction-1]:comparison.diffs.slice(0,3).sort((a,b)=>b.meanMM-a.meanMM)[0];
  const top=d.structures[0];
  $('mapped').textContent='生成结果 '+id;
  $('ranking').textContent=(data?'':'手绘示意 · ')+$('ranking').dataset.summary+(id!==choices[bestIndex].direction||seed?' ｜ 当前 '+id+' 组 · '+sampling():'');
  if(active>=0){
    const point=choices[direction].variants[active];
    $('difference').textContent='点 '+(active+1)+' · 舌面 '+cellName(point.sourceCell)+' → '+id+' 组全心 '+cellName(point.targetCell)+'。四图按同一色标显示遮挡这个点后的位移，图下标出峰值所在结构和距离。';
    return;
  }
  $('difference').textContent=(direction?id+' 与 A 相比':'与 A 相差最远的是 '+d.to)+'，全心顶点平均相距 '+mm(d.meanMM)+'，'+top.name+'的平均差异最大（'+mm(top.meanMM)+'）。';
}
cards.forEach((card,i)=>card.onclick=()=>{
  direction=i;generated=true;cut=false;$('strength').value=100;
  $('structure').value='all';viewer.reset();refresh();
  if(!document.body.classList.contains('comparing'))document.querySelector('.stage').scrollIntoView({block:'nearest'});
});
$('heatToggle').onclick=()=>{
  if(active>=0){active=-1;showHeat=false;viewer.reset();refresh();}
  else{showHeat=!showHeat;showGallery();}
};
const cellName=id=>(Math.floor(id/6)+1)+'行'+(id%6+1)+'列';
function switchKind(next){
  if(next!=='joint')document.body.classList.remove('closeUp');
  kind=next;active=-1;adding=false;cut=false;message('');
  if(data&&!overlay){overlay=true;paint($('photo'),data,true);}
  viewer?.reset();refresh();
}
for(const btn of document.querySelectorAll('#kinds button'))btn.onclick=()=>switchKind(btn.dataset.kind);
function select(index){
  active=index;cut=false;adding=false;message('');
  generated=true;$('strength').value=100;
  if(data&&!overlay){overlay=true;paint($('photo'),data,true);}
  refresh().then(()=>{if(!closeUp()&&active===index)viewer?.focus(index);});
  if(!closeUp()&&(innerWidth<=959||document.body.classList.contains('comparing'))){
    document.querySelector(document.body.classList.contains('comparing')?'.comparePanel':'.stage').scrollIntoView({block:'nearest'});
  }
}
function drawPairs(){
  $('sample').hidden=!!data||!viewer;
  $('credit').hidden=!data?.publicExample;
  $('jointDemo').hidden=!data?.publicExample;
  $('restore').hidden=!!data?.publicExample||!viewer;
  $('photoPins').hidden=!overlay;
  $('samplePins').replaceChildren();$('photoPins').replaceChildren();
  $('origin').textContent=(data?.publicExample?'公开舌照':data?'照片':'示意图')+' · '+sampling();
  $('remove').hidden=active<0||!(kind==='probe'||(data&&pairs[active]?.channel));
  $('allPoints').hidden=active<0;
  $('savePoints').disabled=!pairs.length;
  $('savePairs').disabled=!pairs.length;
  $('saveField').disabled=!viewer||!generated||active<0||!pairs[active]?.peakMM;
  $('add').hidden=!['marks','cracks'].includes(kind);
  for(const b of document.querySelectorAll('[data-measure]'))b.setAttribute('aria-pressed',String(measure===b.dataset.measure));
  const head=$('pairHead').children,distance=measure==='distance';
  head[2].textContent=distance?'距均值 mm':'比均值 mm';
  head[3].textContent=distance?'遮挡后 mm':'保留点 mm';
  $('metricHint').textContent=distance?'方向为位移最大的轴，按正面读。邻面表示顶点相邻三角面总面积相对均值的变化。':
    (measure==='local'?'扣除周围一圈的移动，红色更凸，蓝色更凹。':'沿结构表面法线，红色向外，蓝色向内。')+'右列对比保留和遮挡该点。';
  $('note').textContent='T 为齿痕，C 为中央暗线候选段。每个标记指向遮挡前后位移最大的顶点。数值仅描述模型响应，不能判定缺陷。';
  const absent=[];
  if(kind==='joint'&&data){
    if(!data.marks.length)absent.push('齿痕');
    if(!cracks.length)absent.push('中央裂纹');
  }
  $('missing').textContent=absent.length?'未检出可靠的'+absent.join('、')+'候选，可切换分类补标。':'';
  $('pairHead').hidden=!pairs.length;
  document.body.classList.toggle('probing',kind==='probe');
  for(const btn of document.querySelectorAll('#kinds button'))btn.setAttribute('aria-pressed',String(kind===btn.dataset.kind));
  $('add').textContent=adding?'取消补标':kind==='cracks'?'补标中裂':'补标齿痕';
  $('photo').classList.toggle('adding',adding);
  $('flip').textContent='换一个样本';
  const list=$('pairList');
  list.replaceChildren();
  if(!pairs.length)list.textContent=!viewer?'准备网格中…':kind==='probe'?'直接点选上方舌面，比较生成前后的差异。':kind==='cracks'?'未提取到稳定的中央暗线候选。':kind==='joint'?'暂无可比较的标记。':'未找到可靠候选，可点击「补标齿痕」自行指定。';
  for(const [i,p] of pairs.entries()){
    const pin=document.createElement('button');
    pin.className='pin';pin.style.left=(100*p.u)+'%';pin.style.top=(100*p.v)+'%';
    pin.textContent=p.tag||p.id;pin.dataset.channel=p.channel||'other';pin.title=p.source+' · '+p.zone+' → '+p.region;
    pin.setAttribute('aria-pressed',String(active===i));
    pin.onclick=()=>select(i);
    $(data?'photoPins':'samplePins').append(pin);
    const row=pointRow(p,measure);
    row.setAttribute('aria-pressed',String(active===i));
    row.onclick=()=>select(i);
    list.append(row);
  }
  const a=pairs[active];
  const regional=$('regional');
  regional.hidden=!a?.structures;
  regional.replaceChildren();
  if(a?.structures){
    const top=Math.max(...a.structures.map(r=>r.meanMM),1e-8);
    for(const r of a.structures.slice().sort((a,b)=>b.meanMM-a.meanMM)){
      const row=document.createElement('button');
      row.title='单独显示'+r.name+' · 全结构平均位移';
      row.innerHTML='<span>'+r.name+'</span><i style="width:'+r.meanMM*100/top+'%"></i><span>'+r.meanMM.toFixed(2)+' mm</span>';
      row.onclick=()=>{$('structure').value=r.code;$('structure').dispatchEvent(new Event('change'));};
      regional.append(row);
    }
  }
  if(!generated)$('detail').textContent='当前为人群均值，点选编号查看完整生成结果。';
  else if(a?.xyz){
    explainPoint($('detail'),a);
    const show=document.createElement('button');
    show.id='seePart';show.textContent='单独查看'+a.region+' ↗';
    show.onclick=()=>{
      document.body.classList.remove('closeUp');
      $('structure').value=a.code;refresh();viewer.reset();
      document.querySelector('.stage').scrollIntoView({block:'nearest'});
    };
    $('detail').append(show);
  }
  else $('detail').textContent=a?'所选区域变化太小，无法定位。':'点选编号查看三个方向的位移分量。T 为齿痕，C 为中央裂纹候选段。';
}
const initialHint=$('hint').textContent;
const pressed=(id,val)=>$(id).setAttribute('aria-pressed',String(val));
async function refresh(){
  const p=data?.params||example;
  for(const id of ['ratio','scallop','fissure','texture'])$(id).textContent=(id==='ratio'&&data?data.ratio:p[id]).toFixed(2);
  $('branch').textContent=data?'识别分数 · 候选分叉 '+data.graph.nodes+' 处':'图像识别分数';
  $('tag').textContent=data?'本机提取':'示例参数';
  document.body.classList.toggle('live',!!data);
  $('hint').textContent=data?'青色标示舌体轮廓，黄色为候选暗线。齿痕框只能粗定位，自动编号可能漏检或重复，请对照原图修正。':initialHint;
  pressed('mapped',generated);pressed('ref',!generated);pressed('wire',wire);pressed('cut',cut);pressed('overlay',overlay);
  $('amount').value=generated ? $('strength').value+'%':'0%';
  $('overlay').textContent=overlay?'隐藏标注':'显示标注';
  $('strength').disabled=!generated;
  $('pick').hidden=!!data;$('preview').hidden=!data;
  if(viewer){
    const group=samples(kind,data?.marks||exampleMarks,cracks,field().regions,probe);
    const prior=$('prior').checked;
    const key=JSON.stringify([identifier,kind,group,seed,prior]);
    const id=++serial;
    if(stamp!==key){
      $('download').disabled=$('savePairs').disabled=$('saveField').disabled=true;
      try{
        const output=await generate(field(),group,kind,seed,prior);
        if(id!==serial)return;
        stamp=key;choices=output;rankImage();showGallery();
      }catch(e){
        message('生成失败，请刷新后重试。',true);console.error(e);return;
      }
    }
    if(galleryPoint!==active)showGallery();
    result=choices[direction];showSelection();
    const showReference=highlight&&active<0&&generated&&Number($('strength').value)===100;
    overview(document.body.classList.contains('comparing'));
    pressed('deviation',showReference);
    const superpose=stacked&&generated&&Number($('strength').value)===100;
    pressed('stack',superpose);
    pressed('mapped',generated&&!showReference&&!superpose);
    pressed('amplify',superpose&&amplify);
    $('amplify').hidden=!superpose;
    $('amplify').textContent=amplify?'恢复实际比例':'放大位移 ×5';
    const source=(data?.publicExample?'公开舌照':data?'本地舌照':'手绘示意')+' · '+result.direction+' 组 · '+sampling();
    pairs=viewer.update(result,generated?Number($('strength').value)/100:0,wire,cut,active,showReference,superpose,amplify,measure,source);
    syncExperiment(result,viewer.generatedMesh,pairs,active,source);
    renderReference();
    const radii=result.radii;
    $('comparison').textContent=radii?'原始响应 '+radii[0].toFixed(2)+' mm · 减半后 '+radii[1].toFixed(2)+' mm · 差值 '+(radii[0]-radii[1]).toFixed(2)+' mm，方向未预设。':'保持其他输入不变，比较齿痕响应减半前后的全心尺度。';
    $('download').disabled=false;
  }
  drawPairs();
}
refresh();
createViewer($('scene'),select).then(async v=>{
  await report;
  viewer=v;
  if(location.hash!=='#demo')await publicPhoto();
  if(!result)await refresh();
  if(!result)throw Error('No generated output');
  $('loading').hidden=true;$('pick').disabled=false;
}).catch(e=>{console.error(e);$('loading').textContent='模型加载失败，请检查网络、WebGL 2 和 WebAssembly 支持后重试。';});
async function publicPhoto(){
  try{
    const response=await fetch('./assets/example.jpg');
    if(!response.ok)throw Error('无法读取示例舌照。');
    await upload(new File([await response.blob()],'example.jpg',{type:'image/jpeg'}),true);
  }catch(e){message(e.message,true);}
}
$('restore').onclick=publicPhoto;
$('prior').onchange=()=>{generated=true;$('strength').value=100;refresh();};
let lastStrength=100;
$('ref').onclick=()=>{if(generated)lastStrength=$('strength').value;generated=false;$('strength').value=0;refresh();};
$('mapped').onclick=()=>{stacked=false;highlight=false;active=-1;if(!generated)$('strength').value=lastStrength;generated=true;refresh();};
$('wire').onclick=()=>{wire=!wire;refresh();};
$('cut').onclick=()=>{cut=!cut;refresh();};
$('strength').oninput=refresh;
$('reset').onclick=()=>{active=-1;cut=false;$('structure').value='all';refresh();viewer?.reset();};
$('plus').onclick=()=>viewer?.zoom(.86);
$('minus').onclick=()=>viewer?.zoom(1.16);
function download(text,name){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([text],{type:'text/plain'}));
  link.download=name;
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
}
$('download').onclick=()=>download(viewer.obj(),generated?'Tongue2Heart-'+result.direction+'-'+seed+'.obj':'WholeHeart-mean.obj');
$('savePoints').onclick=()=>download(pointsCSV(result,pairs),'Tongue2Heart-'+result.direction+'-points.csv');
$('savePairs').onclick=()=>download(JSON.stringify({
  note:'Synthetic whole-heart generation. XYZ and peakMM compare full generated samples at 100%, independent of the view. No measured defects. Zero-based vertex ID.',
  coordinateNote:'X right in front view, Y up, Z anterior, mm. meanDelta = generated - mean. afterMaskDelta = masked - generated. delta = -afterMaskDelta. Same peak vertex. Signed outward is positive. Feature = full minus masked. Local = subtract mean movement two edges away before normal projection. No display magnification.',
  source:data?.publicExample?'public example':data?'tongue image':'demo',scallopFullAndHalfRmsMM:result.radii,
  model:'OpenHeart-SSM, 24 cells x 32 components',seed,kind,direction:result.direction,
  centralSmoothness:result.centralSmoothness,withoutCentralCracks:result.withoutCracks?Array.from(result.withoutCracks):null,
  smoothnessNote:'Reference-edge-length weighted adjacent face angle in degrees, central support only. Change = kept minus masked. Negative means less bending. Joint uses the union of central candidate masks.',
  reference:result.reference,zeroNoiseChoice:choices[bestIndex].direction,
  zeroNoiseRMSE:Object.fromEntries(choices.map(c=>[c.direction,c.rmse])),
  differences:comparison.diffs,selectedPointPeaks:comparison.peaks,allWeights:Object.fromEntries(choices.map(c=>[c.direction,Array.from(c.weights)])),viewBlend:Number($('strength').value)/100,
  weights:Array.from(result.weights),features:data?.params||example,pairs
},null,2),'Tongue2Heart-generation.json');
$('saveField').onclick=()=>{
  const map=viewer.heatmap();if(!map)return;
  const masks=viewer.signedMaps();
  const rounded=arr=>Array.from(arr,v=>Number.isFinite(v)?Number(v.toFixed(6)):null);
  download(JSON.stringify({seed,kind,direction:result.direction,point:pairs[active],unit:'mm',description:'Per-vertex change after feature ablation at full generation strength',
    distance:Array.from(map,v=>Number(v.toFixed(5))),
    note:'Full minus masked. Positive is outward. Local subtracts two-edge neighborhood movement. Undefined signs are null.',
    featureNormalMM:rounded(masks.normal),featureLocalMM:rounded(masks.local)}),'Tongue2Heart-response.json');
};
$('flip').onclick=()=>{
  seed=seed?seed+1:42;active=-1;
  generated=true;$('strength').value=100;viewer?.reset();refresh();
};
$('remove').onclick=()=>{
  if(active<0)return;
  if(kind==='probe')probe.splice(active,1);
  else if(data){
    const channel=pairs[active].channel;
    const index=pairs.slice(0,active).filter(p=>p.channel===channel).length;
    (channel==='marks'?data.marks:cracks).splice(index,1);
  }
  active=-1;viewer?.reset();refresh();
};
$('add').onclick=()=>{
  adding=!adding;overlay=true;paint($('photo'),data,true);
  message(adding?(kind==='cracks'?'点选舌体中间两列内的裂纹位置。':'点选舌缘的一个齿痕位置。'):'');refresh();
};
function locate(e){
  if(!viewer||(!adding&&kind!=='probe'))return;
  const rect=e.currentTarget.getBoundingClientRect();
  const u=(e.clientX-rect.left)/rect.width,v=(e.clientY-rect.top)/rect.height;
  const cell=field().nearest(u,v);
  if(Math.hypot(cell.u-u,cell.v-v)>.055)return message('请在舌体轮廓内选点。',true);
  if(kind==='probe'){
    if(probe.length>=12)return message('最多显示 12 个点，请先删除不需要的标记。',true);
    probe.push({u:cell.u,v:cell.v,zone:'取样点',source:'自由取样',probe:true});
    select(probe.length-1);return;
  }
  if(!data)return;
  if(kind==='cracks'){
    const id=field().locate(cell).cell;
    if(![2,3].includes(id%6))return message('请在舌体中央三分之一区域选点。',true);
    if(cracks.length>=8||cracks.some(c=>Math.hypot(c.u-u,c.v-v)<.07))
      return message('已有相近的裂纹点或编号已满。',true);
    cracks.push({...cell,channel:'cracks',source:'手动',row:Math.floor(id/6)});
    select(cracks.length-1);return;
  }
  const [,y0,,y1]=data.bounds;
  const column=field().locate(cell).cell%6;
  if(column!==0&&column!==5)return message('请在舌体最左或最右一列的外缘补标齿痕。',true);
  const side=column===0?-1:1;
  const t=Math.min(1,Math.max(0,(56*v-y0)/(y1-y0+1)));
  if(data.marks.length>=12)return message('最多显示 12 个点，请先删除不需要的标记。',true);
  if(data.marks.some(m=>m.side===side&&Math.abs(m.t-t)<.045))
    return message('同侧已有相近点，请选择另一处。',true);
  data.marks.push({u,v,t,side,weight:.6,source:'手动'});
  select(data.marks.length-1);
}
$('photo').onclick=locate;
document.querySelector('#sample svg').onclick=locate;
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
  active=-1;seed=0;$('structure').value='all';identifier++;adding=false;overlay=true;viewer?.reset();cut=false;
  kind='joint';probe=[];cracks=fissureSamples(null);measure='local';stacked=true;wire=highlight=amplify=false;
  generated=true;$('strength').value=100;
  $('photo').width=0;message('');refresh();
}
$('clear').onclick=clear;
$('jointDemo').onclick=()=>{
  document.body.classList.add('closeUp');overview(false);clear();
  document.querySelector('.stage').scrollIntoView({block:'nearest'});
};
$('overlay').onclick=()=>{overlay=!overlay;adding=false;message('');paint($('photo'),data,overlay);refresh();};
async function upload(file,publicExample=false){
  if(!file||!viewer)return;
  document.body.classList.add('closeUp');overview(false);
  clear();const r=revision;
  message('正在本机提取特征并生成全心模型…');
  try{
    const next=await analyze(file);
    if(r!==revision){next.img.close();return;}
    if(!generated)$('strength').value=lastStrength;
    next.marks=next.marks.filter(mark=>[0,5].includes(next.condition.locate(mark).cell%6));
    identifier++;data=next;data.publicExample=publicExample;generated=true;overlay=true;
    active=-1;probe=[];cracks=fissureSamples(data);
    kind='joint';
    paint($('photo'),data,overlay);message('');$('strength').value=100;await refresh();
  }catch(e){if(r===revision)message(e.message,true);}
}
$('file').onchange=e=>upload(e.target.files[0]);
const area=document.querySelector('.input');
for(const type of ['dragover','dragleave','drop'])area.addEventListener(type,e=>{
  e.preventDefault();$('pick').classList.toggle('over',type==='dragover');
  if(type==='drop')upload(e.dataTransfer.files[0]);
});
Promise.all(['evaluation','directions','outline','whole-heart'].map(name=>name==='directions'?report:fetch('./assets/'+name+'.json').then(r=>r.json())))
  .then(([{metrics:m,counts:c},training,outline,heart])=>{
    $('heartMetrics').textContent='训练 '+heart.train+' 例 · 外部测试 '+heart.external+' 例 · '+heart.modes+' 个联合主成分\n均值模型 '+heart.overall.mean_only_mm.toFixed(2)+' mm · 压缩还原 '+heart.overall.projection_mm.toFixed(2)+' mm';
    const r=outline.refined.overall;
    const [train,val,test]=training.tongue_counts;
    const lines=training.models.map(m=>m.id+'   '+m.val.toFixed(6)+'   '+m.test.toFixed(6)+'   '+m.epoch);
    $('scores').textContent='组   验证 RMSE  测试 RMSE  轮次\n'+lines.join('\n');
    $('generationMetrics').textContent='训练 '+train+' · 验证 '+val+' · 测试 '+test+' 张\n'+$('scores').textContent;
    $('metrics').textContent='TMC-Tongue '+c.tmc+' 张\n裂纹 AUROC '+m.auc[0].toFixed(3)+'  ·  AP '+m.ap[0].toFixed(3)+'\n齿痕 AUROC '+m.auc[1].toFixed(3)+'  ·  AP '+m.ap[1].toFixed(3)+'\n五套掩膜测试集 '+r.n+' 张 · 分割 Dice '+r.dice.toFixed(3);
  }).catch(()=>{$('generationMetrics').textContent=$('metrics').textContent='无法读取测试报告，请查阅 GitHub。';});
