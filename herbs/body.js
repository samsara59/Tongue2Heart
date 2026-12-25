import {$,choices,options,fmt,bars} from './feedback.js';
export function tissueView(tissue,atlas,paired,world){
  choices('pairTime',paired.times.map(t=>t+' h'));
  choices('pairCompound',paired.compounds);
  choices('pairOrgan',['心','肝','脑','肺','肾']);
  function pairing(){
    const t=+$('pairTime').value,c=+$('pairCompound').value,o=+$('pairOrgan').value;
    const raw=paired.raw[t],fold=paired.fold[t][o][c];
    const pair=k=>fmt(raw[k][0][c])+' → '+fmt(raw[k][1][c]);
    $('pairValues').innerHTML='<p>组织 '+pair(o)+' μg/g　·　血浆 '+pair(5)+' μg/mL</p>'+
      '<div class="metric"><strong>'+fmt(fold)+'</strong> 倍　组织与血浆浓度比的组间变化</div>'+
      '<p class="minor">其余两个时点预测 '+fmt(paired.forecast[t][o][c])+' 倍。45 个组均值对照的平均绝对对数误差 '+fmt(paired.mae)+'，假定不变为 '+fmt(paired.noChange)+'。</p>';
    $('pairBars').innerHTML=bars(['心','肝','脑','肺','肾'],paired.fold[t].map(r=>r[c]),paired.forecast[t].map(r=>r[c]));
    const rabbit=world.rabbit;
    const held=rabbit.track%paired.compounds.length;
    const note=document.createElement('p');
    note.className='jointScore';
    note.textContent=c===held?'联合模型 · 加冰片组的留出组织浓度预测 '+fmt(rabbit.forecast[t][o])+' μg/g，组均值 '+fmt(raw[o][1][c])+' μg/g。':
      '联合模型整条留出 '+paired.compounds[held]+' 加冰片组。选择该成分可查看测试结果。';
    $('pairValues').append(note);
  }
  $('pairTime').onchange=$('pairCompound').onchange=$('pairOrgan').onchange=pairing;
  pairing();
  const substances=[...new Set(tissue.groups.map(g=>g[0]))];
  const process={'Crude extract':'生品提取物','Vinegar processed':'醋制提取物','Wine processed':'酒制提取物','Pure compound':'单体参照'};
  const organs={Heart:'心',Liver:'肝',Spleen:'脾',Lung:'肺',Kidney:'肾'};
  const units=['h','μg/mL','μg·h/mL','h'];
  choices('compound',substances);
  choices('metric',['达峰时间','峰浓度','暴露量 AUC','平均滞留时间']);
  $('metric').value='2';
  choices('tissueOrgan',tissue.organs.map(k=>organs[k]));
  function refresh(){
    const j=+$('metric').value,k=+$('tissueOrgan').value;
    const ids=tissue.groups.map((_,i)=>i).filter(i=>tissue.groups[i][0]===substances[+$('compound').value]);
    const values=m=>ids.map(i=>tissue[m][i][j][k]);
    $('profiles').innerHTML='<small>论文均值 / 模型预测　'+units[j]+'</small>'+bars(ids.map(i=>process[tissue.groups[i][1]]),values('reported'),values('forecast'));
    $('tissueNote').textContent='12 组 × 5 器官的平均绝对误差 '+fmt(tissue.mae[j])+'，训练均值基线 '+fmt(tissue.baseline[j])+' '+units[j]+'。研究对象为大鼠，暴露量不代表修复效果。';
    $('joint').innerHTML=bars(ids.map(i=>process[tissue.groups[i][1]]),values('reported'),values('conditional'));
    $('jointNote').textContent='只隐藏目标器官的 4 项测量，使用其余器官的观测作为额外输入。五器官平均绝对误差 '+fmt(tissue.conditionalMae[j])+' '+units[j]+'。相关性无法证明器官间的因果关系。';
    const test=world.tissue;
    const note=document.createElement('p');
    note.className='jointScore';
    const rows=test.groups.flatMap((idx,i)=>ids.includes(idx)?[process[tissue.groups[idx][1]]+' '+fmt(test.forecast[i][j][k])+' '+units[j]]:[]);
    note.textContent=rows.length?'联合模型 · 留出预测　'+rows.join('、'):'该成分没有联合模型留出组。切换至 DHC 或 Protopine 可核对。';
    $('profiles').append(note);
  }
  $('compound').onchange=$('metric').onchange=$('tissueOrgan').onchange=refresh;
  refresh();
  options('gene',Object.keys(atlas.profiles).map(g=>[g,g]));
  options('compoundTarget',Object.keys(atlas.compounds).map(c=>[c,c]));
  $('compoundTarget').value='ATENOLOL';
  function update(){
    const gene=$('gene').value,record=atlas.compounds[$('compoundTarget').value];
    $('cellbars').innerHTML='<small>'+gene+'　表达该基因的细胞比例</small>'+bars(['窦房结 P','房室结 P','房室束','浦肯野','心房肌','心室肌'],atlas.profiles[gene].map(x=>100*x),null,'%');
    $('overlap').innerHTML='<h3>字典内靶点 '+record.count+' 个</h3><p>'+(record.count===0?'未按当前名称匹配条目。':record.overlap.length?'与五基因表共有 '+record.overlap.join('、')+'。当前所选基因'+(record.overlap.includes(gene)?'在':'不在')+'交集中。':'与五基因表无交集。')+'</p><p class="minor">左图来自图谱的基因表达比例，切换药物只更新交集。未测定该药是否到达这些细胞或改变其功能。</p>';
  }
  $('gene').onchange=$('compoundTarget').onchange=update;
  update();
}
