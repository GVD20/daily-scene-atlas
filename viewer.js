import * as T from './vendor/engine.js';
import { applyLighting } from './lighting.js';
import { cameraPolicy,clamp,grabOrbit,orbitPinch } from './camera-policy.js';
import { angleDelta,wheelPixels,Glide,WheelDose } from './gesture-motion.js';

export async function start(item,dir,showHelp){
  const $=id=>document.getElementById(id), stage=$('stage'),canvas=$('world'),release=$('release3d');
  const modal=$('dialog'),mobile=matchMedia('(pointer:coarse)').matches||Math.min(screen.width,screen.height)<580;
  let controlling=false,tap=null,booted=false,suspended=false,frame=0,last=0;
  function requestDraw(){
    if(booted&&!frame&&running&&visible&&!suspended&&!document.hidden&&!modal.open)frame=requestAnimationFrame(tick);
  }
  function sleep(){if(frame)cancelAnimationFrame(frame);frame=0;last=0}
  function invalidate(){changed=true;requestDraw()}
  const renderer=new T.WebGLRenderer({canvas,antialias:!mobile||(item.lighting==='pantheon'&&devicePixelRatio<1.4),alpha:false,
    powerPreference:mobile?'default':'high-performance',preserveDrawingBuffer:false});
  // Keep CPU-only WebGL implementations usable without penalising real GPUs.
  const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');
  const software=info&&/SwiftShader|llvmpipe|softpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  const bar=item.lighting==='floating-bar';
  if(bar)stage.classList.add('bar-stage');
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(82,1,item.camera.near??.06,item.camera.far??240);
  let cinema,data,osakaLive,film,filmPose,filmTarget,blurCamera,blurPose,blurPass,street=null;
  let manualCinema=null,aerialView=null,environmentTime=0,lowQuality=false,lensZoom=0;
  const aerialPosition=new T.Vector3();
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
    orbitGrab=kind==='orbit'&&spec.controls?.orbitDrag!=='camera';lensZoom=0;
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
  let mouse=null,gesture=null,touchDirty=false,mouseDirty=false,wheelGrip=null,glideGrip=null;
  const glide=new Glide(),wheelDose=new WheelDose();
  function resize(){
    const w=Math.max(1,stage.clientWidth),h=Math.max(1,stage.clientHeight);
    const area=film?(software?390000:mobile?830000:1790000):
      bar?(software?420000:mobile?920000:1750000):software?(mobile?126000:440000):1900000;
    const budget=area*(lowQuality?.56:1);
    renderer.setPixelRatio(Math.min(devicePixelRatio,(film||bar)&&mobile?1.28:1.65,Math.sqrt(budget/(w*h))));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    if(blurCamera)blurCamera.aspect=camera.aspect;
    camera.fov=manualFov();camera.updateProjectionMatrix();invalidate();
  }
  resize();
  const stageSize=new ResizeObserver(resize);stageSize.observe(stage);
  const stageIntersection=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    if(entry.intersectionRatio<.16&&controlling)setControl(false);
    if(!visible)sleep();else requestDraw();
  },{threshold:[0,.16]});
  stageIntersection.observe(stage);
  function showMode(manual=false){
    stage.classList.toggle('manual',manual);
    const mode=paused?manual?help()[0]:'已暂停':film?'自动飞行':'自动漫游';
    if($('mode').textContent!==mode)$('mode').textContent=mode;
    $('toggle').setAttribute('aria-label',(paused?'继续':'暂停')+(film?'飞行':'漫游'));
    $('toggle').querySelector('use').setAttribute('href',paused?'#play':'#pause');
  }
  function pause(manual=false){
    paused=true;transition=null;
    if(film)invalidate();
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
      down.clear();fingers.clear();mouse=null;gesture=null;touchDirty=false;mouseDirty=false;stopMotion();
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
      manualCinema=null;aerialView=null;street=null;stopMotion();
      paused=false;showMode();invalidate();
      return;
    }
    if(controlling)setControl(false);
    stopMotion();lensZoom=0;camera.fov=manualFov();camera.updateProjectionMatrix();
    if(reset)phase=0;
    const target=sample(phase);
    const noBarMove=bar&&camera.position.distanceToSquared(target.position)<.00001&&
      Math.abs(yaw-target.yaw)<.0002&&Math.abs(pitch-target.pitch)<.0002;
    if(!reduced.matches&&!noBarMove)transition={
      position:camera.position.clone(),time:0,
      yaw:target.yaw+Math.atan2(Math.sin(yaw-target.yaw),Math.cos(yaw-target.yaw)),pitch
    };
    else{transition=null;follow(phase)}
    paused=false;showMode();invalidate();
  }
  function pose(next){
    camera.position.fromArray(next.pos);
    if(manualCinema==='aerial')aerialPosition.copy(camera.position);
    yaw=next.yaw;pitch=next.pitch;invalidate();
  }
  function manualFov(){return clamp((camera.aspect<1?spec.mobileFov:spec.fov)*Math.exp(lensZoom),22,112)}
  function orbitRange(){return policy.orbitDistance((manualCinema==='aerial'?aerialPosition:camera.position).toArray())}
  const aerialQ=new T.Quaternion(),aerialEuler=new T.Euler(0,0,0,'YXZ'),aerialLocal=new T.Vector3();
  function aerialRotation(a,b,out){
    return out.setFromEuler(aerialEuler.set(b,-a,0,'YXZ')).multiply(aerialView.orientation);
  }
  function orbitalView(out){
    const {base,range}=aerialView,ratio=orbitRange()/range;
    cinema.copyFilm(out,base);
    out.position.copy(aerialPosition);aerialRotation(yaw,pitch,out.quaternion);
    out.height=base.height*ratio;out.focus=base.focus*ratio;
    out.shiftX+=aerialView.shiftX;out.shiftY+=aerialView.shiftY;
  }
  function projectAerial(point,a,b,r){
    const {base,range}=aerialView,ratio=r/range;
    const p=policy.orbit(a,b,r).pos;
    const local=aerialLocal.fromArray(point).sub(new T.Vector3(...p))
      .applyQuaternion(aerialRotation(a,b,aerialQ).invert());
    const height=base.height*ratio,w=Math.max(.02,1-base.perspective-base.perspective*local.z/(base.focus*ratio));
    return [canvas.clientHeight*.5*local.x/(height*w)+camera.aspect*canvas.clientHeight*.5*(base.shiftX+aerialView.shiftX),
      -canvas.clientHeight*.5*(local.y/(height*w)+base.shiftY+aerialView.shiftY)];
  }
  function enterCinemaManual(){
    if(manualCinema)return;
    cinema.copyFilm(filmTarget,filmPose);
    const P=filmTarget.position,r=policy.orbitDistance(P.toArray());
    const aerial=r>=policy.orbitDistance(spec.keys[0])*.73&&P.y>=spec.controls.target[1]+123;
    if(aerial){
      manualCinema='aerial';
      const begin=cinema.copyFilm(cinema.filmPose(),filmPose);
      pose(policy.constrain(P.toArray(),0,0));
      // Keep the exact live lens on tap and through manual orbit. In a parallel
      // projection a change in orbit distance also scales the visible height.
      const orientation=new T.Quaternion().setFromEuler(aerialEuler.set(pitch,-yaw,0,'YXZ')).invert().multiply(begin.quaternion);
      aerialView={base:begin,range:orbitRange(),orientation,shiftX:0,shiftY:0};
    }else{
      manualCinema='street';
      street={base:cinema.copyFilm(cinema.filmPose(),filmPose),x:0,y:0,zoom:0};
    }
    invalidate();
  }
  function changeStreet(dx,dy,dz=0){
    const f=1.75/Math.max(1,canvas.clientHeight);
    street.x=clamp(street.x+dx*f,-.66,.66);street.y=clamp(street.y+dy*f,-.48,.52);
    street.zoom=clamp(street.zoom+dz,-.65,.43);invalidate();
  }
  function cameraPose(){
    if(!film){
      camera.rotation.set(pitch,-yaw,0,'YXZ');
      const fov=manualFov();
      if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix()}
      camera.updateMatrixWorld(true);return;
    }
    if(street){
      cinema.copyFilm(filmPose,street.base);
      streetTurn.setFromEuler(streetEuler.set(street.y,street.x,0,'YXZ'));
      filmPose.quaternion.multiply(streetTurn);filmPose.height*=Math.exp(street.zoom);
    }else if(manualCinema==='aerial')orbitalView(filmPose);
    cinema.setFilmCamera(camera,filmPose);
  }
  function bound(){pose(policy.constrain(camera.position.toArray(),yaw,pitch))}
  function move(side,fwd,rise){
    if(street){changeStreet(-side*8,-rise*8,-fwd*.05);return}
    if(kind==='look')return;
    if(kind==='orbit'){
      const angular=spec.controls?.angularSpeed??.1;
      pose(policy.orbit(yaw+side*angular,pitch+rise*angular,orbitRange()-fwd));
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
  reduced.addEventListener('change',()=>{if(reduced.matches){stopMotion();pause();invalidate()}});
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
      paused=keepPaused||reduced.matches;showMode();invalidate();
    };
  }
  release.onclick=()=>setControl(false,true);
  $('step-fwd').onclick=()=>{if(controlling){pause(true);move(0,.7*policy.speed,0)}};
  $('step-back').onclick=()=>{if(controlling){pause(true);move(0,-.7*policy.speed,0)}};
  stage.addEventListener('atlas:release-control',()=>setControl(false));
  document.addEventListener('fullscreenchange',()=>setControl(false));
  stage.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!mouse)setControl(false)});
  stage.addEventListener('focusout',e=>{
    if(controlling&&e.relatedTarget&&!stage.contains(e.relatedTarget))setControl(false);
  });

  $('reset').onclick=()=>{
    if(reduced.matches){
      if(controlling)setControl(false);
      manualCinema=null;aerialView=null;street=null;stopMotion();
      phase=0;environmentTime=0;lensZoom=0;follow(0);pause();invalidate();
    }else resume(true);
  };
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();running=false;setControl(false);sleep();stage.classList.remove('ready','manual');
    $('controls').hidden=true;$('status').hidden=false;$('status').textContent='3D 暂停 · 静帧预览';canvas.tabIndex=-1;
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    running=true;stage.classList.add('ready');$('controls').hidden=false;$('status').hidden=true;canvas.tabIndex=0;invalidate();
  });
  const modalActivity=new MutationObserver(()=>{if(modal.open){setControl(false);sleep()}else invalidate()});
  modalActivity.observe(modal,{attributes:true,attributeFilter:['open']});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){setControl(false);sleep()}else invalidate()});
  window.addEventListener('pagehide',e=>{
    suspended=true;setControl(false);sleep();
    if(e.persisted)return;
    running=false;stageSize.disconnect();stageIntersection.disconnect();modalActivity.disconnect();
    blurPass?.dispose();water?.dispose?.();dynamic?.dispose?.();
    const resources=new Set();
    scene.traverse(o=>{
      if(o.geometry)resources.add(o.geometry);
      const materials=Array.isArray(o.material)?o.material:[o.material];
      for(const m of materials)if(m){
        resources.add(m);
        for(const v of Object.values(m))if(v?.isTexture)resources.add(v);
        for(const u of Object.values(m.uniforms??{}))if(u.value?.isTexture)resources.add(u.value);
      }
    });
    if(scene.background?.isTexture)resources.add(scene.background);
    if(scene.environment?.isTexture)resources.add(scene.environment);
    for(const resource of resources)resource.dispose();
    renderer.dispose();
  });
  window.addEventListener('pageshow',e=>{if(e.persisted){suspended=false;resize();invalidate()}});
  function rayThrough(x,y){
    const r=canvas.getBoundingClientRect();
    pointer.set(2*(x-r.left)/r.width-1,1-2*(y-r.top)/r.height);
    const near=new T.Vector3(pointer.x,pointer.y,-1).unproject(camera);
    const far=new T.Vector3(pointer.x,pointer.y,.8).unproject(camera);
    return {near,ray:far.sub(near).normalize()};
  }
  function anchor(x,y,distance,near=camera.near,far=camera.far){
    cameraPose();
    // The Osaka cover is orthographic inside a general camera, so Three's
    // pinhole setFromCamera is not the correct picking ray at that moment.
    const line=rayThrough(x,y);
    picker.set(line.near,line.ray);picker.near=near;picker.far=far;
    const hit=picker.intersectObject(model,true).find(h=>!h.object.material?.transparent);
    return hit?.point.clone()||picker.ray.at(distance,new T.Vector3());
  }
  function gripAt(x,y,alternate=false){
    const grip={x,y,alternate};
    if(kind==='map'&&!alternate&&!street){
      const limit=spec.anchorFar??40,near=spec.anchorNear??1,depth=spec.anchorDepth??11;
      const point=anchor(x,y,depth,near,limit);
      Object.assign(grip,{point,distance:camera.position.distanceTo(point),near,limit});
    }else if(kind==='orbit'&&!street&&orbitGrab&&!alternate){
      const d=orbitRange();grip.point=anchor(x,y,d*.77,camera.near,Math.min(camera.far,d*2.4)).toArray();
    }
    return grip;
  }
  function transform(grip,dx,dy,zoom=0,twist=0,pinch=false){
    if(Math.abs(dx)+Math.abs(dy)+Math.abs(zoom)*70+Math.abs(twist)*70<=.003)return;
    const x=grip.x,y=grip.y;
    grip.x+=dx;grip.y+=dy;pause(true);
    const f=2.2/Math.max(1,canvas.clientHeight);
    if(street||kind==='look'){
      cameraPose();
      const a=zoom?rayThrough(x,y).ray:null;
      if(street)changeStreet(dx,dy,zoom);
      else{lensZoom=clamp(lensZoom+zoom,-.6,.35);yaw-=dx*f;pitch+=dy*f;bound()}
      if(a){
        cameraPose();
        const b=rayThrough(grip.x,grip.y).ray;
        const heading=angleDelta(Math.atan2(a.x,-a.z),Math.atan2(b.x,-b.z));
        const rise=Math.asin(clamp(a.y,-1,1))-Math.asin(clamp(b.y,-1,1));
        if(street)changeStreet(-heading/f*.78,rise/f*.78);
        else{yaw+=heading*.87;pitch+=rise*.87;bound()}
      }
    }else if(kind==='orbit'){
      const range=orbitRange(),fov=manualFov(),h=canvas.clientHeight,projectLens=aerialView?projectAerial:null;
      if(grip.point){
        if(pinch||zoom||twist){
          pose(orbitPinch(policy,grip.point,yaw,pitch,range,range*Math.exp(zoom),twist,dx,dy,h,fov,projectLens));
          // Wide aerial compositions may shift the lens inside a bounded
          // screen window during pinch/wheel. This is not camera translation:
          // the orbit sector, elevation and target remain physically fixed.
          if(aerialView&&spec.controls.anchorLens){
            const [px,py]=projectAerial(grip.point,yaw,pitch,orbitRange());
            const rect=canvas.getBoundingClientRect();
            const ex=grip.x-rect.left-rect.width*.5-px,ey=grip.y-rect.top-rect.height*.5-py;
            aerialView.shiftX=clamp(aerialView.shiftX+2*ex/rect.width,-.36,.36);
            aerialView.shiftY=clamp(aerialView.shiftY-2*ey/rect.height,-.36,.36);
          }
        }else pose(grabOrbit(policy,grip.point,yaw,pitch,range,dx,dy,h,fov,projectLens));
      }else if(pinch||zoom||twist)pose(policy.orbit(yaw+twist,pitch,range*Math.exp(zoom)));
      else drag(yaw,pitch,range,dx,dy);
    }else if(kind==='map'&&grip.point){
      yaw+=twist;cameraPose();
      grip.distance=clamp(grip.distance*Math.exp(zoom),grip.near,grip.limit);
      camera.position.copy(grip.point).addScaledVector(rayThrough(grip.x,grip.y).ray,-grip.distance);bound();
    }else if(kind==='walk'&&pinch){
      if(dy)move(0,-dy*14*policy.speed/canvas.clientHeight,0);
    }else if(kind==='walk'&&grip.alternate){
      const scale=policy.speed*12/canvas.clientHeight;move(-dx*scale,-dy*scale,0);
    }else drag(yaw,pitch,0,dx,dy);
  }
  function stopMotion(){
    glide.reset();glideGrip=null;wheelDose.reset();wheelGrip=null;
  }
  function touchState(){
    const [a,b]=fingers.values();
    if(!b)return {x:a.x,y:a.y,n:1,span:1,angle:0};
    const dx=b.x-a.x,dy=b.y-a.y;
    return {x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,n:2,span:Math.max(14,Math.hypot(dx,dy)),angle:Math.atan2(dy,dx)};
  }
  function beginGesture(){
    if(!fingers.size){gesture=null;return}
    const state=touchState();gesture={state,grip:gripAt(state.x,state.y)};
    gesture.grip.pinch=state.n===2;glide.record(performance.now(),0,0);
  }
  function updateTouch(){
    if(!gesture||!fingers.size)return;
    const cur=touchState(),start=gesture.state,n=cur.n===2;
    if(cur.n!==start.n)return;
    const dx=cur.x-start.x,dy=cur.y-start.y,angle=n?angleDelta(cur.angle,start.angle):0,zoom=n?Math.log(start.span/cur.span):0;
    if(Math.abs(dx)+Math.abs(dy)+Math.abs(zoom)*60+Math.abs(angle)*60<.08)return;
    transform(gesture.grip,dx,dy,zoom,angle,n);
    if(kind!=='walk'&&kind!=='look'&&!street)glide.record(performance.now(),dx,dy,zoom,angle);
    gesture.state=cur;
  }
  function updateMouse(){
    if(!mouse)return;
    const dx=mouse.nextX-mouse.x,dy=mouse.nextY-mouse.y;
    if(!(dx||dy))return;
    if(mouse.alternate&&(kind==='orbit'||kind==='look'||street))return;
    transform(mouse.grip,dx,dy);
    if(kind==='orbit'||kind==='map')glide.record(performance.now(),dx,dy);
    mouse.x=mouse.nextX;mouse.y=mouse.nextY;
  }
  function flushInput(){
    if(touchDirty){touchDirty=false;updateTouch()}
    if(mouseDirty){mouseDirty=false;updateMouse()}
  }
  canvas.oncontextmenu=e=>{if(controlling)e.preventDefault()};
  canvas.onpointerdown=e=>{
    if(!controlling){
      if(e.isPrimary&&e.button===0&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey)
        tap={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp,slop:e.pointerType==='mouse'?5:8};
      return;
    }
    if(e.pointerType==='touch'?fingers.size>=2:![0,2].includes(e.button))return;
    flushInput();stopMotion();
    canvas.focus({preventScroll:true});canvas.classList.remove('keyboard-focus');canvas.setPointerCapture(e.pointerId);
    const p={x:e.clientX,y:e.clientY,id:e.pointerId};
    if(e.pointerType==='touch'){fingers.set(e.pointerId,p);beginGesture()}
    else{
      const alternate=e.shiftKey||e.button===2;
      mouse={...p,nextX:p.x,nextY:p.y,alternate,grip:gripAt(p.x,p.y,alternate)};
      glide.record(performance.now(),0,0);
    }
  };
  const finish=e=>{
    if(!controlling)return;
    flushInput();
    let grip;
    if(fingers.has(e.pointerId)){
      grip=gesture?.grip;fingers.delete(e.pointerId);
      if(fingers.size){glide.reset();beginGesture();return}gesture=null;
    }else if(mouse?.id===e.pointerId){grip=mouse.grip;mouse=null}
    else return;
    if(grip&&!reduced.matches&&e.type==='pointerup'&&glide.release(performance.now())){glideGrip=grip;requestDraw()}
    else{glide.reset();glideGrip=null}
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=finish;
  canvas.onpointermove=e=>{
    if(!controlling)return;
    const events=e.getCoalescedEvents?.(),p=events?.at(-1)||e,x=p.clientX,y=p.clientY;
    if(e.pointerType==='touch'){
      if(!fingers.has(e.pointerId))return;
      fingers.set(e.pointerId,{x,y,id:e.pointerId});touchDirty=true;
    }else{
      if(mouse?.id!==e.pointerId)return;
      mouse.nextX=x;mouse.nextY=y;mouseDirty=true;
    }
    requestDraw();
  };
  function wheel(e){
    if(!controlling||e.ctrlKey)return;
    const delta=wheelPixels(e.deltaY,e.deltaMode,canvas.clientHeight);
    if(!delta)return;
    if(e.cancelable)e.preventDefault();
    pause(true);glide.reset();glideGrip=null;
    if(kind==='walk'){move(0,-clamp(delta*.012,-3,3)*policy.speed,0);return}
    if(!wheelGrip||Math.hypot(e.clientX-wheelGrip.x,e.clientY-wheelGrip.y)>12){
      wheelGrip=gripAt(e.clientX,e.clientY);wheelDose.reset();
    }
    const amount=clamp(delta*.002,-.36,.36);
    if(reduced.matches){transform(wheelGrip,0,0,amount);wheelGrip=null}
    else{wheelDose.add(amount);requestDraw()}
  }
  // Passive tap recognition. Never capture or cancel a pointer from the
  // preview, never rely on a synthetic click emitted after a touch drag.
  function moved(e,t){
    return Math.hypot(e.clientX-t.x,e.clientY-t.y)>t.slop;
  }
  window.addEventListener('pointerdown',e=>{if(controlling&&!stage.contains(e.target))setControl(false);if(tap&&tap.id!==e.pointerId)tap=null},{passive:true});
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
    e.preventDefault();pause(true);stopMotion();down.add(e.code);requestDraw();
  });
  window.addEventListener('keyup',e=>down.delete(e.code));
  canvas.addEventListener('blur',()=>down.clear());
  window.addEventListener('blur',()=>setControl(false));
  window.addEventListener('keydown',e=>{if(e.key==='Tab')canvas.classList.add('keyboard-focus')});
  const key=(...names)=>Number(names.some(k=>down.has(k)));
  let lastDraw=0,slowTime=0,metricTime=0;
  function tick(now){
    frame=0;
    if(!running||!visible||document.hidden||suspended||modal.open){last=0;return}
    const raw=last?Math.max(0,(now-last)/1000):1/60,dt=(film||bar)?raw:Math.min(.08,raw);last=now;
    // The authored cut keeps wall-clock time while the stage is visible.
    if((!paused||controlling)&&!lowQuality&&raw<1){
      const measured=Math.min(.4,raw);
      slowTime+=raw>(mobile?.052:.045)?measured:0;metricTime+=measured;
      if(metricTime>3.2){
        if(slowTime/metricTime>.65){lowQuality=true;resize()}
        slowTime=0;metricTime=0;
      }
    }
    if(film){
      if(!reduced.matches&&(!paused||controlling)){
        environmentTime+=dt;changed=true;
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
    flushInput();
    if(wheelGrip){const d=wheelDose.step(raw);if(d)transform(wheelGrip,0,0,d);else wheelGrip=null}
    if(glideGrip){const d=glide.step(now,raw);if(d)transform(glideGrip,...d,glideGrip.pinch);else glideGrip=null}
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
    if(changed||!paused||down.size||wheelGrip||glideGrip||((film||bar)&&controlling&&!reduced.matches))requestDraw();
    else last=0;
  }
  booted=true;requestDraw();
}
