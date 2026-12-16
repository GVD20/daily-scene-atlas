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
  orbit:['环绕主体','电脑：拖动绕主体旋转，滚轮缩放。W/S 调距离，A/D 左右环绕，Q/E 调高低。','手机：单指环绕，双指旋转或捏合。视线一直对准主体，不可平移。'],
  map:['自由探索','电脑：拖动环顾，滚轮前后移动。Shift 拖动可平移，WASD 移动，Q/E 升降。','手机：单指平移，双指围绕指间的表面旋转或缩放。'],
  look:['限角观赏','电脑：拖动环顾；方向键也可调整视线。','手机：单指环顾。机位固定，视角只在指定范围内变化。']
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
