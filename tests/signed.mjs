import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalStudy} from '../web/signed.js';

// A triangulated planar patch with +Z normals. Moving the whole surface
// changes its position but must not produce a local bump.
const points=[],triangles=[];
for(let y=0;y<7;y++)for(let x=0;x<7;x++){
  const i=y*7+x;
  points.push(x,y,0);
  if(x<6&&y<6)triangles.push(i,i+1,i+7,i+7,i+1,i+8);
}
const flat=normalStudy(points,triangles);
const translated=points.map((v,i)=>[2,3,4][i%3]);
const effect=translated.slice();
effect[24*3+2]-=.25;
let p=flat.measure(24,translated,effect);
assert.deepEqual(p.outward,[0,0,1]);
assert.equal(p.meanNormalMM,4);
assert.equal(p.meanLocalMM,0);
assert.equal(p.featureNormalMM,3.75);
assert.equal(p.featureLocalMM,-.25);
assert.equal(flat.map(effect,true).values[24],-.25);
effect[24*3+2]+=.5;
assert.equal(flat.measure(24,translated,effect).featureLocalMM,.25);
assert.equal(flat.measure(0,translated,effect).featureLocalMM,null);
assert.equal(normalStudy(points,triangles.concat(triangles.slice(0,3))).measure(1,translated,effect).outward,null);

// Check the orientation of each exported shape and its exceptional edges.
const raw=readFileSync(new URL('../web/assets/whole-heart.bin',import.meta.url));
const [n,t,d]=new Uint32Array(raw.buffer,raw.byteOffset,3);
const mean=new Float32Array(raw.buffer,raw.byteOffset+16,3*n);
const faces=new Uint32Array(raw.buffer,mean.byteOffset+mean.byteLength,t*3);
const labels=new Uint8Array(raw.buffer,faces.byteOffset+faces.byteLength+4*d+6*n*d,n);
const vol=Array(11).fill(0);
for(let i=0;i<faces.length;i+=3){
  const [a,b,c]=[0,1,2].map(k=>3*faces[i+k]);
  for(let j=0;j<3;j++){
    const x=(j+1)%3,y=(j+2)%3;
    vol[labels[faces[i]]]+=mean[a+j]*(mean[b+x]*mean[c+y]-mean[b+y]*mean[c+x]);
  }
}
assert.ok(vol.every(v=>v>0));
const real=normalStudy(mean,faces);
const zeros=new Float32Array(3*n);
const frame=real.map(zeros,true);
assert.equal(frame.limit,0);
// 16 open rim vertices, two on a non-manifold edge, three without a normal.
const undefinedVertices=Array.from(frame.values.keys()).filter(i=>Number.isNaN(frame.values[i]));
assert.deepEqual(undefinedVertices,[7453,7480,7496,10012,10013,11448,11452,11457,11465,
  11472,11473,11494,11504,11508,11524,11536,11545,11546,11549,11556,11566]);
console.log('Normal orientation, local offsets, boundaries and translations verified.');
