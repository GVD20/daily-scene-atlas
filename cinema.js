/* Camera schema and continuous hybrid projection for authored, live 3D tours. */
import * as T from './vendor/engine.js';

const clamp=(v,a,b)=>Math.min(Math.max(v,a),b);
const rad=Math.PI/180, mix=(a,b,t)=>a+(b-a)*t;
const logMix=(a,b,t)=>Math.exp(mix(Math.log(a),Math.log(b),t));
export const ease=t=>t*t*t*(t*(t*6-15)+10);
const fit=(original,view,constrain=1)=>Math.pow(Math.max(1,original/view),constrain);
const period=(t,n)=>((t%n)+n)%n;
const xyz=new T.Vector3(), q1=new T.Quaternion(), q2=new T.Quaternion();

// For depth d, w=1-perspective+perspective*d/focus. This gives true parallel
// projection at 0 and an exact pinhole at 1, without a lens/camera-type cut.
// Project the nearest/farthest world planes to -1/+1 for correct depth testing.
export function projectFilm(camera,p){
  const {near,far,aspect}=camera;
  const h=p.height,w=h*aspect,k=p.perspective/p.focus,b=1-p.perspective;
  const wn=b+k*near,wf=b+k*far;
  const a=(wf+wn)/(far-near), z=-wn-a*near;
  const sx=p.shiftX??0,sy=p.shiftY??0;
  camera.projectionMatrix.set(
    1/w,0,-sx*k,sx*b,
    0,1/h,-sy*k,sy*b,
    0,0,-a,z,
    0,0,-k,b);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  // The lens is also read by the control-policy code for screen-space drag.
  camera.fov=2*Math.atan(h/p.focus)/rad;
  camera.updateMatrixWorld(true);
}

export function filmPose(){
  return {position:new T.Vector3(),quaternion:new T.Quaternion(),perspective:1,
    height:1,focus:1,shiftX:0,shiftY:0};
}
export function copyFilm(out,p){
  out.position.copy(p.position);out.quaternion.copy(p.quaternion);
  out.perspective=p.perspective;out.height=p.height;out.focus=p.focus;
  out.shiftX=p.shiftX;out.shiftY=p.shiftY;
  return out;
}
export function setFilmCamera(camera,p){
  camera.position.copy(p.position);camera.quaternion.copy(p.quaternion);
  projectFilm(camera,p);
}
export function cameraFilmPose(camera,focus,out=filmPose()){
  out.position.copy(camera.position);out.quaternion.copy(camera.quaternion);
  out.perspective=1;out.focus=focus;out.height=focus*Math.tan(camera.fov*rad/2);
  out.shiftX=0;out.shiftY=0;
  return out;
}
export function blendFilm(out,a,b,t){
  out.position.lerpVectors(a.position,b.position,t);
  out.quaternion.slerpQuaternions(a.quaternion,b.quaternion,t);
  out.perspective=mix(a.perspective,b.perspective,t);
  out.height=logMix(a.height,b.height,t);
  out.focus=logMix(a.focus,b.focus,t);
  out.shiftX=mix(a.shiftX,b.shiftX,t);out.shiftY=mix(a.shiftY,b.shiftY,t);
  return out;
}

function hermite(a,b,c,d,t){
  // Monotone tangents prevent an overshoot at a sampled apex/ground clearance.
  const m=b-a,n=c-b,o=d-c;
  const tangent=(i,j)=>i*j<=0?0:2*i*j/(i+j);
  const t2=t*t,t3=t2*t;
  return (2*t3-3*t2+1)*b+(t3-2*t2+t)*tangent(m,n)+(-2*t3+3*t2)*c+(t3-t2)*tangent(n,o);
}
function timeEase(t,end,pad=.34){
  pad=Math.min(pad,end/3);
  // Match zero velocity at each turnaround and normal sample speed in between.
  if(t<pad){const s=clamp(t/pad,0,1);return pad*s*s*(2-s)}
  if(t>end-pad)return end-timeEase(end-t,end,pad);
  return t;
}

export function createFilm(data){
  const {cover,fpv}=data,frames=fpv.frames, count=frames.length;
  const seconds=(count-1)/fpv.fps, transit=data.transitionSeconds??4.8, hold=data.holdSeconds??1.6;
  const duration=hold+2*(transit+seconds);
  const coverReference=cover.aspect??.73,fpvReference=fpv.aspect??1.7778;
  const orthoHeight=cover.orthoHeight??cover.orthoScale;
  const coverFocus=cover.focusDistance??Math.max(100,orthoHeight);
  const entryFocus=fpv.focusDistance??84;
  const a=filmPose(),b=filmPose();
  function getCover(aspect,out){
    out.position.fromArray(cover.position);out.quaternion.fromArray(cover.quaternion).normalize();
    out.perspective=0;out.focus=coverFocus;
    out.height=.5*orthoHeight*Math.min(1.34,fit(coverReference,aspect,.38));
    [out.shiftX,out.shiftY]=cover.shift??cover.lensShift??[0,0];
    return out;
  }
  function getPath(t,aspect,out){
    const f=clamp(t*fpv.fps,0,count-1),i=Math.min(Math.floor(f),count-2),u=f-i;
    const p0=frames[Math.max(0,i-1)],p1=frames[i],p2=frames[i+1],p3=frames[Math.min(count-1,i+2)];
    xyz.set(hermite(p0[0],p1[0],p2[0],p3[0],u),hermite(p0[1],p1[1],p2[1],p3[1],u),hermite(p0[2],p1[2],p2[2],p3[2],u));
    out.position.copy(xyz);
    q1.fromArray(p1,3).normalize();q2.fromArray(p2,3).normalize();
    out.quaternion.slerpQuaternions(q1,q2,u);
    out.perspective=1;out.focus=entryFocus;
    const tangent=Math.tan(mix(p1[7],p2[7],u)*rad/2)*fit(fpvReference,aspect,.45);
    out.height=entryFocus*Math.min(tangent,Math.tan(110*rad/2));
    const shift=fpv.shift??fpv.lensShift??[0,0];
    out.shiftX=mix(p1[8]??shift[0],p2[8]??shift[0],u);
    out.shiftY=mix(p1[9]??shift[1],p2[9]??shift[1],u);
    return out;
  }
  function sample(time,aspect,out=filmPose()){
    const t=period(time,duration)-hold;
    if(t<=0)return getCover(aspect,out);
    const half=transit+seconds,s=t<=half?t:2*half-t;
    if(s>=transit)return getPath(timeEase(s-transit,seconds),aspect,out);
    getCover(aspect,a);getPath(0,aspect,b);
    const e=ease(clamp(s/transit,0,1));
    blendFilm(out,a,b,e);
    // Optional authored fly-in guide prevents a straight dolly through roofs.
    // A cubic positional rise goes to zero WITH zero derivative at both ends.
    if(data.approachOffset)out.position.addScaledVector(xyz.fromArray(data.approachOffset),16*e*e*(1-e)*(1-e));
    return out;
  }
  return {sample,getCover,getPath,transit,hold,fpvSeconds:seconds,duration};
}

// Input directions and asset geometry are specified in metres (Three Y-up).
export function trafficLane(loop){
  const points=loop.points.map(p=>new T.Vector3(...p));
  const closed=loop.closed!==false;
  const count=points.length-(closed?0:1),starts=[0];
  for(let i=0;i<count;i++)starts.push(starts[i]+points[i].distanceTo(points[(i+1)%points.length]));
  const length=starts[count];
  function at(time,offset,position,tangent){
    const u=period(time*loop.speed+offset,length);
    let i=0,j=count;
    while(j-i>1){const mid=(i+j)>>1;if(starts[mid]<=u)i=mid;else j=mid}
    const a=points[i],b=points[(i+1)%points.length];
    tangent.subVectors(b,a).normalize();
    position.lerpVectors(a,b,(u-starts[i])/Math.max(.0001,starts[i+1]-starts[i]));
    // Hide open routes behind the last/first segments instead of teleporting.
    return closed?1:Math.min(1,u/8,(length-u)/8);
  }
  return {at,length};
}
