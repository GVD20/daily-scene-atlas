// Positions are WebGL metres; limits in the scene manifest are in degrees.
const rad=Math.PI/180;
export const clamp=(n,min,max)=>Math.min(max,Math.max(n,min));
const azimuth=(angle,range,wrap)=>{
  if(!range)return angle;
  const [min,max]=range.map(x=>x*rad),middle=(min+max)/2;
  const close=wrap?middle+Math.atan2(Math.sin(angle-middle),Math.cos(angle-middle)):angle;
  return clamp(close,min,max);
};
const help={
  walk:['第一人称漫游','电脑：拖动环顾，滚轮或 WASD 行走。双脚留在同一层地面，不可飞行。','手机：单指环顾，双指上下滑动行走；也可以点脚步按钮前进或后退。'],
  orbit:['环绕主体','电脑：拖动绕主体旋转，滚轮缩放。W/S 调距离，A/D 左右环绕，Q/E 调高低。','手机：单指拖动画面，双指以指间位置为参考旋转和缩放。取景始终围绕主体，不可平移。'],
  map:['自由探索','电脑：拖动平移，滚轮在光标处缩放。Shift 拖动环顾，WASD 移动，Q/E 升降。','手机：单指平移，双指围绕指间的表面旋转或缩放。'],
  look:['限角观赏','电脑：拖动环顾，滚轮调整取景，方向键也可移动视线。','手机：单指环顾，双指以指间位置为参考缩放。机位固定，视角有界。']
};
export function cameraPolicy(spec){
  const cfg=spec.controls??{mode:'map'},mode=cfg.mode;
  if(!help[mode])throw new Error('Unknown camera policy: '+mode);
  const speed=cfg.speed??spec.speed??1;
  const pitch=degrees=>clamp(degrees,...(cfg.pitch??[-87.9,87.9]).map(x=>x*rad));
  const turn=(yaw,p,wrap=false)=>({yaw:azimuth(yaw,cfg.yaw,wrap),pitch:pitch(p)});
  const target=cfg.target??[0,0,0];
  const distance=cfg.distance??[1,100];
  const fixed=cfg.position??spec.keys[0].slice(0,3);
  function orbit(yaw,pitch,d,wrap=false){
    const a=turn(yaw,pitch,wrap),range=clamp(d,...distance);
    const flat=Math.cos(a.pitch)*range;
    return {...a,pos:[target[0]-Math.sin(a.yaw)*flat,target[1]-Math.sin(a.pitch)*range,target[2]+Math.cos(a.yaw)*flat]};
  }
  function boundVolume(pos){
    const [x,y,z]=pos;
    const {radius,height,box,center=[0,0]}=spec.bounds;
    let xx=x,zz=z;
    if(radius){
      const dx=x-center[0],dz=z-center[1],r=Math.hypot(dx,dz);
      if(r>radius){xx=center[0]+(dx*radius/r);zz=center[1]+(dz*radius/r)}
    }
    if(box){xx=clamp(xx,box[0],box[1]);zz=clamp(zz,box[2],box[3])}
    return [xx,clamp(y,...height),zz];
  }
  function constrain(pos,yaw,p){
    if(mode==='orbit'){
      const [x,y,z]=pos.map((v,i)=>v-target[i]),h=Math.hypot(x,z);
      if(h<1e-6&&Math.abs(y)<1e-6)return orbit(yaw,p,distance[0]);
      return orbit(Math.atan2(-x,z),-Math.atan2(y,h),Math.hypot(h,y),true);
    }
    return {...turn(yaw,p),pos:mode==='look'?fixed.slice():boundVolume(pos)};
  }
  return {mode,speed,help:help[mode],orbit,constrain,fixed,target,range:distance,
          orbitDistance:pos=>Math.hypot(...pos.map((v,i)=>v-target[i]))};
}

// A fixed-pivot orbit can move foreground and background landmarks in
// opposite screen directions. Project the actual grabbed point rather than
// defining an "invert" flag that only works for one depth.
export function orbitScreenPoint(point,target,yaw,pitch,radius,viewportHeight,fov){
  const [x,y,z]=point.map((a,i)=>a-target[i]);
  const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
  const radial=-sy*cp*x-sp*y+cy*cp*z;
  const depth=Math.max(.05,radius-radial);
  const focal=viewportHeight*.5/Math.tan(fov*rad*.5);
  return [focal*(cy*x+sy*z)/depth,-focal*(-sy*sp*x+cp*y+cy*sp*z)/depth];
}
export function grabOrbit(policy,point,yaw,pitch,radius,dx,dy,height,fov,projectLens){
  const epsilon=.0008;
  const project=(a,b)=>projectLens?projectLens(point,a,b,radius):orbitScreenPoint(point,policy.target,a,b,radius,height,fov);
  const from=project(yaw,pitch),a=project(yaw+epsilon,pitch),b=project(yaw,pitch+epsilon);
  const [ax,ay]=a.map((v,i)=>(v-from[i])/epsilon),[bx,by]=b.map((v,i)=>(v-from[i])/epsilon);
  // Damped least squares in screen space keeps grabs near the optical
  // pivot from spinning suddenly. Cap angular travel per input event.
  const regular=(height*.082)**2;
  const u=ax*ax+ay*ay+regular,v=ax*bx+ay*by,w=bx*bx+by*by+regular;
  const r=ax*dx+ay*dy,s=bx*dx+by*dy,det=u*w-v*v;
  const da=(w*r-v*s)/det,db=(u*s-v*r)/det;
  const cap=Math.min(.22,2.4*Math.hypot(dx,dy)/height);
  const gain=Math.min(1,cap/Math.max(.000001,Math.hypot(da,db)));
  for(const k of [1,.5,.25]){
    const pose=policy.orbit(yaw+da*gain*k,pitch+db*gain*k,radius);
    const out=project(pose.yaw,pose.pitch);
    const motion=(out[0]-from[0])*dx+(out[1]-from[1])*dy;
    if(motion>0)return pose;
  }
  return policy.orbit(yaw,pitch,radius);
}

// Preserve the object under the two fingers as far as a subject-locked
// orbit allows. A little screen-space residual keeps deliberate twist.
export function orbitPinch(policy,point,yaw,pitch,radius,nextRadius,twist,dx,dy,height,fov,projectLens){
  const project=(a,b,r)=>projectLens?projectLens(point,a,b,r):orbitScreenPoint(point,policy.target,a,b,r,height,fov);
  const before=project(yaw,pitch,radius);
  const view=policy.orbit(yaw+twist,pitch,nextRadius);
  const r=policy.orbitDistance(view.pos),after=project(view.yaw,view.pitch,r);
  const weight=twist ? .72 : 1;
  return grabOrbit(policy,point,view.yaw,view.pitch,r,(before[0]+dx-after[0])*weight,
    (before[1]+dy-after[1])*weight,height,fov,projectLens);
}
