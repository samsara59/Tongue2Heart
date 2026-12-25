export const $=id=>document.getElementById(id);
export function options(id,list){
  $(id).replaceChildren(...list.map(([value,label])=>new Option(label,value)));
}
export const choices=(id,labels)=>options(id,labels.map((s,i)=>[i,s]));
export const fmt=x=>Number.isFinite(x)?Number(x.toFixed(3)).toString():'—';

export function plot(times,curves,unit,xunit){
  const values=curves.flatMap(c=>c.data).filter(Number.isFinite);
  const lo=Math.min(...values),hi=Math.max(...values);
  const X=x=>52+(x-times[0])/(times.at(-1)-times[0]||1)*481;
  const Y=y=>155-(y-lo)/(hi-lo||1)*132;
  let s='';
  for(let i=0;i<4;i++){
    const v=lo+(hi-lo)*i/3;
    s+='<path d="M52 '+Y(v)+' H533" stroke="#dce5e4"/><text x="45" y="'+(Y(v)+4)+'" text-anchor="end">'+v.toFixed(1)+'</text>';
    const t=times[Math.round(i*(times.length-1)/3)];
    s+='<text x="'+X(t)+'" y="175" text-anchor="middle">'+t+'</text>';
  }
  const legend=[];
  for(const {name,data,color,times:points=times} of curves){
    let path='',move=true;
    data.forEach((y,i)=>{
      if(!Number.isFinite(y)){move=true;return;}
      path+=(move?'M':'L')+X(points[i]).toFixed(1)+' '+Y(y).toFixed(1);
      move=false;
    });
    s+='<path d="'+path+'" stroke="'+color+'" stroke-width="2.5" stroke-linejoin="round" fill="none"/>';
    legend.push('<b style="color:'+color+'">━ '+name+'</b>');
  }
  return '<div class="legend">'+legend.join('')+'<span>'+unit+'　/　'+xunit+'</span></div>'+
    '<svg class="graph" viewBox="0 0 572 184" role="img" aria-label="'+curves.map(c=>c.name).join('、')+'">'+s+'</svg>';
}

export function bars(names,actual,estimate=null,suffix=''){
  const max=Math.max(...actual,...(estimate||[]))||1;
  return names.map((name,i)=>'<div class="measurement"><span>'+name+'</span><i><b style="width:'+100*actual[i]/max+'%"></b>'+
    (estimate?'<em style="left:'+100*estimate[i]/max+'%"></em>':'')+'</i><strong>'+fmt(actual[i])+suffix+
    (estimate?' / '+fmt(estimate[i]):'')+'</strong></div>').join('');
}
