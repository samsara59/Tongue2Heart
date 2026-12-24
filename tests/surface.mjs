import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {surfaceMetrics,centralVertices} from '../web/surface-metrics.js';

// Two triangles fold by 45 degrees about their only shared edge.
const patch=[0,0,0, 1,0,0, 0,1,0, 0,-1,0];
const faces=[0,1,2,1,0,3],mask=[1,1,1,1];
const flat=patch.map(()=>0),raised=flat.slice();
raised[11]=1;
const metrics=surfaceMetrics(patch,faces,mask);
const fold=metrics.bends(raised,raised);
assert.equal(fold.summary.edges,1);
assert.ok(Math.abs(fold.summary.changeDeg-45)<1e-8);
assert.equal(fold.summary.maskedDeg,0);
assert.equal(fold.summary.meanAbsoluteChangeDeg,fold.summary.changeDeg);
assert.equal(fold.values[0],fold.summary.changeDeg);
assert.ok(Number.isNaN(fold.values[2]));
assert.ok(Math.abs(metrics.bends(flat,raised.map(x=>-x)).summary.changeDeg+45)<1e-8);
assert.equal(metrics.bends(raised,patch.map((_,i)=>[5,-2,3][i%3])).summary.changeDeg,0);
assert.equal(metrics.bends(flat,flat).limit,0);
assert.equal(surfaceMetrics(patch,faces,[1,1,1,0]).bends(flat,flat),null);
const extra=flat.concat([0,0,0]);
assert.equal(surfaceMetrics(patch.concat([0,0,1]),faces.concat([0,1,4]),mask.concat(1)).bends(extra,extra),null);
assert.equal(surfaceMetrics(patch,[0,1,2,0,1,3],mask).bends(flat,flat),null);
assert.equal(surfaceMetrics(patch,[0,1,2,1,0,0],mask).bends(flat,flat),null);
assert.deepEqual([...centralVertices([1,2,0,0,8,5,4,0,10,3,4,0],[1,0,0,0,1,0,0,0,.75,.25,0,0])],[0,1,1]);

const grid=[],cells=[];
for(let y=0;y<9;y++)for(let x=0;x<9;x++){
  const i=y*9+x;
  grid.push(x,y,0);
  if(x<8&&y<8)cells.push(i,i+1,i+9,i+9,i+1,i+10);
}
const walk=surfaceMetrics(grid,cells,new Uint8Array(81));
const values=new Float64Array(81);values[40]=-.125;
const line=walk.profile(40,[0,0,1],values);
assert.deepEqual(line.map(p=>p.x),[-4,-3,-2,-1,0,1,2,3,4]);
assert.deepEqual(line[4],{vertex:40,x:0,mm:-.125});
assert.deepEqual(walk.profile(0,[0,0,1],values),[]);
assert.deepEqual(walk.profile(40,null,values),[]);

const bin=readFileSync(new URL('../web/assets/whole-heart.bin',import.meta.url));
const chart=readFileSync(new URL('../web/assets/spatial.bin',import.meta.url));
const [n,t]=new Uint32Array(bin.buffer,bin.byteOffset,2);
const mean=new Float32Array(bin.buffer,bin.byteOffset+16,3*n);
const triangles=new Uint32Array(bin.buffer,mean.byteOffset+mean.byteLength,t*3);
const core=centralVertices(new Uint8Array(chart.buffer,chart.byteOffset,n*4),
  new Float32Array(chart.buffer,chart.byteOffset+n*4,n*4));
const reference=surfaceMetrics(mean,triangles,core);
const zero=new Float32Array(n*3);
const s=reference.bends(zero,zero).summary;
assert.equal(s.edges,17430);
assert.equal(s.changeDeg,0);
assert.ok(s.keptDeg>0);
console.log('Surface tests passed for the hinge, grid and',s.edges,'central edges.');
