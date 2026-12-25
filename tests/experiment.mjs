import assert from 'node:assert/strict';
import fs from 'node:fs';
import {geometry,patch,parts} from '../web/anatomy.js';
import {results} from '../web/herbs/results.js';
import {herbs} from '../web/herbs/catalog.js';
import {candidates,conflict,eligible} from '../web/herbs/rules.js';
import {arms,environment,learn} from '../web/herbs/spatial.js';

assert(conflict(['丹参','藜芦']));
assert(conflict(['郁金','丁香']));
const example={a:'ds',b:'schisandra',c:'white',axis:'up'};
assert(eligible(example));
for(const change of [{a:'fu'},{a:'schisandra'},{a:'unknown'},{a:null},{b:'nx'},{c:'heated'},{axis:'down'}]){
  assert(!eligible({...example,...change}));
}
assert(!eligible(example,herbs.map(x=>x.id==='white'?{...x,risk:true}:x)));
const actions=candidates(8);
assert.equal(actions.length,45);
for(const a of actions)for(const r of a.aliases)assert(eligible(r));
const bytes=fs.readFileSync(new URL('../web/assets/whole-heart.bin',import.meta.url));
const g=geometry(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
const world=results.world.streams;
const at=(code,z=2,w=world)=>environment(g,patch(g,code,z,null,3*Math.sqrt(g.total/g.n)),w);
const near=(x,y)=>assert(Math.abs(x-y)<1e-9);
const winners=new Set();
for(const part of parts)for(const z of [1,2,3]){
  const env=at(part,z),m=learn(env);
  winners.add(m.best.action.axis);
  assert.deepEqual(Object.keys(m.controls),arms);
  for(const key of ['','B','C','BC'])near(m.controls[key],0);
  for(const row of m.ranking){
    near(row.q,row.train.reduce((s,v)=>s+v,0)/m.test);
    assert(row.q<=m.best.q&&row.hold>=0&&row.hold<=1);
    const r=m.replay(row);
    near(r.balance,1);near(r.score,row.hold);
    r.frames.forEach((f,i)=>{
      near(f.used+f.held+f.blood+f.organs.reduce((s,x)=>s+x,0),i/env.steps);
      if(i)assert(f.score>=r.frames[i-1].score);
    });
  }
  const r=m.replay(),rem=r.layer(env.steps,'remain'),initial=r.layer(0,'remain');
  near(rem.reduce((s,x,i)=>s+x*g.area[i],0),env.initial*(1-r.score));
  for(const v of env.target){
    assert(initial[v]>0);assert.equal(parts[g.labels[v]],part);
  }
}
assert(winners.size>=2);
const m=learn(at('LV'));
const nullModel=learn(at('LV'),true);
assert(nullModel.ranking.every(r=>r.hold===0&&r.q===0));
assert(nullModel.replay().frames.at(-1).visit>0);
const other=structuredClone(world);
other.heart.forecast.at(-1).forEach(c=>c[1].fill(1));
const newTest=learn(at('LV',2,other));
assert.deepEqual(newTest.ranking.map(r=>[r.action.key,r.q]),m.ranking.map(r=>[r.action.key,r.q]));
assert(newTest.ranking.some((r,i)=>r.hold!==m.ranking[i].hold));
other.rabbit.forecast.forEach(x=>x[0]=0);
assert(learn(at('LV',2,other)).ranking.every(r=>r.hold===0&&r.q===0));
console.log('33 targets, 45 actions, full mass balance, 8 arms, holdout isolation, joint inputs and null model OK');
