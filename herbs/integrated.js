import {parts,names} from '../anatomy.js';
import {herbs} from './catalog.js';
import {$,choices,plot,fmt} from './feedback.js';

export function validateBlocks(report,g){
  const s=report?.streams?.assay;
  if(report?.version!==1||!s||!Array.isArray(s.controls)||!Array.isArray(s.times)||
     !s.times.length||s.times.some((v,i)=>!Number.isFinite(v)||v<0||(i>0&&v<=s.times[i-1])))throw Error('invalid report');
  const valid=new Set(herbs.filter(h=>!h.risk).map(h=>h.id));
  for(const record of s.controls){
    if(!Number.isInteger(record.vertex)||record.vertex<0||record.vertex>=g.n||
       record.structure!==parts[g.labels[record.vertex]]||
       record.materials.length!==3||!record.materials.every(h=>valid.has(h)))throw Error('invalid site');
    for(const data of [record.observed,record.forecast]){
      if(![3,7].includes(data.length)||data.length!==s.axes.length||
         !data.every(steps=>steps.length===s.times.length&&steps.every(nodes=>nodes.length===3&&
              nodes.every(x=>x.length===2&&x.every(Number.isFinite)))))throw Error('invalid observations');
    }
  }
  return s;
}

export function jointPanel(world){
  const labels={combo:'人体 · 联合干预',ecg:'人体 · 单药',heart:'数值 · 心动周期',tissue:'大鼠 · 五器官',rabbit:'兔 · 三七与冰片'};
  const records=Object.entries(world.streams);
  const better=records.filter(([,v])=>v.rmse<v.isolated).length;
  $('coverage').textContent=records.length+' 组任务　·　'+world.linkedSites+' 个实测配伍顶点';
  $('compareWorld').innerHTML=records.map(([id,v])=>'<tr><td>'+labels[id]+'</td><td>'+v.split.join(' / ')+
    '</td><td><b>'+v.rmse+'</b></td><td>'+v.isolated+'</td><td>'+(v.noReturn??'单步')+'</td><td>'+v.meanBaseline+'</td></tr>').join('');
  $('validationNote').textContent='第 '+world.epoch+' 轮验证误差最低。相同初始化、划分和网络下，'+better+' 项联合训练测试误差更低。按训练集标准化后的均方根误差越低越好，仅在同一行比较。切断回传表示从第二步起屏蔽器官返回全身的信息。前两行按人留出，表中计数为访视数。另三行按模拟案例、成分与制备组合或配伍轨迹计数。';
  const fields=['结合量','释放量','目标外暴露','全身反应','目标内暴露','剩余缺损'];
  const axes=['加 B 的变化','加 C 的变化','B 与 C 的交互','A 平均贡献','B 平均贡献','C 平均贡献','三者交互'];
  const material=id=>herbs.find(h=>h.id===id).name;
  let local=null,geometry=null,select=null,lastCode='LV',lastVertex=null;
  $('siteFile').disabled=true;
  choices('measure',fields);
  $('measure').value='5';
  function show(code,vertex){
    lastCode=code;lastVertex=vertex;
    const status=$('localStatus'),area=names[parts.indexOf(code)]+(vertex==null?'':' #'+vertex);
    $('localChart').replaceChildren();
    const hits=local?.controls?.filter(r=>r.vertex===vertex)??[];
    if(!hits.length){
      status.textContent=area+' · 未取得该位置的匹配配伍对照。恢复、包裹和引导均未知。不会借用相邻顶点或动物数据填补。';
      return;
    }
    let r=local.controls[+$('block').value];
    if(!hits.includes(r)){r=hits[0];$('block').value=String(local.controls.indexOf(r));}
    const m=+$('measure').value,j=+$('contrast').value;
    const read=key=>r[key][j].map(values=>values[Math.floor(m/2)][m%2]);
    const observed=read('observed'),predicted=read('forecast');
    status.textContent=area+' · '+r.materials.map(material).join(' / ')+' · '+axes[j]+'。只描述所选实验的组间差异。正值表示该指标增大，不能单独判定疗效。';
    if(local.times.length===1){
      $('localChart').textContent='单次观测　'+fields[m]+'　观测差 '+fmt(observed[0])+'　预测差 '+fmt(predicted[0]);
    }else{
      $('localChart').innerHTML=plot(local.times,[{name:'实测差',color:'#00766b',data:observed},
        {name:'留出预测差',color:'#7456aa',data:predicted}],fields[m]+' · 原始单位','实验时间');
    }
  }
  function clear(){
    local=null;$('siteFile').value='';$('localControls').hidden=true;
    $('block').replaceChildren();$('contrast').replaceChildren();
    $('localNote').textContent='可在本地打开 private/world.json。不会上传文件或将其写入公共导出。';
    show(lastCode,lastVertex);
  }
  $('forget').onclick=clear;
  $('siteFile').onchange=async e=>{
    const file=e.target.files[0];
    if(!file)return;
    clear();
    try{
      const s=validateBlocks(JSON.parse(await file.text()),geometry);
      if(!s.controls.length){$('localNote').textContent='没有可供复核的同位置留出配伍组。';return;}
      local=s;
      choices('block',s.controls.map((r,i)=>(i+1)+' · '+names[parts.indexOf(r.structure)]+' #'+r.vertex+' · '+r.materials.map(material).join(' / ')));
      choices('contrast',axes.slice(0,s.axes.length));
      $('localControls').hidden=false;
      $('localNote').textContent='本地留出验证 · '+s.controls.length+' 组匹配对照。材料顺序是 A、B、C。选择后上方网格同步定位。';
      select(s.controls[0].vertex);
    }catch{
      clear();
      $('localNote').textContent='未读取。请确认是联合训练生成的本地报告，且顶点、结构和对照数据完整。';
    }
  };
  $('block').onchange=()=>select(local.controls[+$('block').value].vertex);
  $('measure').onchange=$('contrast').onchange=()=>show(lastCode,lastVertex);
  return {show,bind(g,fn){geometry=g;select=fn;$('siteFile').disabled=false;}};
}
