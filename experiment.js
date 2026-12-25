import {names,parts,patch,surfaceGeometry,zones} from './anatomy.js';
import {createDisplay} from './herbs/viewer.js';
import {herbs,sources,support} from './herbs/catalog.js';
import {jointPanel} from './herbs/integrated.js';
import {axes,references,candidates} from './herbs/rules.js';
import {environment,learn,arms} from './herbs/spatial.js';
import {results} from './herbs/results.js';

const $=id=>document.getElementById('exp'+id);
const root=document.getElementById('experiment');
const alone=root.querySelector('[data-ui="isolate"]');
const tabs=Array.from(root.querySelectorAll('[data-map]'));
const pct=x=>(100*x).toFixed(1)+'%';
const option=(title,value)=>new Option(title,value);
const herb=id=>herbs.find(h=>h.id===id).name;
const title=a=>'A'+(a.slot===null?'':'B')+(a.axis?'C':'')+' · '+
  (axes[a.axis]||'无引导')+(a.slot===null?' · 直接释放':' · 时隙 '+(a.slot+1));
const aliases=a=>a.aliases.map(r=>[r.a,r.b,r.c].filter(Boolean).map(herb).join(' / ')).join('，');
const originNames={Heart:'心脏填补',Liver:'肝',Brain:'脑',Lung:'肺',Kidney:'肾',Blood:'回流池'};
let viewer,g,source,env,site,model,run,points,lastResult,lastActive,selected,playList,mode='start',timer;
const phases=results.world.streams;
const evidence=jointPanel(results.world);
$('Part').replaceChildren(...names.map((n,i)=>option(n,parts[i])));
$('Zone').replaceChildren(...zones.slice(1).map((n,i)=>option(n,i+1)));
const allowed=candidates(1).flatMap(x=>x.aliases);
for(const [key,label,desc] of [['a','A　主作用 · 局部恢复','归心经仅提供候选标签。假定由 A 携带填补单位。'],
  ['b','B　辅助 · 收敛包裹','将收敛类比为暂存、缩小分散范围，尝试不同释放时机。'],
  ['c','C　引力 · 方向','依据引经或趋势记载提出方向，不指定心脏靶点。']]){
  const el=document.createElement('div');
  const ids=[...new Set(allowed.map(x=>x[key]).filter(Boolean))];
  el.innerHTML='<b>'+label+'</b><p>'+desc+'</p>';
  for(const id of ids){
    const btn=document.createElement('button');
    btn.textContent=herb(id)+' ↗';
    btn.onclick=()=>showHerb(id);
    el.append(btn);
  }
  $('Roles').append(el);
}
function showHerb(id){
  const h=herbs.find(x=>x.id===id),el=$('Herb');
  el.hidden=false;el.replaceChildren();
  const head=document.createElement('b'),close=document.createElement('button');
  head.textContent=h.name+' · '+h.part+' · '+h.process;
  close.textContent='收起';close.onclick=()=>{el.hidden=true;};
  el.append(head,close);
  for(const line of ['性 '+h.nature+'　味 '+h.taste+'　归经 '+h.meridian+'　气 '+(h.odor||'未单列')+'　毒性 '+(h.tox||'未单列'),
    h.caution,h.astringency,h.trend,h.guide,h.note].filter(Boolean)){
    const p=document.createElement('p');p.textContent=line;el.append(p);
  }
  for(const ref of h.refs){
    const [category,name,url]=sources[ref],p=document.createElement('p'),a=document.createElement('a');
    a.textContent=category+' · '+name+' ↗';a.href=url;a.target='_blank';a.rel='noopener noreferrer';
    p.append(a,'　'+support[ref]);el.append(p);
  }
}
for(const [label,href] of [...references,['本草逐条出处','./herbs.html#library'],['联合网络与验证','./herbs.html#validation'],
    ['计算方法','https://github.com/samsara59/Tongue2Heart/blob/main/docs/experiment.md']]){
  const link=document.createElement('a');
  link.textContent=label+' ↗';link.href=href;link.target='_blank';link.rel='noopener noreferrer';
  $('Refs').append(link);
}
function stop(){
  clearInterval(timer);timer=null;$('Animate').textContent='回放';
}
function clearResult(){
  stop();run=model=playList=null;mode='start';
  $('Result').hidden=$('Play').hidden=true;$('Empty').hidden=false;
  $('Table').replaceChildren();$('Policy').replaceChildren();
}
function updateMap(){
  const step=Number($('Time').value);
  const field=mode==='start'?site.mask:run.layer(step,mode);
  const colors={start:'#e04420',remain:'#e04420',arrival:'#4b43c4',change:'#00835c'};
  const limit=mode==='arrival'?Math.max(1,...run.layer(env.steps,mode)):1;
  viewer.update({...site,picked:true,field,limit,tint:colors[mode]});
  $('Gradient').style.background='linear-gradient(to right,#8daaa5,'+colors[mode]+')';
  $('Limit').textContent=limit.toFixed(2)+' · '+({start:'初始缺口',remain:'剩余缺口',arrival:'累计到达量',change:'累计填补量'})[mode];
  for(const t of tabs){
    t.disabled=!run&&t.dataset.map!=='start';
    t.setAttribute('aria-pressed',String(t.dataset.map===mode));
  }
  if(!run)return;
  const f=run.frames[step];
  $('Step').textContent=step+' / '+env.steps;
  $('Score').textContent=pct(f.score);
  $('Body').replaceChildren();
  const mass=[['包裹',f.held],...env.organNames.map((n,i)=>[originNames[n],i===0?f.used:i===env.organNames.length-1?f.blood:f.organs[i]])];
  for(const [key,v] of mass){
    const item=document.createElement('span');item.textContent=key+' '+pct(v);$('Body').append(item);
  }
  const x=i=>7+446*i/env.steps,y=f=>87-80*f.score;
  const line=run.frames.map((d,i)=>x(i)+','+y(d)).join(' ');
  $('Chart').innerHTML='<path d="M7 7H453M7 47H453M7 87H453" stroke="#d1e3de" stroke-dasharray="4 3"/>'+
    '<polygon fill="#c5e9df" fill-opacity=".55" points="7,87 '+line+' 453,87"/>'+
    '<polyline stroke="#157764" fill="none" stroke-width="2.5" points="'+line+'"/>'+
    '<path d="M'+x(step)+' 7V87" stroke="#54736b"/><circle cx="'+x(step)+'" cy="'+y(f)+'" r="4" fill="#b94522"/>';
  $('Caption').textContent='第 '+step+' 步 · 剩余 '+pct(1-f.score)+'　｜　终点填补 '+pct(run.score)+'　｜　累计心脏到达量 '+pct(f.visit);
}
function choose(seed,point=null){
  clearResult();
  selected=point;
  const code=seed==null?$('Part').value:parts[g.labels[seed]];
  const radius=3*Math.sqrt(g.total/g.n);
  site=patch(g,code,Number($('Zone').value),seed,radius);
  env=environment(g,site,phases);
  evidence.show(code,site.seed);
  $('Point').value=point==null?'manual':String(point);
  $('Part').value=code;$('Zone').value=site.zone;
  const tag=point==null?'手选位置':(points[point].tag||'点 '+points[point].id);
  $('Site').textContent=tag+' → '+names[g.labels[site.seed]]+' · #'+site.seed;
  $('Coords').textContent='坐标 ('+coords().map(v=>v.toFixed(2)).join(', ')+') mm　·　沿表面 '+radius.toFixed(1)+' mm　·　'+env.target.length+' 个顶点　·　时钟 '+env.clock;
  updateMap();viewer.reset();
}
const coords=()=>Array.from(g.xyz.slice(site.seed*3,site.seed*3+3));
export function syncExperiment(result,mesh,pairs,active,description){
  if(result===lastResult&&active===lastActive)return;
  const changed=lastResult!==result;
  if(changed){
    g=surfaceGeometry(mesh());
    evidence.bind(g,v=>choose(v));
    if(!viewer)viewer=createDisplay(g,v=>choose(v),root);
    else viewer.replace(g);
    source=description;
    $('Origin').textContent=source+' · 100% 生成网格 · '+g.n.toLocaleString('en-US')+' 顶点 · 沿用上方标记，忽略显示放大';
  }
  points=pairs;lastResult=result;lastActive=active;
  const valid=points.map((p,i)=>i).filter(i=>points[i].vertex!=null);
  $('Point').replaceChildren(option('手选位置','manual'),...valid.map(i=>{
    const p=points[i];return option((p.tag||'点 '+p.id)+' · '+p.region,i);
  }));
  $('Ready').hidden=false;
  const pick=active<0?valid[0]:valid.includes(active)?active:null;
  if(pick==null){
    $('Part').value='LV';$('Zone').value='2';choose(null);
    $('Site').textContent='无有效标记 · 默认示例 · 左心室 #'+site.seed;
  }else choose(points[pick].vertex,pick);
}
$('Point').onchange=()=>{
  const i=$('Point').value;
  if(i==='manual')choose(site.seed);
  else choose(points[i].vertex,Number(i));
};
$('Part').onchange=$('Zone').onchange=()=>choose(null);
$('Effect').onchange=()=>{clearResult();updateMap();};
alone.onchange=()=>{updateMap();viewer.reset();};
for(const t of tabs)t.onclick=()=>{mode=t.dataset.map;updateMap();};
$('Time').oninput=()=>{stop();if(mode==='start')mode='remain';updateMap();};
$('Animate').onclick=()=>{
  if(timer){stop();return;}
  if(mode==='start')mode='remain';
  if(+$('Time').value>=env.steps)$('Time').value=0;
  $('Animate').textContent='暂停';updateMap();
  timer=setInterval(()=>{
    $('Time').value=Number($('Time').value)+1;updateMap();
    if(+$('Time').value===env.steps)stop();
  },225);
};
function replay(){
  stop();
  const {row,arm,reverse}=playList[Number($('Policy').value)];
  run=model.replay(row,arm,reverse);
  $('Time').value=$('Time').max=env.steps;mode=run.score>0?'change':'remain';
  for(const b of $('Bars').children)b.setAttribute('aria-pressed',String(b.dataset.arm===arm&&!reverse));
  updateMap();
}
$('Policy').onchange=replay;
function train(){
  stop();
  model=learn(env,$('Effect').value==='none');
  const {ranking,best,full,test,controls,reverse,uniform,interaction,nullEffect}=model;
  const tied=ranking.filter(r=>r.q===best.q).length;
  $('Empty').hidden=true;$('Play').hidden=$('Result').hidden=false;
  $('Choice').textContent=nullEffect?'无修复假设 · 所有策略并列':'训练首位 · '+title(best.action);
  $('Learn').textContent=ranking.length+' 个策略 × '+test+' 个训练场景 · 均值 '+pct(best.q)+
    (tied>1?' · 并列 '+tied+' 个':'')+' · 留出 #'+env.caseIds[test]+' 得分 '+pct(best.hold);
  $('ABC').textContent='完整组训练首位 · '+title(full.action)+'。点击下方任一组，查看同一位置的变化。';
  $('Compare').textContent='完整组反向 '+pct(reverse)+' · 均匀随机策略期望 '+pct(uniform)+' · 三项交互 '+(interaction*100).toFixed(1)+' 个百分点。缺 A 的对照按定义无填补。';
  const choices=[{row:best,label:'训练首位 · '+title(best.action)},
    ...arms.map(arm=>({row:full,arm,label:'固定组合 · '+(arm||'空白')})),
    {row:full,reverse:true,label:'完整组 · 反向引导'},
    ...ranking.map((row,i)=>({row,label:(i+1)+'　'+title(row.action)}))];
  playList=choices;
  $('Policy').replaceChildren(...choices.map((x,i)=>option(x.label,i)));
  $('Bars').replaceChildren();
  for(const arm of arms){
    const b=document.createElement('button'),value=controls[arm];
    b.dataset.arm=arm;
    b.innerHTML='<b>'+(arm||'空白')+'</b><i><span style="width:'+100*value+'%"></span></i>'+pct(value);
    b.onclick=()=>{$('Policy').value=String(choices.findIndex(x=>x.arm===arm));replay();};
    $('Bars').append(b);
  }
  $('Table').replaceChildren(...ranking.map((row,i)=>{
    const entry=document.createElement('div'),btn=document.createElement('button');
    btn.textContent=(i+1)+'　'+title(row.action);
    btn.onclick=()=>{$('Policy').value=String(choices.length-ranking.length+i);replay();};
    entry.append(btn,'　训练 '+pct(row.q)+'　留出 '+pct(row.hold),document.createElement('br'),'标签相同的档案组合　'+aliases(row.action));
    return entry;
  }));
  replay();
}
$('Run').onclick=$('Begin').onclick=train;
$('Save').onclick=()=>{
  const {ranking,controls,reverse,uniform,interaction,test,nullEffect}=model;
  const item=playList[+$('Policy').value],p=points[selected];
  const out={warning:'仅为虚拟实验。标记不代表病灶，档案标签不代表配伍安全或临床疗效。请勿用于诊疗。',
    method:'Tongue2Heart virtual experiment v1',source,mark:p?{tag:p.tag||p.id,peakMM:p.peakMM}:null,
    vertex:site.seed,xyzMM:coords(),part:site.part,radiusMM:site.radius,clock:env.clock,
    trainCases:env.caseIds.slice(0,test),testCase:env.caseIds[test],nullEffect,ranking,controls,reverse,uniform,interaction,
    replay:item.label,frames:run.frames,organs:env.organNames,balance:run.balance};
  const arrival=run.layer(env.steps,'arrival'),remaining=run.layer(env.steps,'remain');
  out.patch=env.target.map(i=>({vertex:i,initial:site.mask[i],area:g.area[i],arrival:arrival[i],remaining:remaining[i]}));
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,2)],{type:'application/json'}));
  a.download='Tongue2Heart-virtual-'+site.seed+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
};
