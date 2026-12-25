// A dimensionless counterfactual layer driven by the joint network's frozen
// predictions. No material-specific efficacy, no fitted patient intervention.
import {parts} from '../anatomy.js';
import {candidates} from './rules.js';
const sum=a=>a.reduce((x,y)=>x+y,0);
const avg=a=>sum(a)/a.length;
export const arms=['','A','B','C','AB','AC','BC','ABC'];

function chamberMap(g,nodes){
  const centers=nodes.map(code=>{
    const region=parts.indexOf(code),c=[0,0,0];
    let a=0;
    for(let i=0;i<g.n;i++)if(g.labels[i]===region){
      for(let k=0;k<3;k++)c[k]+=g.xyz[3*i+k]*g.area[i];
      a+=g.area[i];
    }
    if(!(a>0))throw Error('缺少心腔');
    return c.map(x=>x/a);
  });
  return Uint8Array.from(g.labels,(label,i)=>{
    const exact=nodes.indexOf(parts[label]);
    if(exact>=0)return exact;
    // Geometry proxy for timing only. This is not a vascular connection map.
    const d=centers.map(c=>Math.hypot(...c.map((x,k)=>x-g.xyz[3*i+k])));
    return d.indexOf(Math.min(...d));
  });
}
function timing(chambers){
  return chambers.map(([,volume])=>{
    const speed=volume.map((x,k)=>Math.abs(x-volume[(k+volume.length-1)%volume.length]));
    const norm=avg(speed);
    return speed.map(x=>norm?x/norm:1);
  });
}
export function environment(g,site,{heart,rabbit}){
  const steps=heart.ms.length,slots=steps/rabbit.forecast.length;
  if(!Number.isInteger(slots)||heart.forecast.length<2||
     rabbit.nodes[0]!=='Heart'||rabbit.nodes.at(-1)!=='Blood')throw Error('联合轨迹格式不符');
  const target=[],chamber=chamberMap(g,heart.nodes),areas=new Map();
  let initial=0;
  for(let i=0;i<g.n;i++)if(site.mask[i]>0){
    target.push(i);initial+=site.mask[i]*g.area[i];
  }
  if(!initial)throw Error('损伤区域为空');
  const cases=heart.forecast.map(timing);
  const bounds=rabbit.forecast.map(row=>{
    const positive=row.map(x=>Math.max(x,0)),total=sum(positive);
    if(!total)throw Error('无分配轨迹');
    return positive.map(x=>x/total);
  });
  // The mask is never used to aim a route or normalize its weights.
  function pattern(axis,reverse,wrapped){
    const key=[axis,reverse,wrapped].join('/');
    if(areas.has(key))return areas.get(key);
    const totals=heart.nodes.map(()=>0);
    const field=Float64Array.from(g.vertical,(up,i)=>{
      const out=g.radius[i];
      const score=({up,down:-up,out,upOut:(up+out)/2})[axis]||0;
      const direction=reverse?-score:score;
      const x=axis&&wrapped?Math.max(0,direction):1+direction;
      totals[chamber[i]]+=x*g.area[i];
      return x;
    });
    const result={field,totals};
    areas.set(key,result);
    return result;
  }
  function run(action,caseIndex,{arm='ABC',reverse=false,nullEffect=false,record=false}={}){
    if(!arms.includes(arm))throw Error('无效消融组');
    const active=arm.includes('A'),slot=arm.includes('B')?action.slot:null;
    const axis=arm.includes('C')?action.axis:null;
    const {field,totals}=pattern(axis,reverse,slot!==null);
    const flow=cases[caseIndex],delivered=totals.map(()=>0);
    const organs=rabbit.nodes.map(()=>0),frames=[];
    let used=0,held=0,blood=0,visit=0;
    function snapshot(){
      if(record)frames.push({delivered:delivered.slice(),organs:organs.map(x=>x/g.total),
        blood:blood/g.total,held:held/g.total,used:used/g.total,score:used/initial,visit:visit/g.total});
    }
    snapshot();
    for(let t=0;t<steps;t++){
      // One surface-equivalent of abstract tokens per run. Each unconsumed
      // heart token returns to the next blood pool. Other tissues are sinks.
      held+=active?g.total/steps:0;
      if(slot===null||t%slots===slot){blood+=held;held=0;}
      const fraction=bounds[Math.floor(t/slots)];
      for(let j=1;j<organs.length-1;j++)organs[j]+=blood*fraction[j];
      const incoming=blood*fraction[0];
      const norm=sum(totals.map((s,j)=>s*flow[j][t]));
      const before=used;
      if(norm>0&&incoming>0){
        visit+=incoming;
        for(let j=0;j<flow.length;j++)delivered[j]+=incoming*flow[j][t]/norm;
        if(!nullEffect){
          used=0;
          for(const i of target)used+=g.area[i]*Math.min(site.mask[i],field[i]*delivered[chamber[i]]);
        }
      }
      blood=blood*fraction.at(-1)+incoming-(used-before);
      const issued=active?(t+1)/steps:0;
      if(Math.abs((blood+held+sum(organs)+used)/g.total-issued)>1e-9)throw Error('符号总量不守恒');
      snapshot();
    }
    // Material still in circulation, held, taken up at the target or in other organs.
    const balance=(blood+held+sum(organs)+used)/g.total;
    return {score:used/initial,balance,frames,spill:(visit-used)/g.total,
      layer(step,mode){
        const dose=frames[step].delivered;
        return field.map((x,i)=>{
          const arrival=x*dose[chamber[i]],change=nullEffect?0:Math.min(site.mask[i],arrival);
          if(mode==='arrival')return arrival;
          if(mode==='change')return change;
          return site.mask[i]-change;
        });
      }};
  }
  return {steps,slots,run,initial,target,caseIds:heart.ids,organNames:rabbit.nodes,
    clock:heart.nodes[chamber[site.seed]]};
}

// One decision per rollout. Sample-average action values with exhaustive,
// balanced exploration. Last cardiac scenario is never consulted for selection.
export function learn(env,nullEffect=false){
  const actions=candidates(env.slots);
  const test=env.caseIds.length-1;
  const ranking=actions.map(action=>{
    let q=0;
    const train=[];
    for(let k=0;k<test;k++){
      const r=env.run(action,k,{nullEffect}).score;
      train.push(r);q+=(r-q)/(k+1);
    }
    return {action,q,train};
  }).sort((x,y)=>y.q-x.q);
  const best=ranking[0],full=ranking.find(x=>x.action.axis&&x.action.slot!==null);
  if(!full)throw Error('没有合规的完整角色组');
  for(const row of ranking)row.hold=env.run(row.action,test,{nullEffect}).score;
  const controls=Object.fromEntries(arms.map(arm=>[arm,env.run(full.action,test,{arm,nullEffect}).score]));
  const {A,B,C,AB,AC,BC,ABC}=controls;
  const interaction=ABC-AB-AC-BC+A+B+C-controls[''];
  const reverse=env.run(full.action,test,{reverse:true,nullEffect}).score;
  const uniform=avg(ranking.map(x=>x.hold));
  const replay=(row=best,arm='ABC',reverse=false)=>env.run(row.action,test,{arm,reverse,nullEffect,record:true});
  return {ranking,best,full,controls,interaction,reverse,uniform,replay,test,nullEffect};
}
