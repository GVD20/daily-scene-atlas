import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cameraPolicy,grabOrbit,orbitScreenPoint } from '../camera-policy.js';
const rad=Math.PI/180;
const read=id=>JSON.parse(readFileSync(new URL('../scenes/'+id+'/scene.json',import.meta.url))).camera;
const walk=cameraPolicy(read('2026-12-15-pantheon'));
assert.equal(walk.mode,'walk');
const room=walk.constrain([36,-5,24],5,-2);
assert.equal(room.pos[1],1.68);
assert.ok(Math.abs(Math.hypot(room.pos[0],room.pos[2])-18.92)<1e-7);
assert.equal(room.pitch,-40*rad);
const obs=cameraPolicy(read('2026-12-15-cloud-sea-observatory'));
const clamped=obs.orbit(100*rad,-90*rad,2);
assert.ok(Math.abs(obs.orbitDistance(clamped.pos)-14)<1e-7);
assert.equal(clamped.yaw,67*rad);
assert.equal(clamped.pitch,-29*rad);
assert.ok(clamped.pos[1]>3);
const edge=obs.orbit(9,10,60);
assert.ok(Math.abs(obs.orbitDistance(edge.pos)-45)<1e-7);
assert.equal(edge.yaw,67*rad); // no opposite-edge snap when input runs past 180º
assert.equal(edge.pitch,-4*rad);
const aim=obs.constrain(clamped.pos,0,0);
assert.ok(Math.abs(aim.yaw-clamped.yaw)<1e-7&&Math.abs(aim.pitch-clamped.pitch)<1e-7);
const fallback=cameraPolicy({keys:[[3,4,5,0,0]],controls:{mode:'look',yaw:[-12,20],pitch:[-5,18]}});
assert.deepEqual(fallback.constrain([25,2555,43],2,-2),{pos:[3,4,5],yaw:20*rad,pitch:-5*rad});
const map=cameraPolicy({keys:[[0,3,0,0,0]],controls:{mode:'map'},bounds:{box:[-3,3,-4,4],height:[1,6]}});
assert.deepEqual(map.constrain([12,-2,-10],3,.3),{pos:[3,1,-4],yaw:3,pitch:.3});
console.log('Camera policy tests: walk floor/radius, orbit target and sector, bounded look, map box.');

// Osaka's grab direction is determined by projected geometry on either side
// of the pivot, not by a common angular sign.
const osakaSpec=read('2026-12-16-osaka-shinsekai');
const osaka=cameraPolicy(osakaSpec);
const begin=osaka.constrain(osakaSpec.keys[0],0,0);
const radius=osaka.orbitDistance(begin.pos);
for(const landmark of [[-43,14,131],[-65,65,-142],[0,74,0]]){
 const screen=q=>orbitScreenPoint(landmark,osaka.target,q.yaw,q.pitch,radius,850,28);
 const a=screen(begin);
 for(const [dx,dy] of [[40,0],[-40,0],[0,40],[0,-40]]){
   const q=grabOrbit(osaka,landmark,begin.yaw,begin.pitch,radius,dx,dy,850,28);
   const b=screen(q);
   assert.ok(dx*(b[0]-a[0])+dy*(b[1]-a[1])>0,[landmark,dx,dy,a,b].join(' '));
 }
}
console.log('Osaka screen projection: right/left/up/down for near motorway, sky-side block, and tower.');
