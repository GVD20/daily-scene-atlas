// This pass keeps the original Pantheon sun vector. Ambient and diffuse
// irradiance are Cycles vertex bakes; small-scale relief comes from the
// tangent normal maps. Integrated dust is evaluated on camera rays in metres.
import * as T from './vendor/engine.js';
const vertexShader=`
varying vec3 p, baked;
varying vec2 tile;
uniform mat3 transformUV;
void main(){
  p=(modelMatrix*vec4(position,1.)).xyz;
  baked=color.rgb; tile=(transformUV*vec3(uv,1.)).xy;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const fragmentShader=`
varying vec3 p,baked;
varying vec2 tile;
uniform sampler2D albedo,relief;
uniform float metal,rough;
uniform bool floorTile;
const vec2 slope=vec2(.478,-.437);
vec2 offset(vec3 a){return a.xz-slope*(43.62-a.y);}
float dust(vec3 a,vec3 b){
  vec2 o=offset(a),v=offset(b)-o;
  float vv=max(.0001,dot(v,v)),t=-dot(o,v)/vv;
  float r=4.409*4.409-dot(o+t*v,o+t*v);
  float h=sqrt(max(r,0.)/vv);
  return max(0.,min(1.,t+h)-max(0.,t-h))*length(a-b);
}
void main(){
  vec3 dx=dFdx(p),dy=dFdy(p);
  vec3 normal=normalize(cross(dx,dy));
  vec2 du=dFdx(tile),dv=dFdy(tile);
  vec3 x=cross(dy,normal),y=cross(normal,dx);
  vec3 T=x*du.x+y*dv.x,B=x*du.y+y*dv.y;
  float inv=inversesqrt(max(max(dot(T,T),dot(B,B)),1.e-12));
  vec3 nm=texture2D(relief,tile).xyz*2.-1.;
  vec3 n=normalize(normal+inv*(nm.x*T+nm.y*B)*.66);
  vec3 stone=texture2D(albedo,tile).rgb;
  vec3 eye=normalize(cameraPosition-p);
  vec3 L=normalize(vec3(-.478,1.,.437));
  float radius=length(offset(p));
  float daylight=(1.-smoothstep(4.,4.68,radius))*max(dot(n,L),0.);
  float sky=.5+.5*dot(n,normalize(vec3(0.,42.,0.)-p));
  float high=smoothstep(10.,22.,p.y);
  vec3 ambient=mix(vec3(.38,.325,.278),vec3(.37,.47,.60),high);
  vec3 light=baked*ambient*(.38+.82*sky);
  float warm=exp(-.019*dot(p-vec3(0.,4.,-22.),p-vec3(0.,4.,-22.)));
  light+=vec3(.38,.16,.032)*warm*max(.18,baked.r);
  light+=vec3(.30,.17,.08)*exp(-.028*radius*radius)*baked;
  vec3 halfRay=normalize(L+eye);
  float spec=pow(max(0.,dot(n,halfRay)),9./(rough+.06));
  vec3 sun=vec3(1.,.725,.42);
  vec3 rgb=stone*(light+sun*daylight*(6.7+3.2*baked.r));
  rgb+=sun*(.015+.32*daylight)*spec*(1.-rough)*(.5+2.*metal);
  if(floorTile){
    float edge=1.-.62*smoothstep(14.,22.,length(p.xz));
    rgb=stone*vec3(.178,.189,.194)*edge;
    vec3 ray=reflect(-eye,n);
    vec2 spot=p.xz+ray.xz*(43.62/max(.001,ray.y));
    rgb+=vec3(1.,.78,.52)*(.02+.18*pow(1.-eye.y,4.))*exp(-.006*dot(spot,spot));
    rgb+=vec3(.05,.025,.01)*exp(-.006*dot(p.xz-vec2(13.,-10.),p.xz-vec2(13.,-10.)));
  }
  rgb+=vec3(1.,.73,.43)*(.026*dust(cameraPosition,p));
  rgb=rgb/(1.+rgb*.85);
  gl_FragColor=vec4(rgb,1.);
  #include <colorspace_fragment>
}`;
export async function applyLighting(scene,model,config,software,dir,renderer){
  if(config.lighting==='pantheon'){
    scene.background=new T.Color(0xfffbed);
    model.traverse(o=>{
      if(!o.isMesh||!o.material.map)return;
      const m=o.material;
      m.map.updateMatrix();
      m.map.anisotropy=software?1:4;
      o.material=new T.ShaderMaterial({vertexShader,fragmentShader,
        side:T.DoubleSide,vertexColors:true,uniforms:{
          transformUV:{value:m.map.matrix},albedo:{value:m.map},relief:{value:m.normalMap},
          metal:{value:m.metalness},rough:{value:m.roughness},floorTile:{value:m.name==='Pavement'}
        }});
    });
  }else if(config.lighting==='observatory'){
    const sky=await new T.TextureLoader().loadAsync(dir+config.panorama);
    sky.mapping=T.EquirectangularReflectionMapping;
    sky.colorSpace=T.SRGBColorSpace;
    scene.background=sky;
    scene.environment=sky;
    scene.backgroundRotation.y=(config.skyYaw??0)*Math.PI/180;
    scene.environmentRotation.copy(scene.backgroundRotation);
    scene.environmentIntensity=.74;
    const sun=new T.DirectionalLight(0xffb47c,3.6);
    sun.target.position.set(4,0,0);
    sun.position.set(-38,12,-4);
    sun.castShadow=true;
    sun.shadow.mapSize.set(software?512:1024,software?512:1024);
    Object.assign(sun.shadow.camera,{left:-17,right:17,top:18,bottom:-19,near:.5,far:79});
    sun.shadow.bias=-.00025;
    sun.shadow.normalBias=.08;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.autoUpdate=false;
    renderer.shadowMap.needsUpdate=true;
    scene.add(sun.target);
    const blue=new T.DirectionalLight(0xaac0ff,.55);
    blue.position.set(.4,.38,.68);
    scene.add(sun,blue,new T.HemisphereLight(0xe2dfff,0x706579,1.02));
    model.traverse(o=>{
      if(!o.isMesh)return;
      o.castShadow=true;o.receiveShadow=true;
      const m=o.material;
      if(m.map)m.map.anisotropy=software?1:4;
      m.onBeforeCompile=shader=>{
        shader.vertexShader='varying vec3 atlasPos;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
          '#include <worldpos_vertex>\n atlasPos=(modelMatrix*vec4(transformed,1.)).xyz;');
        shader.fragmentShader='varying vec3 atlasPos;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
          float cloudHeight=-4.8+.6*sin(atlasPos.x*.62)*cos(atlasPos.z*.4)
            +.43*sin(atlasPos.x*.27+atlasPos.z*.29);
          float veil=(1.-smoothstep(cloudHeight-3.7,cloudHeight+1.1,atlasPos.y))*.89;
          outgoingLight=mix(outgoingLight/(1.+outgoingLight*.35), vec3(.31,.385,.55),veil);
          #include <opaque_fragment>`);
      };
    });
  }else if(config.lighting==='osaka'){
    const map=await new T.TextureLoader().loadAsync(dir+config.lightmap);
    map.colorSpace=T.SRGBColorSpace;
    const dusk=new T.Color(0x26334b);
    scene.background=dusk;
    model.traverse(o=>{
      if(!o.isMesh)return;
      const m=o.material;
      m.onBeforeCompile=shader=>{
        shader.uniforms.atlasPractical={value:map};
        shader.uniforms.atlasDusk={value:dusk};
        shader.vertexShader='varying vec3 atlasPos;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
          '#include <worldpos_vertex>\n atlasPos=(modelMatrix*vec4(transformed,1.)).xyz;');
        shader.fragmentShader='varying vec3 atlasPos; uniform sampler2D atlasPractical; uniform vec3 atlasDusk;\n'+
          shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec2 lm=vec2((atlasPos.x+166.)/330.,(-atlasPos.z+215.)/335.);
          float boxFade=smoothstep(0.,.10,min(min(lm.x,lm.y),min(1.-lm.x,1.-lm.y)));
          vec3 baked=texture2D(atlasPractical,clamp(lm,0.,1.)).rgb;
          vec3 n=normalize(cross(dFdx(atlasPos),dFdy(atlasPos)));
          float streetWeight=(1.-smoothstep(3.,32.,atlasPos.y))*(.48+.52*abs(n.y));
          vec3 practical=baked*boxFade*streetWeight*(.09+.22*sqrt(outgoingLight+.004));
          vec3 graded=outgoingLight+practical;
          float distanceToStreet=length(cameraPosition-atlasPos);
          float haze=smoothstep(550.,2250.,distanceToStreet)*.85;
          outgoingLight=mix(graded,atlasDusk*1.28,haze);
          #include <opaque_fragment>`);
      };
    });
  }else{
    scene.background=new T.Color(config.sky||'#e4e8ec');
    const sun=new T.DirectionalLight(0xffefcd,config.sunPower??2);
    sun.position.fromArray(config.sunPosition||[4,8,4]);
    scene.add(sun,new T.HemisphereLight(0xf0f4ff,0xd4c7b2,config.ambient??1.8));
  }
}
