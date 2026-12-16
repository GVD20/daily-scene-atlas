import * as T from './vendor/engine.js';
import { applyLighting } from './lighting.js';
import { cameraPolicy,clamp } from './camera-policy.js';

export async function start(item,dir,showHelp){
  const $=id=>document.getElementById(id), stage=$('stage'),canvas=$('world');
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  // Keep CPU-only WebGL implementations usable without penalising real GPUs.
  const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');
  const software=info&&/SwiftShader|llvmpipe|softpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(82,1,.06,240);
  const spec=item.camera,keys=spec.keys,policy=cameraPolicy(spec),kind=policy.mode;
  stage.dataset.camera=kind;
  canvas.setAttribute('aria-label',policy.help.join('。'));
  $('tips').onclick=()=>showHelp(policy.help);
  $('step-controls').hidden=kind!=='walk';
  const path=new T.CatmullRomCurve3(keys.map(([x,y,z])=>new T.Vector3(x,y,z)),true,'catmullrom',.42);
  const angles=kind==='orbit'?null:new T.CatmullRomCurve3(keys.map(a=>new T.Vector3(a[3],a[4],0)),true,'catmullrom',.42);
  const rad=Math.PI/180;
  let phase=0,yaw=0,pitch=0,changed=true,visible=true,running=true,paused=false,transition=null;
  const reduced=matchMedia('(prefers-reduced-motion:reduce)');
  const down=new Set(), fingers=new Map();
  const pointer=new T.Vector2(), picker=new T.Raycaster();
  let mouse=null,gesture=null,touchDirty=false;
  function resize(){
    const w=stage.clientWidth,h=stage.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.65,Math.sqrt((software?560000:1900000)/(w*h))));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.fov=w<h?spec.mobileFov:spec.fov;
    camera.updateProjectionMatrix();
    changed=true;
  }
  resize();
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(entries=>visible=entries[0].isIntersecting).observe(stage);
  function showMode(manual=false){
    stage.classList.toggle('manual',manual);
    $('mode').textContent=paused?manual?policy.help[0]:'已暂停':'自动漫游';
    $('toggle').setAttribute('aria-label',paused?'继续漫游':'暂停漫游');
    $('toggle').querySelector('use').setAttribute('href',paused?'#play':'#pause');
  }
  function pause(manual=false){
    paused=true;transition=null;
    showMode(manual);
  }
  function sample(u){
    const a=angles?.getPoint(u);
    const out=policy.constrain(path.getPoint(u).toArray(),(a?.x??0)*rad,(a?.y??0)*rad);
    return {position:new T.Vector3(...out.pos),yaw:out.yaw,pitch:out.pitch};
  }
  function follow(u){
    const point=sample(u);
    camera.position.copy(point.position);yaw=point.yaw;pitch=point.pitch;
  }
  function resume(reset=false){
    if(reset)phase=0;
    const target=sample(phase);
    if(!reduced.matches)transition={
      position:camera.position.clone(),time:0,
      yaw:target.yaw+Math.atan2(Math.sin(yaw-target.yaw),Math.cos(yaw-target.yaw)),pitch
    };
    else follow(phase);
    paused=false;showMode();changed=true;
  }
  function pose(next){
    camera.position.fromArray(next.pos);yaw=next.yaw;pitch=next.pitch;changed=true;
  }
  function bound(){
    pose(policy.constrain(camera.position.toArray(),yaw,pitch));
  }
  function move(side,fwd,rise){
    if(kind==='look')return;
    if(kind==='orbit'){
      pose(policy.orbit(yaw+side*.1,pitch+rise*.1,policy.orbitDistance(camera.position.toArray())-fwd));
      return;
    }
    camera.position.x+=side*Math.cos(yaw)+fwd*Math.sin(yaw);
    camera.position.z+=side*Math.sin(yaw)-fwd*Math.cos(yaw);
    if(kind==='map')camera.position.y+=rise;
    bound();
  }
  function drag(fromYaw,fromPitch,dist,dx,dy){
    const f=2.2/canvas.clientHeight;
    if(kind==='orbit')pose(policy.orbit(fromYaw-dx*f,fromPitch-dy*f,dist));
    else{ yaw=fromYaw-dx*f;pitch=fromPitch+dy*f;bound() }
  }
  follow(0);if(reduced.matches)pause();else showMode();
  reduced.addEventListener('change',()=>{if(reduced.matches)pause()});
  const loader=new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder);
  const {scene:model}=await loader.loadAsync(dir+item.model,e=>{
    if(e.total)$('status').textContent='正在载入 '+Math.round(e.loaded/e.total*100)+'%';
  });
  $('status').textContent='准备场景…';
  await applyLighting(scene,model,item,software,dir,renderer);
  scene.add(model);
  function draw(){
    camera.rotation.set(pitch,-yaw,0,'YXZ');
    renderer.render(scene,camera);
    changed=false;
  }
  let badProgram=false;
  renderer.debug.onShaderError=(gl,p,v,f)=>{
    badProgram=true;
    console.error(gl.getShaderInfoLog(v),gl.getShaderInfoLog(f),gl.getProgramInfoLog(p));
  };
  draw();
  if(badProgram)throw new Error('WebGL shader failed');
  stage.classList.add('ready');
  $('controls').hidden=false;$('status').hidden=true;
  $('toggle').onclick=()=>paused?resume():pause();
  $('step-fwd').onclick=()=>{pause(true);move(0,.7*policy.speed,0)};
  $('step-back').onclick=()=>{pause(true);move(0,-.7*policy.speed,0)};
  $('reset').onclick=()=>{
    if(reduced.matches){phase=0;follow(0);pause();changed=true}
    else resume(true);
  };
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();running=false;
    stage.classList.remove('ready','manual');
    $('controls').hidden=true;$('status').hidden=false;$('status').textContent='3D 暂停 · 静帧预览';
    canvas.style.touchAction='auto';
  });
  canvas.addEventListener('webglcontextrestored',()=>location.reload());
  function syncCamera(){
    camera.rotation.set(pitch,-yaw,0,'YXZ');
    camera.updateMatrixWorld(true);
  }
  function ndc(x,y){
    const r=canvas.getBoundingClientRect();
    return pointer.set(2*(x-r.left)/r.width-1,1-2*(y-r.top)/r.height);
  }
  function direction(x,y){
    const p=ndc(x,y);
    return new T.Vector3(p.x,p.y,.5).unproject(camera).sub(camera.position).normalize();
  }
  function touchState(){
    const [a,b]=fingers.values();
    if(!b)return {x:a.x,y:a.y,n:1,span:1,angle:0};
    const dx=b.x-a.x,dy=b.y-a.y;
    return {x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,n:2,span:Math.max(10,Math.hypot(dx,dy)),angle:Math.atan2(dy,dx)};
  }
  function beginGesture(){
    if(!fingers.size){gesture=null;return}
    syncCamera();
    const start=touchState(),pos=camera.position.clone();
    gesture={...start,pos,yaw,pitch};
    if(kind==='orbit')gesture.distance=policy.orbitDistance(pos.toArray());
    if(kind!=='map')return;
    const limit=spec.anchorFar??40,near=spec.anchorNear??1,defaultDepth=spec.anchorDepth??11;
    const id=ndc(start.x,start.y);
    picker.setFromCamera(id,camera);
    picker.near=near;picker.far=limit;
    const hit=picker.intersectObject(model,true)[0];
    const anchor=hit?.point.clone()||picker.ray.at(defaultDepth,new T.Vector3());
    Object.assign(gesture,{anchor,distance:pos.distanceTo(anchor),near,limit});
  }
  function updateTouch(){
    if(!gesture||!fingers.size)return;
    const cur=touchState(),start=gesture;
    if(cur.n!==start.n)return;
    const dx=cur.x-start.x,dy=cur.y-start.y;
    const scale=cur.n===2?cur.span/start.span:1;
    const angle=cur.n===2?Math.atan2(Math.sin(cur.angle-start.angle),Math.cos(cur.angle-start.angle)):0;
    if(!(Math.hypot(dx,dy)>1 || Math.abs(scale-1)>.006 || Math.abs(angle)>.008))return;
    if(kind==='look'&&cur.n===2)return;
    pause(true);
    if(kind==='orbit'){
      if(cur.n===2)pose(policy.orbit(start.yaw+angle,start.pitch,start.distance/scale));
      else drag(start.yaw,start.pitch,start.distance,dx,dy);
      return;
    }
    if(kind!=='map'){
      if(cur.n===1)drag(start.yaw,start.pitch,0,dx,dy);
      else{
        camera.position.copy(start.pos);
        move(0,-dy*14*policy.speed/canvas.clientHeight,0);
      }
      return;
    }
    // Rotate about the world-up axis around the point under the fingers,
    // not the centre of the screen. Recompute the ray toward the *moving*
    // centroid after changing the camera direction.
    yaw=start.yaw+angle;
    syncCamera();
    const d=clamp(start.distance/scale,start.near,start.limit);
    const ray=direction(cur.x,cur.y);
    camera.position.copy(start.anchor).addScaledVector(ray,-d);
    bound();
  }
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
    canvas.focus({preventScroll:true});
    canvas.classList.remove('keyboard-focus');
    canvas.setPointerCapture(e.pointerId);
    const p={x:e.clientX,y:e.clientY,id:e.pointerId};
    if(e.pointerType==='touch'){
      if(fingers.size===2)return;
      if(touchDirty)updateTouch();
      fingers.set(e.pointerId,p);
      // A changed finger count starts a fresh gesture at the current view.
      // Respect any last unrendered move only before (not after) changing it.
      touchDirty=false;beginGesture();
    }else mouse=p;
  };
  const finish=e=>{
    if(fingers.has(e.pointerId)){
      if(touchDirty)updateTouch();
      touchDirty=false;fingers.delete(e.pointerId);beginGesture();
    }
    if(mouse?.id===e.pointerId)mouse=null;
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=finish;
  canvas.onpointermove=e=>{
    const x=e.clientX,y=e.clientY;
    if(e.pointerType==='touch'){
      if(!fingers.has(e.pointerId))return;
      fingers.set(e.pointerId,{x,y,id:e.pointerId});
      touchDirty=true;return;
    }
    if(mouse?.id!==e.pointerId)return;
    const dx=x-mouse.x,dy=y-mouse.y;
    if(!(dx||dy))return;
    const alternate=e.shiftKey||e.buttons===2;
    if(alternate&&kind!=='map'&&kind!=='walk'){mouse.x=x;mouse.y=y;return}
    pause(true);
    const scale=policy.speed/canvas.clientHeight;
    if(alternate){
      if(kind==='map')move(-dx*scale*12,0,dy*scale*12);
      else move(-dx*scale*12,-dy*scale*12,0);
    }else drag(yaw,pitch,kind==='orbit'?policy.orbitDistance(camera.position.toArray()):0,dx,dy);
    mouse.x=x;mouse.y=y;
  };
  canvas.addEventListener('wheel',e=>{
    if(e.ctrlKey||kind==='look')return;
    e.preventDefault();pause(true);
    move(0,-clamp(e.deltaY*(e.deltaMode?26:1)*.012,-3,3)*policy.speed,0);
  },{passive:false});
  const codes=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
  window.addEventListener('keydown',e=>{
    if(!visible||document.activeElement!==canvas||$('dialog').open||e.ctrlKey||e.altKey||e.metaKey||!codes.includes(e.code))return;
    if(kind==='walk'&&['KeyQ','KeyE'].includes(e.code))return;
    e.preventDefault();pause(true);down.add(e.code);
  });
  window.addEventListener('keyup',e=>down.delete(e.code));
  canvas.addEventListener('blur',()=>down.clear());
  window.addEventListener('blur',()=>{down.clear();fingers.clear();gesture=null;mouse=null});
  window.addEventListener('keydown',e=>{if(e.key==='Tab')canvas.classList.add('keyboard-focus')});
  const key=(...names)=>Number(names.some(k=>down.has(k)));
  let last=performance.now();
  function tick(now){
    if(!running)return;
    requestAnimationFrame(tick);
    const dt=Math.min(.08,(now-last)/1000);last=now;
    if(!visible||document.hidden||$('dialog').open)return;
    if(!paused){
      if(transition){
        transition.time+=dt;
        const a=clamp(transition.time/1.4,0,1),t=a*a*(3-2*a),end=sample(phase);
        camera.position.lerpVectors(transition.position,end.position,t);
        yaw=transition.yaw+(end.yaw-transition.yaw)*t;
        pitch=transition.pitch+(end.pitch-transition.pitch)*t;
        if(a>=1)transition=null;
      }else{
        phase=(phase+dt/spec.duration)%1;follow(phase);
      }
      bound();
    }
    if(touchDirty){updateTouch();touchDirty=false}
    if(down.size){
      const s=dt*5*policy.speed;
      const side=key('KeyD','ArrowRight')-key('KeyA','ArrowLeft');
      const ahead=key('KeyW','ArrowUp')-key('KeyS','ArrowDown');
      if(kind==='look'){yaw+=side*dt;pitch+=ahead*dt;bound()}
      else move(s*side,s*ahead,s*(key('KeyE')-key('KeyQ')));
    }
    if(changed)draw();
  }
  requestAnimationFrame(tick);
}
