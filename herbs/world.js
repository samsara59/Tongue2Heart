// Chamber labels link the two views. Never map chamber pressure to a lesion.
import {parts,names,geometry} from '../anatomy.js';
import {createDisplay} from './viewer.js';
import {$,options,plot,fmt} from './feedback.js';
export async function heartView(heart,world,siteView){
  const name=p=>names[parts.indexOf(p)];
  options('organ',parts.map(p=>[p,name(p)]));
  options('case',heart.ids.map((v,i)=>[i,'#'+v]));
  $('chambers').innerHTML=heart.order.map(p=>'<button data-site="'+p+'">'+name(p)+'</button>').join('');
  let display,g,vertex=null;
  function refresh(){
    const code=$('organ').value,i=heart.order.indexOf(code),k=+$('case').value;
    siteView.show(code,vertex);
    $('location').textContent='平均网格 · '+name(code);
    $('pickInfo').textContent=(vertex==null?'橙色为所选结构':'顶点 #'+vertex)+'　·　局部损伤与恢复未知';
    $('viewNote').textContent='颜色仅用于区分结构。';
    if(display)display.update({seed:vertex??g.labels.indexOf(parts.indexOf(code)),picked:vertex!=null});
    for(const b of $('chambers').children)b.setAttribute('aria-pressed',String(b.dataset.site===code));
    $('chamberTitle').textContent=name(code)+' · 模拟对照';
    $('wave').innerHTML=i<0?'<p class="note">该结构没有独立的压力与容积输出。可选择上方四个心腔查看曲线。</p>':
      [i,i+4].map(j=>plot(heart.time,[
        {name:'原始模拟',color:'#00766b',data:heart.reference[k][j]},
        {name:'cardioEM',color:'#b95328',data:heart.prediction[k][j]},
        {name:'联合模型',color:'#7456aa',times:[0,...world.ms],data:[heart.reference[k][j][0],...world.forecast[k][i][j<4?0:1]]}
      ],j<4?'压力 mmHg':'容积 mL','时间 ms')).join('');
    $('waveNote').textContent=i<0?'':'5 例同一组 24 个时点的平均绝对误差（压力 mmHg / 容积 mL）　联合模型 '+world.mae[i].map(fmt).join(' / ')+'，原模型 '+world.specialist[i].map(fmt).join(' / ')+'。';
  }
  function select(code){
    vertex=null;$('organ').value=code;refresh();display?.reset();
  }
  $('chambers').onclick=e=>{if(e.target.dataset.site)select(e.target.dataset.site);};
  $('organ').onchange=()=>select($('organ').value);
  $('case').onchange=refresh;
  $('isolate').onchange=()=>{refresh();display?.reset();};
  select('LV');
  try{
    const bytes=globalThis.meanBytes||await (await fetch('./assets/whole-heart.bin')).arrayBuffer();
    g=geometry(bytes);
    display=createDisplay(g,v=>{vertex=v;$('organ').value=parts[g.labels[v]];refresh();});
    siteView.bind(g,(v)=>{vertex=v;$('organ').value=parts[g.labels[v]];refresh();display.reset();});
    refresh();
  }catch(e){
    $('meshError').hidden=false;
    $('meshError').textContent='网格或 WebGL 2 未就绪，仍可查看曲线和研究数据。';
    console.error(e);
  }
}
