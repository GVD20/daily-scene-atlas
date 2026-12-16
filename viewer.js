import * as T from './vendor/engine.js';
import { applyLighting } from './lighting.js';

export async function start(item,dir){
  const $=id=>document.getElementById(id), stage=$('stage'),canvas=$('world');
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  // Keep CPU-only WebGL implementations usable without penalising real GPUs.
  const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');
  const software=info&&/SwiftShader|llvmpipe|softpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(82,1,.06,240);
  const spec=item.camera,keys=spec.keys;
  const path=new T.CatmullRomCurve3(keys.map(([x,y,z])=>new T.Vector3(x,y,z)),true,'catmullrom',.42);
  const angles=new T.CatmullRomCurve3(keys.map(a=>new T.Vector3(a[3],a[4],0)),true,'catmullrom',.42);
  const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
  const rad=Math.PI/180;
  let phase=0,yaw=0,pitch=0,changed=true,visible=true,running=true,paused=false,transition=null;
  const reduced=matchMedia('(prefers-reduced-motion:reduce)');
  const down=new Set(), touches=new Map();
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
    $('mode').textContent=paused?manual?'自由漫游':'已暂停':'自动漫游';
    $('toggle').setAttribute('aria-label',paused?'继续漫游':'暂停漫游');
    $('toggle').querySelector('use').setAttribute('href',paused?'#play':'#pause');
  }
  function pause(manual=false){
    paused=true;transition=null;
    showMode(manual);
  }
  function sample(u){
    const a=angles.getPoint(u);
    return {position:path.getPoint(u),yaw:a.x*rad,pitch:a.y*rad};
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
  function bound(){
    const {radius,height,box,center=[0,0]}=spec.bounds;
    const p=camera.position;
    if(radius){
      const x=p.x-center[0],z=p.z-center[1],d=Math.hypot(x,z);
      if(d>radius){p.x=center[0]+x*radius/d;p.z=center[1]+z*radius/d}
    }
    if(box){p.x=clamp(p.x,box[0],box[1]);p.z=clamp(p.z,box[2],box[3])}
    p.y=clamp(p.y,...height);
    pitch=clamp(pitch,-1.545,1.545);
    changed=true;
  }
  function move(side,fwd,rise){
    camera.position.x+=side*Math.cos(yaw)+fwd*Math.sin(yaw);
    camera.position.z+=side*Math.sin(yaw)-fwd*Math.cos(yaw);
    camera.position.y+=rise;
    bound();
  }
  follow(0);if(reduced.matches)pause();else showMode();
  reduced.addEventListener('change',()=>{if(reduced.matches)pause()});
  const loader=new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder);
  const {scene:model}=await loader.loadAsync(dir+item.model,e=>{
    if(e.total)$('status').textContent='正在载入 '+Math.round(e.loaded/e.total*100)+'%';
  });
  applyLighting(scene,model,item,software);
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
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
    canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>touches.delete(e.pointerId);
  canvas.onpointermove=e=>{
    const prev=touches.get(e.pointerId);
    if(!prev)return;
    const x=e.clientX,y=e.clientY,dx=x-prev.x,dy=y-prev.y;
    if(!(dx||dy))return;
    pause(true);
    const scale=(spec.speed??1)/canvas.clientHeight;
    if(touches.size>1){
      const q=Array.from(touches.values()).find(t=>t!==prev);
      const dz=Math.hypot(x-q.x,y-q.y)-Math.hypot(prev.x-q.x,prev.y-q.y);
      move(-dx*scale*6,dz*scale*22,dy*scale*6);
    }else if(e.shiftKey||e.buttons===2)move(-dx*scale*12,0,dy*scale*12);
    else{
      yaw-=dx*2.2/canvas.clientHeight;
      pitch+=dy*2.2/canvas.clientHeight;
      bound();
    }
    prev.x=x;prev.y=y;
  };
  canvas.addEventListener('wheel',e=>{
    if(e.ctrlKey)return;
    e.preventDefault();pause(true);
    move(0,-clamp(e.deltaY*(e.deltaMode?26:1)*.012,-3,3)*(spec.speed??1),0);
  },{passive:false});
  const codes=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
  window.addEventListener('keydown',e=>{
    if(!visible||$('dialog').open||e.ctrlKey||e.altKey||e.metaKey||!codes.includes(e.code))return;
    e.preventDefault();pause(true);down.add(e.code);
  });
  window.addEventListener('keyup',e=>down.delete(e.code));
  window.addEventListener('blur',()=>{down.clear();touches.clear()});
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
    if(down.size){
      const s=dt*5*(spec.speed??1);
      move(s*(key('KeyD','ArrowRight')-key('KeyA','ArrowLeft')),s*(key('KeyW','ArrowUp')-key('KeyS','ArrowDown')),s*(key('KeyE')-key('KeyQ')));
    }
    if(changed)draw();
  }
  requestAnimationFrame(tick);
}
