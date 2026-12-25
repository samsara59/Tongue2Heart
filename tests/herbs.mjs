import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {geometry,parts,patch} from '../web/anatomy.js';
import {results} from '../web/herbs/results.js';
import {herbs,studies,sources,support,botany} from '../web/herbs/catalog.js';
import {works} from '../web/herbs/references.js';

const raw=readFileSync(new URL('../web/assets/whole-heart.bin',import.meta.url));
const g=geometry(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
assert.equal(parts.length,11);
for(const [label,part] of parts.entries())for(const zone of [1,2,3]){
  const site=patch(g,part,zone,null,24);
  assert.equal(site.zone,zone);
  assert.equal(site.mask[site.seed],1);
  assert.ok(site.mask.every((v,i)=>v===0||g.labels[i]===label));
}
const {heart,atlas,trials,tissue}=results;
assert.equal(results.version,4);
assert.equal(results.world.linkedSites,0);
const shared=results.world.streams;
assert.equal(Object.keys(shared).length,5);
assert.ok(!shared.assay);
for(const s of Object.values(shared)){
  assert.ok(s.gradients.length===2&&s.gradients.every(n=>n>0&&Number.isFinite(n)));
  assert.ok(Number.isFinite(s.rmse)&&Number.isFinite(s.isolated));
}
assert.deepEqual(shared.heart.ids,heart.ids);
assert.equal(shared.heart.forecast.length,5);
assert.equal(shared.heart.forecast[0][0][0].length,shared.heart.ms.length);
assert.equal(results.assay,null);
assert.equal(heart.train,400);
assert.ok(heart.order.every(x=>parts.includes(x)));
assert.equal(heart.ids.length,5);
for(const [k,row] of heart.prediction.entries()){
  assert.equal(row.length,8);
  for(const [i,trace] of row.entries()){
    assert.equal(trace.length,heart.time.length);
    assert.equal(trace[0],heart.reference[k][i][0]);
    assert.ok(trace.every(Number.isFinite));
  }
}
assert.equal(atlas.states.length,6);
assert.ok(atlas.compounds.ATENOLOL.overlap.includes('ADRB1'));
assert.equal(atlas.compounds.DOFETILIDE.mean,null);
assert.equal(tissue.groups.length,12);
assert.equal(tissue.organs.length,5);
assert.equal(tissue.reported.flat(2).length,240);
assert.equal(tissue.conditional.flat(2).length,240);
assert.equal(results.paired.fold.flat(2).length,45);
assert.equal(results.paired.fold[0][0][0],1.23704);
for(const t of trials){
  assert.deepEqual(t.people,[13,4,5]);
  assert.equal(t.blind.matrix.flat().reduce((x,y)=>x+y,0),t.visits[2]);
  assert.equal(t.blind.hits,t.blind.matrix.reduce((sum,r,i)=>sum+r[i],0));
  t.winners.forEach((w,i)=>assert.equal(t.selectedMae[i],w==='GRU'?t.mae[i]:w==='GP'?t.gpMae:t.baseline[i]));
  assert.ok(t.series.every(s=>s.observed.every(x=>x.length===t.times.length)));
}
assert.doesNotMatch(readFileSync(new URL('../web/herbs.html',import.meta.url),'utf8'),/type="range"/);
assert.doesNotMatch(JSON.stringify(results),/RANDID|EGREFID|subject_id/);
// M01, M02, E01. Traceability and material identity, not clinical correctness.
assert.equal(new Set(herbs.map(h=>h.id)).size,herbs.length);
assert.equal(new Set(herbs.map(h=>[h.family,h.part,h.process].join('|'))).size,herbs.length);
for(const h of herbs){
  assert.ok(botany[h.family]&&h.part&&h.process&&h.refs.length>0);
  for(const k of h.refs)assert.ok(sources[k]&&support[k]);
  if(h.risk)assert.ok(h.tox&&h.caution&&!h.axes);

  for(const key of ['repair','wrap','release','sensitivity','dose'])assert.ok(!(key in h));
}
for(const [key,[kind,name,url]] of Object.entries(sources)){
  assert.ok(kind&&name&&support[key]&&new URL(url).protocol==='https:');
  assert.ok(key==='theory'||herbs.some(h=>h.refs.includes(key)));
}
const byId=id=>herbs.find(h=>h.id===id);
assert.ok(byId('white').axes.includes('upOut'));
for(const id of ['roots','leaf','heated','wineNx'])assert.equal(byId(id).axes,undefined);
assert.ok(byId('schisandra').astringency);
for(const s of studies)assert.ok(s.design&&s.result&&s.limit&&s.parts.every(k=>parts.includes(k)||k==='GLOBAL')&&new URL(s.url).protocol==='https:');
for(const [layer,title,doi,repos,note] of works)assert.ok(layer&&title&&doi.startsWith('s')&&repos.length&&note);
console.log('33 regions, 8 cardiac outputs, 2 trials, tissue and expression checks OK');
console.log(herbs.length,'materials,',Object.keys(sources).length,'references,',studies.length,'clinical studies,',works.length,'method references OK');
