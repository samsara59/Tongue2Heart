import {herbs,studies,sources,support,botany} from './catalog.js';
import {parts,names} from '../anatomy.js';
import {heartView} from './world.js';
import {trialView} from './learning.js';
import {tissueView} from './body.js';
import {$,options} from './feedback.js';
import {researchTable,works} from './references.js';
import {results} from './results.js';
import {jointPanel} from './integrated.js';

const unknown='所引资料未单列';
function save(name,object){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(object,null,2)],{type:'application/json'}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
function selectButtons(parent,attr,value){
  for(const b of $(parent).querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset[attr]===String(value)));
}
const ref=k=>{
  const [kind,title,url]=sources[k];
  return '<div><a target="_blank" rel="noopener noreferrer" href="'+url+'">['+kind+'] '+title+' ↗</a><small>'+support[k]+'</small></div>';
};
const button=(key,id,name)=>'<button data-'+key+'="'+id+'">'+name+'</button>';
const refBox=h=>'<div class="refs">'+h.refs.map(ref).join('')+'</div>';
const hasReview=h=>h.refs.some(k=>sources[k][0].includes('审核'));
let herb=herbs[0];
$('theory').href=sources.theory[2];$('theory').target='_blank';
function read(h){
  herb=h;
  selectButtons('entries','id',h.id);
  const fields=[
    ['药用部位',h.part+'　·　'+h.process],['形态',h.form],
    ['性（四气）',h.nature],['气（性状）',h.odor],['味',h.taste],['毒性记录',h.tox],['风险提示',h.caution],['归经',h.meridian],
    ['升降浮沉',h.trend],['引力 · 引经',h.guide],['收敛记载',h.astringency],['传统作用',h.focus],
    ['心脏作用部位','未取得该材料可修复特定心脏位置的证据。']];
  const family=herbs.filter(a=>a.family===h.family);
  $('entry').innerHTML='<div class="entryHead"><h2>'+h.name+'</h2><span class="tag">'+
    (hasReview(h)?'含审核来源 · 范围见下方链接':'古籍或科普资料 · 未标词条审核')+'</span></div>'+
    '<p class="desc">'+botany[h.family]+'</p>'+
    (family.length>1?'<div class="subnav" id="family">'+family.map(a=>button('id',a.id,a.name)).join('')+'</div>':'')+
    '<dl>'+fields.map(([key,value])=>'<dt>'+key+'</dt><dd class="'+((key==='毒性记录'||key==='风险提示')&&h.risk?'danger':'')+'">'+(value||unknown)+'</dd>').join('')+'</dl>'+
    '<p class="note">'+h.note+'</p>'+
    (h.axes?'<p class="minor">方向为文献线索，未转成药效系数。</p>':'')+refBox(h);
  if($('family'))selectButtons('family','id',h.id);
}
function list(){
  const q=$('search').value.trim();
  const hits=herbs.filter(h=>(!$('reviewed').checked||hasReview(h))&&
    (Object.values(h).join(' ')+botany[h.family]).toLowerCase().includes(q.toLowerCase()));
  $('entries').innerHTML=hits.map(h=>button('id',h.id,h.name+'<span>'+(h.risk?'有毒':h.process)+'</span>')).join('')||'无匹配记录';
  if(!hits.length){$('entry').textContent='可尝试检索“葱”“根”“心”或“酒炙”。';return;}
  read(hits.includes(herb)?herb:hits[0]);
}
$('search').oninput=$('reviewed').onchange=list;
$('entries').onclick=$('entry').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.id){
    const h=herbs.find(row=>row.id===b.dataset.id);
    if($('reviewed').checked&&!hasReview(h))$('reviewed').checked=false;
    herb=h;$('search').value='';list();return;
  }
};
$('index').innerHTML=herbs.map(h=>'<tr><td><b>'+h.name+'</b><br>'+botany[h.family]+'</td><td>'+h.part+'<br>'+h.process+'</td><td>'+
  [h.nature,h.taste,h.meridian,h.tox].map(v=>v||'未单列').join(' / ')+'</td><td>'+refBox(h)+'</td></tr>').join('');
$('saveLibrary').onclick=()=>save('herb-sources.json',{scope:'文献摘记与假设，未独立临床审核，不作处方。各材料心脏局部修复能力均未知。',herbs,botany,sources,support,studies,works});
list();
$('works').innerHTML=researchTable();
const structures=parts.map((code,i)=>[code,names[i]]);
options('region',[['all','全部观察范围'],...structures,['GLOBAL','全身临床结局']]);
const partName=id=>id==='GLOBAL'?'全身临床结局':names[parts.indexOf(id)];
function papers(){
  const selected=$('region').value;
  const data=studies.filter(s=>selected==='all'||s.parts.includes(selected));
  const direct=['LA','RA','LV','RV'].includes(selected);
  $('atlas').innerHTML='<a href="https://www.nature.com/articles/s41586-023-06311-1" target="_blank" rel="noopener">Nature 人心脏空间图谱 ↗</a>　'+
    (direct?partName(selected)+'与图谱有同名分区，只能建立区域索引，尚未做坐标配准。':'图谱覆盖左右心房、左右心室、心尖、室间隔、窦房结和房室结。当前网格只与前四者有同名标签，不能用“中央”代替室间隔。');
  $('studyCount').textContent='当前收录 '+data.length+' 项研究';
  $('papers').innerHTML=data.map(s=>'<article class="card"><small>'+s.kind+'　/　'+s.parts.map(partName).join('、')+
    '</small><h3>'+s.title+'</h3><p class="minor">'+s.design+'</p><p>'+s.result+'</p><p class="note">'+s.limit+
    '</p><a target="_blank" rel="noopener noreferrer" href="'+s.url+'">查看原始研究 ↗</a></article>').join('')||
    '<p class="card empty">当前资料集没有直接报告这个结构的研究。尚不能判断哪些药物对该部位有效。</p>';
}
$('region').onchange=papers;papers();
$('lookUp').onclick=()=>{$('region').value=$('organ').value;papers();$('evidence').scrollIntoView();};


$('export').onclick=()=>save('research-evaluation.json',results);
const streams=results.world.streams;
trialView(results.trials,streams);
tissueView(results.tissue,results.atlas,results.paired,streams);
heartView(results.heart,streams.heart,jointPanel(results.world));
