// Research grammar only. These role tags never authorize a clinical combination.
import {herbs} from './catalog.js';
export const axes={up:'上行',down:'下行',out:'向外',upOut:'上行兼外展'};
export const references=[
  ['君臣佐使与方证','https://www.nmpa.gov.cn/directory/web/nmpa/images/1641548258253092672.pdf#page=4'],
  ['药引与引经','https://www.anan.gov.cn/anan/mrkpnew/202301/781a474d8d5142dbb292bb6950fe741c.shtml'],
  ['七情 · 浙中医大','https://jjzx.zcmu.edu.cn/__local/9/CD/72/AB29963E6A1EF586DAAF27F8E9E_8CC4BE6E_182936.pdf?e=.pdf#page=21'],
  ['配伍禁忌 · 济宁','https://www.jining.gov.cn/art/2015/7/17/art_319_63.html']
];
// Exact names in the cited lists. Not an alias resolver or a safety database.
const conflicts=[
  ['甘草','甘遂 大戟 海藻 芫花'],['乌头','贝母 瓜蒌 半夏 白蔹 白及'],
  ['藜芦','人参 沙参 丹参 玄参 细辛 芍药'],['硫黄','朴硝'],['水银','砒霜'],
  ['狼毒','密陀僧'],['巴豆','牵牛'],['丁香','郁金'],['川乌 草乌','犀角'],
  ['牙硝','三棱'],['官桂','石脂'],['人参','五灵脂']
];
export function conflict(names){
  const includesAny=s=>s.split(' ').some(n=>names.includes(n));
  return conflicts.some(([a,b])=>includesAny(a)&&includesAny(b));
}
// Restrict experiments to explicitly reviewed catalog identities. A positive
// role cue means we can ask a question, not that a mechanism has been measured.
const scope=['ds','schisandra','white','nx','platy'];
export function eligible({a,b,c,axis},catalog=herbs){
  const ids=[a,b,c].filter(Boolean);
  if(!a||new Set(ids).size!==ids.length||ids.some(id=>!scope.includes(id)))return false;
  const get=id=>catalog.find(h=>h.id===id);
  const group=ids.map(get);
  if(group.some(h=>!h?.part||!h.process||!h.refs?.length||h.risk))return false;
  if(conflict(group.flatMap(h=>[h.name,h.family])))return false;
  if(!get(a).meridian?.split('、').includes('心'))return false;
  if(b&&!get(b).astringency)return false;
  return c?!!(get(c).guide&&Object.hasOwn(axes,axis)&&get(c).axes?.includes(axis)):!axis;
}
export function candidates(slots){
  const actions=new Map(),ids=herbs.map(h=>h.id);
  for(const a of ids)for(const b of [null,...ids])for(const c of [null,...ids]){
    const directions=c?herbs.find(h=>h.id===c).axes||[]:[null];
    for(const axis of directions){
      const role={a,b,c,axis};
      if(!eligible(role))continue;
      // No measured differences between materials with identical mechanism tags.
      // Pool aliases so duplicate records cannot win by sheer multiplicity.
      for(let k=0;k<(b?slots:1);k++){
        const slot=b?k:null,key=[slot,axis].join('/');
        if(!actions.has(key))actions.set(key,{key,slot,axis,aliases:[]});
        actions.get(key).aliases.push(role);
      }
    }
  }
  return [...actions.values()];
}
