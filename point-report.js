const bands=['上段','中上','中下','下段'];
export function samples(kind,marks,cracks,regions,probe){
  const teeth=marks.map((m,i)=>({...m,tag:'T'+(i+1),channel:'marks',
    zone:'图'+(m.side<0?'左':'右')+(m.t<.33?'上':m.t<.67?'中':'下')+'缘'}));
  const central=cracks.map((m,i)=>({...m,tag:'C'+(i+1),channel:'cracks',zone:'中裂'+bands[m.row]}));
  if(kind==='joint')return teeth.concat(central);
  if(kind==='marks')return teeth;
  if(kind==='cracks')return central;
  return kind==='regions'?regions:probe;
}

export const number=v=>Math.abs(v)<.005&&v!==0?'<0.01':Math.abs(v).toFixed(2);
export function percent(v){
  if(v==null)return '—';
  if(Math.abs(v)<.01)return '≈0%';
  return (v>0?'+':'−')+Math.abs(v).toFixed(2)+'%';
}
const axis=[['图左','图右'],['下','上'],['后','前']];
function dominant(values){
  const magnitudes=values.map(Math.abs),i=magnitudes.indexOf(Math.max(...magnitudes));
  return magnitudes[i]<.005?'微小':axis[i][Number(values[i]>=0)];
}
function components(values){
  return values.map((v,i)=>Math.abs(v)<.005?'':axis[i][Number(v>=0)]+' '+number(v)).filter(Boolean).join(' · ')||'各轴均小于 0.005';
}
export function signed(value,mode){
  if(value==null)return '未定';
  if(Math.abs(value)<.0005)return '≈0';
  const terms=mode==='local'?['更凹','更凸']:['内移','外移'];
  return terms[Number(value>0)]+' '+Math.abs(value).toFixed(3);
}
function directionStyle(cell,v){
  cell.dataset.sign=v==null||Math.abs(v)<.0005?'neutral':v>0?'positive':'negative';
}
export function pointSign(p,mode){
  const s=p.signed;
  return mode==='local'?[s?.meanLocalMM,s?.featureLocalMM]:[s?.meanNormalMM,s?.featureNormalMM];
}
export function describePin(pin,p,mode){
  const [a,b]=pin.querySelectorAll('small');
  const [base,effect]=pointSign(p,mode);
  const distance=mode==='distance';
  a.textContent=distance?'距均值 '+number(p.meanDistanceMM||0)+' mm':'比均值 '+signed(base,mode);
  b.textContent=distance?'邻面 '+percent(p.surface?.vsMeanPct):'保留点 '+signed(effect,mode);
  directionStyle(a,distance?null:base);directionStyle(b,distance?null:effect);
  pin.dataset.sign=b.dataset.sign;
  pin.title=p.zone+' · '+p.region+' · '+a.textContent+' · '+b.textContent;
}
export function pointRow(p,mode){
  const row=document.createElement('button');
  row.dataset.channel=p.channel||'other';
  const badge=document.createElement('b'),region=document.createElement('span');
  badge.textContent=p.tag||p.id;region.textContent=p.region;
  row.append(badge,region);
  if(mode!=='distance'){
    for(const v of pointSign(p,mode)){
      const cell=document.createElement('small');
      cell.textContent=signed(v,mode);directionStyle(cell,v);row.append(cell);
    }
  }else for(const [length,vector] of [[p.meanDistanceMM,p.meanDelta],[p.peakMM,p.afterMaskDelta]]){
    const cell=document.createElement('small');
    if(!vector)cell.textContent='—';
    else{
      const dir=document.createElement('em');
      dir.textContent=dominant(vector);
      cell.append(dir,number(length));
    }
    row.append(cell);
  }
  row.title=p.zone+' · '+p.region+(p.xyz?' · 距均值 '+number(p.meanDistanceMM)+' mm · 遮挡后移动 '+number(p.peakMM)+' mm':'');
  return row;
}

export function explainPoint(el,p){
  const grid=id=>(Math.floor(id/6)+1)+'行'+(id%6+1)+'列';
  el.replaceChildren();
  const line=(tag,text)=>{
    const part=document.createElement(tag);part.textContent=text;el.append(part);
  };
  line('strong',(p.tag||p.id)+' · '+p.zone+' → '+p.region+' · 顶点 '+p.vertex);
  line('div','保留该点与遮挡相比（mm）');
  line('div',signed(p.signed.featureNormalMM,'normal')+' · 相对周围 '+signed(p.signed.featureLocalMM,'local'));
  if(p.smoothness){
    const s=p.smoothness;
    line('div','中部平均夹角 · 遮挡 '+s.maskedDeg.toFixed(4)+'° → 保留 '+s.keptDeg.toFixed(4)+'°');
  }
  line('div','均值 → 生成　'+components(p.meanDelta)+' mm');
  line('div','生成 → 遮挡　'+components(p.afterMaskDelta)+' mm');
  line('div','邻接 '+p.surface.faces+' 个三角面 · 相比均值 '+percent(p.surface.vsMeanPct)+' · 遮挡后 '+percent(p.surface.afterMaskPct));
  line('div','舌面 '+grid(p.sourceCell)+' → 全心 '+grid(p.targetCell)+' · '+p.source);
}
export function pointsCSV(result,pairs){
  const lines=[['方向','随机种子','编号','位置','来源','舌面横坐标比例','舌面纵坐标比例','峰值结构','顶点编号',
    '距均值mm','均值到生成X','均值到生成Y','均值到生成Z','遮挡位移mm','生成到遮挡X','生成到遮挡Y','生成到遮挡Z',
    '邻接面数','均值面积mm²','生成面积mm²','遮挡后面积mm²','生成相对均值面积变化%','遮挡后相对生成面积变化%',
    '生成相比均值法向mm','保留点相比遮挡法向mm','生成相比均值局部凹凸mm','保留点相比遮挡局部凹凸mm','二环顶点数','中部比较边数','中部遮挡夹角°','中部保留夹角°','中部平均转角差°']];
  for(const p of pairs){
    lines.push([result.direction,result.seed,p.tag||p.id,p.zone,p.source,p.u,p.v,p.region,p.vertex,
      p.meanDistanceMM,...(p.meanDelta||['','','']),p.peakMM,...(p.afterMaskDelta||['','','']),
      p.surface?.faces,p.surface?.meanMM2,p.surface?.generatedMM2,p.surface?.maskedMM2,p.surface?.vsMeanPct,p.surface?.afterMaskPct,
      p.signed?.meanNormalMM,p.signed?.featureNormalMM,p.signed?.meanLocalMM,p.signed?.featureLocalMM,p.signed?.ringSize,p.smoothness?.edges,p.smoothness?.maskedDeg,p.smoothness?.keptDeg,p.smoothness?.changeDeg]);
  }
  return '\uFEFF'+lines.map(row=>row.join(',')).join('\r\n');
}
