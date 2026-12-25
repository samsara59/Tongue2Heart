import {$,choices,plot,fmt} from './feedback.js';

export function trialView(trials,streams){
  choices('trial',['联合干预 · ECGDMMLD','单药对照 · ECGRDVQ']);
  choices('signal',trials[0].signals);
  const get=()=>trials[+$('trial').value];
  function refresh(){
    const t=get(),series=t.series[+$('group').value],j=+$('signal').value,key=t.winners[j];
    const world=streams[t.study];
    const lines=[{name:'留出观测',color:'#00766b',data:series.observed[j]},
      {name:'独立 GRU',color:'#b95328',data:series.forecast[j]},
      {name:'联合模型',color:'#7456aa',data:world.curves[+$('group').value][j]}];
    if(j===0)lines.push({name:'高斯过程',color:'#386b9d',data:series.gp});
    if(key==='baseline')lines.push({name:'保持初值',color:'#697b7c',data:t.times.map(()=>0)});
    $('response').innerHTML=plot(t.times,lines,'相对基线变化 ms','时间 h');
    $('exposure').innerHTML=series.exposure.map(e=>plot(t.times,[
      {name:e.channel+' 观测',color:'#00766b',data:e.observed},
      {name:'GRU 推演',color:'#b95328',data:e.predicted}
    ],'标准差','时间 h')).join('')||'<p>没有可比较的浓度观测。</p>';
    $('respondNote').textContent='当前组 '+series.count+' 次留出访视的平均曲线，实际观测按可用时间点计算。全试验共 '+t.rows.toLocaleString()+' 条原始记录，受试者按训练 / 验证 / 测试分为 '+t.people.join(' / ')+' 人。';
    $('accuracy').innerHTML='<small>验证集选择　·　'+(key==='baseline'?'保持初值':key)+'</small><div class="metric"><strong>'+fmt(t.selectedMae[j])+'</strong> ms　'+t.signals[j]+' 平均绝对误差</div>'+
      '<p class="minor">全部测试组　保持初值 '+fmt(t.baseline[j])+' · GRU '+fmt(t.mae[j])+(j===0?' · 高斯过程 '+fmt(t.gpMae):'')+' ms。按验证集选定后，测试误差可能更大。</p>';
    $('accuracy').innerHTML+='<p class="jointScore">联合模型　'+fmt(world.mae[j])+' ms</p>';
    const b=world.blind;
    $('policy').innerHTML='<h3>从心电反推隐藏的试验组别</h3><p>联合模型策略猜对 <b>'+b.hits+' / '+b.count+'</b> 次，独立模型 '+t.blind.hits+' 次，始终猜训练集最多组别为 '+b.majority+' 次。</p>'+
      '<p class="minor">从已测心电和模型推演轨迹中学习辨认五组干预。奖励只与辨认正确有关，不能用于选择治疗组合。</p>';
  }
  function trial(){
    choices('group',get().series.map(s=>s.name));
    refresh();
  }
  $('trial').onchange=trial;
  $('signal').onchange=$('group').onchange=refresh;
  trial();
}
