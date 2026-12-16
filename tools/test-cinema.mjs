import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from '../vendor/engine.js';
import { createFilm, setFilmCamera, trafficLane } from '../cinema.js';

const rig={
  cover:{position:[-320,330,650],quaternion:[0,0,0,1],orthoHeight:420,aspect:.73},
  fpv:{fps:24,frames:Array.from({length:288},(_,i)=>[i*.31,20+Math.sin(i*.02),-i*.19,0,0,0,1,60+i*.023])},
};
const same=(a,b)=>{
  assert.ok(a.position.distanceTo(b.position)<1e-6);
  assert.ok(a.quaternion.angleTo(b.quaternion)<1e-6);
  for(const k of ['perspective','height','focus','shiftX','shiftY'])assert.ok(Math.abs(a[k]-b[k])<1e-6,k);
};
function test(rig){
  const film=createFilm(rig),{duration,hold,transit,fpvSeconds}=film;
  for(const aspect of [.462,1.7778,2.35]){
    same(film.sample(0,aspect),film.sample(duration,aspect));
    same(film.sample(.016,aspect),film.sample(0,aspect)); // held cover has no blur history seam
    same(film.sample(-.0001,aspect),film.sample(0,aspect));
    const first=film.sample(hold+transit,aspect),last=film.sample(hold+transit+fpvSeconds,aspect);
    same(first,film.getPath(0,aspect,film.sample(0,aspect)));
    same(last,film.getPath(fpvSeconds,aspect,film.sample(0,aspect)));
    for(let i=0;i<100;i++){
      const s=i*(duration-hold)/200;
      same(film.sample(hold+s,aspect),film.sample(duration-s,aspect));
    }
    // Left/right velocity at phase boundaries tends to zero (no cusp at reversal).
    for(const t of [hold,hold+transit,hold+transit+fpvSeconds,duration-transit]){
      const a=film.sample(t-1e-5,aspect),b=film.sample(t+1e-5,aspect);
      assert.ok(a.position.distanceTo(b.position)/2e-5<.08);
    }
    // Orthographic span is independent of depth; perspective span reduces with depth.
    const cam=new T.PerspectiveCamera(30,aspect,.12,3200),a=film.sample(0,aspect);
    setFilmCamera(cam,a);
    const local=(x,y,z)=>new T.Vector3(x,y,z).applyQuaternion(cam.quaternion).add(cam.position).project(cam);
    const near=local(4,9,-1),far=local(4,9,-100);
    assert.ok(Math.hypot(near.x-far.x,near.y-far.y)<1e-8);
    for(const t of [0,hold+.17,hold+transit*.5,hold+transit,hold+transit+fpvSeconds*.4]){
      setFilmCamera(cam,film.sample(t,aspect));
      assert.ok(Math.abs(local(0,0,-cam.near).z+1)<2e-9);
      assert.ok(Math.abs(local(0,0,-cam.far).z-1)<2e-9);
      const v=new T.Vector3(.2,.5,-7).applyQuaternion(cam.quaternion).add(cam.position);
      assert.ok(v.clone().project(cam).unproject(cam).distanceTo(v)<1e-8);
    }
  }
}
test(rig);
const lane=trafficLane({points:[[0,2,0],[10,2,0],[10,3,10]],closed:false,speed:10});
const p=new T.Vector3(),v=new T.Vector3();
assert.ok(lane.at(.52,0,p,v)>0&&p.x>5&&p.y===2&&v.x===1);
lane.at(1.6,0,p,v);assert.ok(p.x===10&&p.y>2&&p.z>5&&v.z>.95);
assert.equal(lane.at(0,0,p,v),0);
const folder='../scenes/2026-12-16-osaka-shinsekai/';
const manifest=JSON.parse(readFileSync(new URL(folder+'scene.json',import.meta.url)));
if(manifest.cinema)test(JSON.parse(readFileSync(new URL(folder+manifest.cinema,import.meta.url))));
console.log('Cinema: orthographic / perspective depth, reversible cover, FPV samples, phase continuity, road motion.');
