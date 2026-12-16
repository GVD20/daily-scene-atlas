import * as T from './vendor/engine.js';

// Static lighting belongs to Cycles. This layer only draws the shared sky,
// a moving ocean with Fresnel, and inexpensive optics over the authored meshes.
const air=`
uniform vec3 topTint,horizonTint,rimTint,sun;
uniform sampler2D skyMap;
vec3 atmosphere(vec3 r){
  #ifdef ATLAS_FLOAT_SKY
   vec2 uv=vec2(atan(r.z,r.x)*.159154943+.5,asin(clamp(r.y,-1.,1.))*.318309886+.5);
   return texture2D(skyMap,uv).rgb;
  #else
   float y=max(0.,r.y);
   float warmth=pow(max(0.,dot(normalize(vec3(r.x,.05,r.z)),sun)),4.);
   vec3 c=mix(horizonTint,topTint,smoothstep(0.,.66,y))+rimTint*.30*warmth*exp(-6.*y);
   float band=sin(67.*r.y+5.*r.x+3.2*r.z)*sin(21.*r.y-2.8*r.z)*.5+.5;
   return c+horizonTint*(band-.51)*.09*exp(-32.*(y-.105)*(y-.105));
  #endif
}`;
const surface=`
uniform float time;
vec3 ocean(vec2 p){
  // Slight directional drift and unequal wavelengths prevent a tiled-looking sea.
  p+=vec2(sin(.32*p.y+.18*p.x-.16*time),cos(.24*p.x-.18*p.y-.11*time))*.37;
  vec2 a=normalize(vec2(.83,.55)),b=normalize(vec2(-.39,.92));
  vec2 c=normalize(vec2(.96,-.28)),d=normalize(vec2(.21,.98));
  float p0=dot(p,a)*2.06-time*1.62,p1=dot(p,b)*3.27-time*2.22;
  float p2=dot(p,c)*8.24-time*3.42,p3=dot(p,d)*13.5-time*4.05;
  return vec3(.037*sin(p0)+.021*sin(p1)+.007*sin(p2)+.003*sin(p3),
    .0762*cos(p0)*a+.0687*cos(p1)*b+.0577*cos(p2)*c+.0405*cos(p3)*d);
}`;
const worldVertex=`
  varying vec3 p;
  void main(){
    p=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }
`;

export async function setupFloatingBar(scene,model,renderer,config,{mobile,software}){
  let panorama=null;
  if(config.panorama){
    try{
      panorama=await new T.TextureLoader().loadAsync(config.panoramaURL);
      panorama.colorSpace=T.SRGBColorSpace;
    }catch{console.warn('Optional bar sky unavailable; using dusk fallback.')}
  }
  const skyCode=panorama?{ATLAS_FLOAT_SKY:1}:{};
  const sea=config.sea,clock={value:0},color=hex=>({value:new T.Color(hex)});
  const colors={topTint:color(sea.skyTop),horizonTint:color(sea.skyHorizon),
    rimTint:color(sea.horizonGlow),sun:{value:new T.Vector3(...sea.sun).normalize()},skyMap:{value:panorama}};
  scene.background=new T.Color(sea.skyHorizon);
  const sky=new T.Mesh(new T.SphereGeometry(220,24,12),new T.ShaderMaterial({
    uniforms:colors,defines:skyCode,side:T.BackSide,depthTest:false,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:air+`varying vec3 ray;
      void main(){
        gl_FragColor=vec4(atmosphere(normalize(ray)),1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.frustumCulled=false;sky.renderOrder=-1000;scene.add(sky);

  // Same real 3D roof, pontoon and boats seen from a virtual mirrored camera.
  // Small targets and fewer updates protect mobile GPU time; software keeps the sky reflection.
  const mirror=software?null:new T.WebGLRenderTarget(mobile?288:512,mobile?216:384,{
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,
  });
  const vp=new T.Matrix4(),mcam=new T.PerspectiveCamera(),clip=new T.Plane(new T.Vector3(0,1,0),-.008);
  const strength={value:0};
  const water=new T.Mesh(new T.PlaneGeometry(392,392),new T.ShaderMaterial({
    uniforms:{...colors,time:clock,baseWater:color(sea.water),reflectionVP:{value:vp},
      reflected:{value:mirror?.texture??null},mirrorStrength:strength},
    defines:mirror?{...skyCode,ATLAS_REFLECTION:1}:skyCode,vertexShader:worldVertex,
    fragmentShader:air+surface+`
      varying vec3 p;
      uniform vec3 baseWater;
      uniform sampler2D reflected;
      uniform mat4 reflectionVP;
      uniform float mirrorStrength;
      void main(){
        vec3 w=ocean(p.xz),view=normalize(cameraPosition-p);
        float d=distance(cameraPosition,p);
        vec3 N=normalize(mix(vec3(-w.y,1.,-w.z),vec3(0.,1.,0.),smoothstep(21.,105.,d)));
        vec3 ray=reflect(-view,N);
        float f=.02037+.97963*pow(1.-max(0.,dot(N,view)),5.);
        vec3 lit=atmosphere(ray);
        #ifdef ATLAS_REFLECTION
          vec4 coords=reflectionVP*vec4(p.x,0.,p.z,1.);
          vec2 uv=coords.xy/max(.02,coords.w)*.5+.5;
          uv+=vec2(w.y*.14,w.z*.13)/(1.+d*.035);
          vec2 e=min(uv,1.-uv);
          float fade=smoothstep(0.,.09,min(e.x,e.y))*mirrorStrength*(1.-smoothstep(28.,72.,d));
          if(coords.w>0.&&fade>.001)lit=mix(lit,texture2D(reflected,clamp(uv,.001,.999)).rgb,fade*.91);
        #endif
        vec3 c=mix(baseWater*(.76+4.24*w.x),lit,min(.96,f*1.2+.06));
        c+=rimTint*pow(max(0.,dot(ray,sun)),134.)*(.04+.55*f)*exp(-d*.019);
        c=mix(c,atmosphere(normalize(vec3(-view.x,.008,-view.z))),smoothstep(34.,168.,d));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  }));
  water.rotation.x=-Math.PI/2;water.position.y=-.025;
  scene.add(water);

  model.traverse(o=>{
    if(!o.isMesh||Array.isArray(o.material))return;
    const m=o.material,optics=o.userData.bar_optics??m.userData.bar_optics;
    if(!optics){
      if(m.map)m.map.anisotropy=software?1:mobile?2:4;
      return;
    }
    const rgb=o.userData.bar_rgb??m.userData.bar_rgb??[.84,.91,.92];
    const eta=o.userData.bar_ior??m.userData.bar_ior??1.51;
    const coat={spirit:.22,ice:.19,contact:.14,dew:.17}[optics]??.045;
    o.material=new T.ShaderMaterial({
      uniforms:{...colors,tint:{value:new T.Vector3(...rgb)},eta:{value:eta},coat:{value:coat}},
      defines:skyCode,transparent:true,...(optics==='pane'?{side:T.DoubleSide}:{}),depthWrite:false,vertexShader:worldVertex,
      fragmentShader:air+`
        varying vec3 p;
        uniform vec3 tint;
        uniform float eta,coat;
        void main(){
          vec3 eye=normalize(cameraPosition-p),n=normalize(cross(dFdx(p),dFdy(p)));
          if(dot(n,eye)<0.)n=-n;
          float f0=pow((eta-1.)/(eta+1.),2.);
          float f=f0+(1.-f0)*pow(1.-max(0.,dot(n,eye)),5.);
          vec3 warm=vec3(.72,.29,.089)*exp(-.25*pow(p.z-1.8,2.));
          vec3 c=mix(tint*.26,atmosphere(reflect(-eye,n))*.68+warm*.4,f*.9)+warm*.065;
          gl_FragColor=vec4(c,min(.65,coat+f*.56));
          #include <colorspace_fragment>
        }`,
    });
    o.renderOrder=12;
  });

  const at=new T.Vector3(),aim=new T.Vector3(),up=new T.Vector3();
  const lastEye=new T.Vector3(Infinity,0,0),lastAim=new T.Vector3();
  let frames=0,lastAspect=-1,lastFov=-1;
  function update(time,camera){
    clock.value=time;sky.position.copy(camera.position);
    if(!mirror)return;
    camera.getWorldDirection(aim);
    const lens=lastAspect!==camera.aspect||lastFov!==camera.fov;
    const moved=lens||lastEye.distanceToSquared(camera.position)>.000005||lastAim.distanceToSquared(aim)>.000005;
    if(!moved||(!lens&&(frames++%(mobile?5:3))!==0))return;
    lastAspect=camera.aspect;lastFov=camera.fov;
    lastEye.copy(camera.position);lastAim.copy(aim);
    mcam.copy(camera);at.copy(camera.position).add(aim);
    mcam.position.y*=-1;at.y*=-1;
    up.set(0,1,0).applyQuaternion(camera.quaternion);up.y*=-1;mcam.up.copy(up);
    mcam.lookAt(at);mcam.updateMatrixWorld(true);
    vp.multiplyMatrices(mcam.projectionMatrix,mcam.matrixWorldInverse);
    const original=renderer.getRenderTarget(),planes=renderer.clippingPlanes;
    water.visible=false;sky.position.copy(mcam.position);
    renderer.clippingPlanes=[clip];renderer.setRenderTarget(mirror);
    try{renderer.render(scene,mcam)}
    finally{
      renderer.setRenderTarget(original);renderer.clippingPlanes=planes;
      water.visible=true;sky.position.copy(camera.position);
    }
    strength.value=1;
  }
  return {update,dispose(){mirror?.dispose();panorama?.dispose()}};
}
