import * as T from './vendor/engine.js';
import { applyLighting } from './lighting.js';
import { cameraPolicy,clamp,grabOrbit } from './camera-policy.js';

export async function start(item,dir,showHelp){
  const $=id=>document.getElementById(id), stage=$('stage'),canvas=$('world'),release=$('release3d');
  let controlling=false,tap=null;
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  // Keep CPU-only WebGL implementations usable without penalising real GPUs.
  const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');
  const software=info&&/SwiftShader|llvmpipe|softpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  const bar=item.lighting==='floating-bar';
  if(bar)stage.classList.add('bar-stage');
  const mobile=matchMedia('(pointer:coarse)').matches||Math.min(screen.width,screen.height)<580;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(82,1,item.camera.near??.06,item.camera.far??240);
  let cinema,data,osakaLive,film,filmPose,filmTarget,blurCamera,blurPose,blurPass,street=null;
  let manualCinema=null,aerialIntro=null,environmentTime=0,lowQuality=false;
  if(item.cinema){
    $('status').textContent='准备飞行路线…';
    const [route,geometry,lighting]=await Promise.all([
      fetch(dir+item.cinema).then(r=>{if(!r.ok)throw new Error('Cinema route unavailable');return r.json()}),
      import('./cinema.js'),import('./osaka-live.js'),
    ]);
    data=route;cinema=geometry;osakaLive=lighting;
    film=cinema.createFilm(data);filmPose=cinema.filmPose();filmTarget=cinema.filmPose();
    camera.near=data.fpv.near??camera.near;
    blurPose=cinema.filmPose();
    blurCamera=new T.PerspectiveCamera(50,1,camera.near,camera.far);
    if(!software){
      try{
        const {createCinemaPass}=await import('./cinema-pass.js');
        blurPass=createCinemaPass(renderer,mobile,data.lighting);
      }catch(e){console.warn('Osaka postprocessing unavailable; keeping live rendering.',e)}
    }
    stage.dataset.tour='film';
  }
  let spec,policy,kind,orbitGrab,path,angles,interior=false;
  function rig(next){
    spec=next;policy=cameraPolicy(spec);kind=policy.mode;
    orbitGrab=kind==='orbit'&&spec.controls?.orbitDrag==='grab';
    stage.dataset.camera=kind;
    $('step-controls').hidden=kind!=='walk';
    path=new T.CatmullRomCurve3(spec.keys.map(([x,y,z])=>new T.Vector3(x,y,z)),true,'catmullrom',.42);
    angles=kind==='orbit'?null:new T.CatmullRomCurve3(spec.keys.map(a=>new T.Vector3(a[3],a[4],0)),true,'catmullrom',.42);
  }
  rig(item.camera);
  const previewLabel='三维预览。点击画面或按 Enter、空格进入操控。未进入时可正常滚动页面。';
  canvas.setAttribute('aria-label',previewLabel);
  const streetHelp=['街道视角','按住拖动环顾，滚轮调整视野；不会离开当前机位。','单指环顾，双指捏合缩放；点播放回到飞行路线。'];
  const help=()=>street?streetHelp:bar?
    [policy.help[0],policy.help[1]+(interior?' 门形图标返回甲板。':' 门形图标可切到吧台内。'),policy.help[2]]:
    policy.help;
  $('tips').onclick=()=>showHelp(help());
  const rad=Math.PI/180;
  let phase=0,yaw=0,pitch=0,changed=true,visible=true,running=true,paused=false,transition=null;
  const reduced=matchMedia('(prefers-reduced-motion:reduce)');
  const down=new Set(), fingers=new Map();
  const pointer=new T.Vector2(),picker=new T.Raycaster();
  const streetTurn=new T.Quaternion(),streetEuler=new T.Euler(0,0,0,'YXZ');
  let mouse=null,gesture=null,touchDirty=false;
  function resize(){
    const w=Math.max(1,stage.clientWidth),h=Math.max(1,stage.clientHeight);
    const budget=film?(software?390000:mobile?830000:1790000)*(lowQuality ? .56 : 1):
      bar?(software?420000:mobile?920000:1750000):software?560000:1900000;
    renderer.setPixelRatio(Math.min(devicePixelRatio,(film||bar)&&mobile?1.28:1.65,Math.sqrt(budget/(w*h))));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    if(blurCamera)blurCamera.aspect=camera.aspect;
    camera.fov=w<h?spec.mobileFov:spec.fov;
    camera.updateProjectionMatrix();
    changed=true;
  }
  resize();
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    if(entry.intersectionRatio<.32&&controlling)setControl(false);
  },{threshold:[0,.32]}).observe(stage);
  function showMode(manual=false){
    stage.classList.toggle('manual',manual);
    const mode=paused?manual?help()[0]:'已暂停':film?'自动飞行':'自动漫游';
    if($('mode').textContent!==mode)$('mode').textContent=mode;
    $('toggle').setAttribute('aria-label',(paused?'继续':'暂停')+(film?'飞行':'漫游'));
    $('toggle').querySelector('use').setAttribute('href',paused?'#play':'#pause');
  }
  function pause(manual=false){
    paused=true;transition=null;
    if(film)changed=true;
    showMode(manual);
  }
  function setControl(next,focusExit=false,keyboard=false){
    if(controlling===next)return;
    controlling=next;
    stage.classList.toggle('controlling',next);
    tap=null;
    release.hidden=!next;
    canvas.title=next?'拖动改变视角，按 Esc 退出操控':'点击画面即可操控';
    if(next&&film)enterCinemaManual();
    canvas.setAttribute('aria-label',next?help().join('。')+'。按 Esc 退出操控。':previewLabel);
    if(next){
      canvas.classList.toggle('keyboard-focus',keyboard);
      canvas.addEventListener('wheel',wheel,{passive:false});
      pause(true);canvas.focus({preventScroll:true});
    }else{
      canvas.removeEventListener('wheel',wheel);
      const ids=[...fingers.keys(),mouse?.id].filter(id=>id!==undefined);
      down.clear();fingers.clear();mouse=null;gesture=null;touchDirty=false;
      for(const id of ids)if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
      showMode(false);
      if(focusExit)canvas.focus({preventScroll:true});
      else if(document.activeElement===canvas)canvas.blur();
    }
  }
  function sample(u){
    const a=angles?.getPoint(u);
    const out=policy.constrain(path.getPoint(u).toArray(),(a?.x??0)*rad,(a?.y??0)*rad);
    return {position:new T.Vector3(...out.pos),yaw:out.yaw,pitch:out.pitch};
  }
  function follow(u){
    if(film){
      film.sample(u*film.duration,camera.aspect,filmPose);
      cinema.setFilmCamera(camera,filmPose);
      changed=true;
      return;
    }
    const point=sample(u);
    camera.position.copy(point.position);yaw=point.yaw;pitch=point.pitch;
  }
  function resume(reset=false){
    if(film){
      if(reset)phase=0;
      if(controlling)setControl(false);
      transition=!reset&&!reduced.matches&&manualCinema?{
        begin:cinema.copyFilm(cinema.filmPose(),filmPose),time:0
      }:null;
      manualCinema=null;aerialIntro=null;street=null;
      paused=false;showMode();changed=true;
      return;
    }
    if(reset)phase=0;
    const target=sample(phase);
    const noBarMove=bar&&camera.position.distanceToSquared(target.position)<.00001&&
      Math.abs(yaw-target.yaw)<.0002&&Math.abs(pitch-target.pitch)<.0002;
    if(!reduced.matches&&!noBarMove)transition={
      position:camera.position.clone(),time:0,
      yaw:target.yaw+Math.atan2(Math.sin(yaw-target.yaw),Math.cos(yaw-target.yaw)),pitch
    };
    else{transition=null;follow(phase)}
    paused=false;showMode();changed=true;
  }
  function pose(next){
    camera.position.fromArray(next.pos);yaw=next.yaw;pitch=next.pitch;changed=true;
  }
  function manualFov(){return camera.aspect<1?spec.mobileFov:spec.fov}
  function orbitalView(out=filmTarget){
    camera.rotation.set(pitch,-yaw,0,'YXZ');
    camera.fov=manualFov();
    return cinema.cameraFilmPose(camera,policy.orbitDistance(camera.position.toArray()),out);
  }
  function enterCinemaManual(){
    if(manualCinema)return;
    cinema.copyFilm(filmTarget,filmPose);
    const P=filmTarget.position;
    const r=policy.orbitDistance(P.toArray());
    const aerial=r>=policy.orbitDistance(spec.keys[0])*.73&&P.y>=spec.controls.target[1]+123;
    if(aerial){
      manualCinema='aerial';
      const begin=cinema.copyFilm(cinema.filmPose(),filmPose);
      pose(policy.constrain(P.toArray(),0,0));
      aerialIntro={begin:begin,end:orbitalView(cinema.filmPose()),time:0};
    }else{
      manualCinema='street';
      street={base:cinema.copyFilm(cinema.filmPose(),filmPose),x:0,y:0,zoom:0};
    }
    changed=true;
  }
  function changeStreet(dx,dy,dz=0,absolute=false){
    const f=1.75/Math.max(1,canvas.clientHeight);
    street.x=clamp(absolute?dx:street.x+dx*f,-.66,.66);
    street.y=clamp(absolute?dy:street.y+dy*f,-.48,.52);
    street.zoom=clamp(absolute?dz:street.zoom+dz,-.65,.43);
    changed=true;
  }
  function cameraPose(){
    if(!film){
      camera.rotation.set(pitch,-yaw,0,'YXZ');
      camera.updateMatrixWorld(true);
      return;
    }
    if(street){
      cinema.copyFilm(filmPose,street.base);
      const p=street;
      streetTurn.setFromEuler(streetEuler.set(p.y,p.x,0,'YXZ'));
      filmPose.quaternion.multiply(streetTurn);
      filmPose.height*=Math.exp(p.zoom);
    }else if(manualCinema==='aerial'&&!aerialIntro){
      orbitalView(filmPose);
    }
    cinema.setFilmCamera(camera,filmPose);
  }
  function settleAerial(){
    if(!aerialIntro)return;
    // Fast follow-up input is permitted even inside the short entry animation.
    const end=aerialIntro.end;
    pose(policy.constrain(end.position.toArray(),0,0));
    aerialIntro=null;cameraPose();
  }
  function bound(){
    pose(policy.constrain(camera.position.toArray(),yaw,pitch));
  }
  function move(side,fwd,rise){
    if(street){changeStreet(-side*8,-rise*8,-fwd*.05);return}
    settleAerial();
    if(kind==='look')return;
    if(kind==='orbit'){
      const angular=spec.controls?.angularSpeed??.1;
      pose(policy.orbit(yaw+side*angular,pitch+rise*angular,policy.orbitDistance(camera.position.toArray())-fwd));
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
  const [{scene:model},detail]=await Promise.all([
    loader.loadAsync(dir+item.model,e=>{
      if(e.total)$('status').textContent='正在载入 '+Math.round(e.loaded/e.total*100)+'%';
    }),
    item.detailModel?loader.loadAsync(dir+item.detailModel):null,
  ]);
  if(detail)model.add(detail.scene);
  $('status').textContent='准备场景…';
  const dynamic=film?await osakaLive.setupOsakaLive(scene,model,item,data,dir,{mobile,software}):null;
  const water=bar?await import('./floating-bar.js').then(m=>m.setupFloatingBar(scene,model,renderer,{...item,panoramaURL:item.panorama?dir+item.panorama:null},{mobile,software})):null;
  if(!film&&!bar)await applyLighting(scene,model,item,software,dir,renderer);
  scene.add(model);
  if(dynamic)stage.dataset.traffic=String(dynamic.carCount);
  function draw(){
    cameraPose();
    if(film){
      const view=filmPose.perspective>.18?'flight':'cover';
      if(stage.dataset.cinemaView!==view)stage.dataset.cinemaView=view;
    }
    if(dynamic)dynamic.update(environmentTime,camera,1-filmPose.perspective);
    if(water)water.update(environmentTime,camera);
    const t=film&&phase*film.duration;
    if(blurPass&&!paused&&!transition&&!reduced.matches&&!lowQuality){
      const shutter=clamp(data.fpv.shutter??.4,.2,.9)/data.fpv.fps;
      film.sample(t<film.hold?t:t-shutter,camera.aspect,blurPose);
      cinema.setFilmCamera(blurCamera,blurPose);
      blurPass.render(scene,camera,blurCamera);
    }else renderer.render(scene,camera);
    changed=false;
  }
  let badProgram=false,postError=false;
  renderer.debug.onShaderError=(gl,p,v,f)=>{
    if(blurPass&&gl.getShaderSource(f)?.includes('lastViewProjection')){
      postError=true;console.warn('Osaka postprocessing unsupported; keeping live rendering.');return;
    }
    badProgram=true;
    console.error(gl.getShaderInfoLog(v),gl.getShaderInfoLog(f),gl.getProgramInfoLog(p));
  };
  draw();
  if(postError){blurPass.dispose();blurPass=null;draw()}
  if(badProgram)throw new Error('WebGL shader failed');
  stage.classList.add('ready');
  $('controls').hidden=false;$('status').hidden=true;
  $('toggle').onclick=()=>paused?resume():pause();
  if(item.inside){
    const button=$('inside');button.hidden=false;
    button.onclick=()=>{
      const keepPaused=paused;
      setControl(false);interior=!interior;
      stage.dataset.barView=interior?'inside':'outside';
      button.setAttribute('aria-pressed',String(interior));
      button.setAttribute('aria-label',button.title=interior?'返回外景':'室内视角');
      rig(interior?item.inside:item.camera);
      transition=null;phase=0;follow(0);resize();
      paused=keepPaused||reduced.matches;showMode();changed=true;
    };
  }
  release.onclick=()=>setControl(false,true);
  $('step-fwd').onclick=()=>{if(controlling){pause(true);move(0,.7*policy.speed,0)}};
  $('step-back').onclick=()=>{if(controlling){pause(true);move(0,-.7*policy.speed,0)}};
  stage.addEventListener('atlas:release-control',()=>setControl(false));
  document.addEventListener('fullscreenchange',()=>setControl(false));
  $('more').addEventListener('click',()=>setControl(false));
  stage.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!mouse)setControl(false)});
  stage.addEventListener('focusout',e=>{
    if(controlling&&e.relatedTarget&&!stage.contains(e.relatedTarget))setControl(false);
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)setControl(false)});
  window.addEventListener('pagehide',()=>setControl(false));
  $('reset').onclick=()=>{
    if(reduced.matches){
      if(controlling)setControl(false);
      manualCinema=null;aerialIntro=null;street=null;
      phase=0;environmentTime=0;follow(0);pause();changed=true;
    }else resume(true);
  };
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();running=false;setControl(false);
    stage.classList.remove('ready','manual');
    $('controls').hidden=true;$('status').hidden=false;$('status').textContent='3D 暂停 · 静帧预览';
    canvas.style.touchAction='auto';
  });
  canvas.addEventListener('webglcontextrestored',()=>location.reload());
  function syncCamera(){cameraPose()}
  function ndc(x,y){
    const r=canvas.getBoundingClientRect();
    return pointer.set(2*(x-r.left)/r.width-1,1-2*(y-r.top)/r.height);
  }
  function direction(x,y){
    const p=ndc(x,y);
    return new T.Vector3(p.x,p.y,.5).unproject(camera).sub(camera.position).normalize();
  }
  function orbitAnchor(x,y,distance){
    syncCamera();
    picker.setFromCamera(ndc(x,y),camera);
    picker.near=camera.near;
    picker.far=Math.min(camera.far,distance*2.4);
    const hit=picker.intersectObject(model,true)[0];
    // Sky has no surface; use a comfortable foreground point along the ray.
    return (hit?.point||picker.ray.at(distance*.77,new T.Vector3())).toArray();
  }
  function grab(point,dx,dy){
    const distance=policy.orbitDistance(camera.position.toArray());
    pose(grabOrbit(policy,point,yaw,pitch,distance,dx,dy,canvas.clientHeight,camera.fov));
  }
  function touchState(){
    const [a,b]=fingers.values();
    if(!b)return {x:a.x,y:a.y,n:1,span:1,angle:0};
    const dx=b.x-a.x,dy=b.y-a.y;
    return {x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,n:2,span:Math.max(10,Math.hypot(dx,dy)),angle:Math.atan2(dy,dx)};
  }
  function beginGesture(){
    if(!fingers.size){gesture=null;return}
    settleAerial();syncCamera();
    const start=touchState(),pos=camera.position.clone();
    gesture={...start,pos,yaw,pitch};
    if(street){Object.assign(gesture,{streetX:street.x,streetY:street.y,streetZoom:street.zoom});return}
    if(kind==='orbit'){
      gesture.distance=policy.orbitDistance(pos.toArray());
      if(orbitGrab&&start.n===1){
        gesture.grab=orbitAnchor(start.x,start.y,gesture.distance);
        gesture.lastX=start.x;gesture.lastY=start.y;
      }
    }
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
    if(street){
      const f=1.75/Math.max(1,canvas.clientHeight);
      const zoom=cur.n===2?Math.log(start.span/cur.span):0;
      changeStreet(start.streetX+dx*f,start.streetY+dy*f,start.streetZoom+zoom,true);
      return;
    }
    if(start.grab&&cur.n===1){
      const oneX=cur.x-start.lastX,oneY=cur.y-start.lastY;
      if(Math.hypot(oneX,oneY)>.18){
        pause(true);grab(start.grab,oneX,oneY);
        start.lastX=cur.x;start.lastY=cur.y;
      }
      return;
    }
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
  canvas.oncontextmenu=e=>{if(controlling)e.preventDefault()};
  canvas.onpointerdown=e=>{
    if(!controlling){
      if(e.isPrimary&&e.button===0&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
        tap={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp,slop:e.pointerType==='mouse'?5:9};
      }
      return;
    }
    settleAerial();canvas.focus({preventScroll:true});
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
    }else{
      mouse=p;
      if(orbitGrab&&!street&&e.button===0&&!e.shiftKey)
        mouse.grab=orbitAnchor(p.x,p.y,policy.orbitDistance(camera.position.toArray()));
    }
  };
  const finish=e=>{
    if(!controlling)return;
    if(fingers.has(e.pointerId)){
      if(touchDirty)updateTouch();
      touchDirty=false;fingers.delete(e.pointerId);beginGesture();
    }
    if(mouse?.id===e.pointerId)mouse=null;
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=finish;
  canvas.onpointermove=e=>{
    if(!controlling)return;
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
    if(street){changeStreet(dx,dy);mouse.x=x;mouse.y=y;return}
    if(alternate&&kind!=='map'&&kind!=='walk'){mouse.x=x;mouse.y=y;return}
    pause(true);
    const scale=policy.speed/canvas.clientHeight;
    if(alternate){
      if(kind==='map')move(-dx*scale*12,0,dy*scale*12);
      else move(-dx*scale*12,-dy*scale*12,0);
    }else if(mouse.grab)grab(mouse.grab,dx,dy);
    else drag(yaw,pitch,kind==='orbit'?policy.orbitDistance(camera.position.toArray()):0,dx,dy);
    mouse.x=x;mouse.y=y;
  };
  function wheel(e){
    if(!controlling||e.ctrlKey||kind==='look')return;
    e.preventDefault();pause(true);
    if(street)changeStreet(0,0,clamp(e.deltaY*(e.deltaMode?20:1)*.0022,-.22,.22));
    else move(0,-clamp(e.deltaY*(e.deltaMode?26:1)*.012,-3,3)*policy.speed,0);
  }
  // Passive tap recognition. Never capture or cancel a pointer from the
  // preview, never rely on a synthetic click emitted after a touch drag.
  function moved(e,t){
    return Math.hypot(e.clientX-t.x,e.clientY-t.y)>t.slop;
  }
  window.addEventListener('pointerdown',e=>{if(tap&&tap.id!==e.pointerId)tap=null},{passive:true});
  window.addEventListener('pointermove',e=>{if(tap&&tap.id===e.pointerId&&moved(e,tap))tap=null},{passive:true});
  window.addEventListener('pointercancel',e=>{if(tap&&tap.id===e.pointerId)tap=null},{passive:true});
  window.addEventListener('pointerup',e=>{
    if(!tap||tap.id!==e.pointerId)return;
    const start=tap;tap=null;
    if(e.target===canvas&&e.isPrimary&&!moved(e,start)&&e.timeStamp-start.time<=500)setControl(true);
  },{passive:true});
  window.addEventListener('scroll',()=>{tap=null},{passive:true});
  window.addEventListener('wheel',()=>{tap=null},{passive:true});
  canvas.addEventListener('keydown',e=>{
    if(!controlling&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&(e.key==='Enter'||e.key===' ')){
      e.preventDefault();setControl(true,false,true);
    }
  });
  const codes=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&controlling){setControl(false,true);return}
    if(!controlling||!visible||document.activeElement!==canvas||$('dialog').open||e.ctrlKey||e.altKey||e.metaKey||!codes.includes(e.code))return;
    if(kind==='walk'&&['KeyQ','KeyE'].includes(e.code))return;
    e.preventDefault();pause(true);down.add(e.code);
  });
  window.addEventListener('keyup',e=>down.delete(e.code));
  canvas.addEventListener('blur',()=>down.clear());
  window.addEventListener('blur',()=>setControl(false));
  window.addEventListener('keydown',e=>{if(e.key==='Tab')canvas.classList.add('keyboard-focus')});
  const key=(...names)=>Number(names.some(k=>down.has(k)));
  let last=performance.now(),lastDraw=0,slowTime=0,metricTime=0;
  if(film||bar)document.addEventListener('visibilitychange',()=>{last=performance.now()});
  function tick(now){
    if(!running)return;
    requestAnimationFrame(tick);
    const raw=Math.max(0,(now-last)/1000),dt=(film||bar)?raw:Math.min(.08,raw);last=now;
    // The authored cut keeps wall-clock time if a GPU skips a frame; manual input stays capped.
    if(!visible||document.hidden||$('dialog').open)return;
    if(film){
      if(!reduced.matches&&(!paused||controlling)){
        environmentTime+=dt;changed=true;
      }
      if(!paused&&!lowQuality&&!software&&raw<1){
        const measured=Math.min(.5,raw);
        slowTime+=raw>.045?measured:0;metricTime+=measured;
        if(metricTime>3.2){
          if(slowTime/metricTime>.64){lowQuality=true;resize()}
          slowTime=0;metricTime=0;
        }
      }
      if(aerialIntro){
        const intro=aerialIntro;
        intro.time+=dt;
        cinema.blendFilm(filmPose,intro.begin,intro.end,cinema.ease(clamp(intro.time/.69,0,1)));
        if(intro.time>=.69)settleAerial();
        changed=true;
      }
      if(!paused){
        if(transition){
          transition.time+=dt;
          film.sample(phase*film.duration,camera.aspect,filmTarget);
          cinema.blendFilm(filmPose,transition.begin,filmTarget,cinema.ease(clamp(transition.time/1.05,0,1)));
          if(transition.time>=1.05)transition=null;
          changed=true;
        }else{
          phase=(phase+dt/film.duration)%1;follow(phase);
        }
      }else if(!manualCinema&&changed)follow(phase);
    }else if(!paused){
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
    if(bar&&!reduced.matches&&(!paused||controlling)){environmentTime+=raw;changed=true}
    if(touchDirty){updateTouch();touchDirty=false}
    if(down.size){
      const motionDt=(film||bar)?Math.min(.10,dt):dt;
      const s=motionDt*5*policy.speed;
      const side=key('KeyD','ArrowRight')-key('KeyA','ArrowLeft');
      const ahead=key('KeyW','ArrowUp')-key('KeyS','ArrowDown');
      if(kind==='look'){yaw+=side*dt;pitch+=ahead*dt;bound()}
      else move(s*side,s*ahead,s*(key('KeyE')-key('KeyQ')));
    }
    const interval=bar&&software?50:(film||bar)&&mobile?31:0;
    if(changed&&(now-lastDraw>=interval||(paused&&!controlling))){draw();lastDraw=now}
  }
  requestAnimationFrame(tick);
}
