/* Osaka's dynamic layer. The city is genuine geometry; static GI stays baked. */
import * as T from './vendor/engine.js';
import { trafficLane } from './cinema.js';

const direction=new T.Vector3(),point=new T.Vector3(),node=new T.Object3D();
const lampColor=new T.Color(),temp=new T.Vector3();
const padColor=new T.Color(0xffdbac),redColor=new T.Color(0xff7e62);
const toColor=v=>Array.isArray(v)?new T.Color(v[0],v[1],v[2]):new T.Color(v??'#ffd093');
const vec=(x,y,z)=>new T.Vector3(x,y,z);
const drop=new T.Matrix4().makeScale(.000001,.000001,.000001);
const allowGloss=(material,object)=>{
  const label=(material.name+' '+object.name).toLowerCase();
  return material.userData.atlasGloss??object.userData.atlasGloss??
    (/asphalt|street|road|tarm|deck|window|glass|water|puddle|rail|body/i.test(label)?.34:
      /sign|neon|lantern|trim/i.test(label)?.21:.065);
};
function makeCars(scene,groups,mobile,software){
  const lanes=groups.map(loop=>({loop,...trafficLane(loop)}));
  const cars=[];
  const count=Math.min(mobile?65:110,lanes.reduce((n,l)=>n+l.loop.cars.length,0));
  // Equal representation across lanes even with a lower mobile instance limit.
  for(let i=0;cars.length<count;i++)for(const l of lanes){
    const raw=l.loop.cars[i];
    if(raw&&cars.length<count)cars.push({...raw,lane:l,position:new T.Vector3(),forward:new T.Vector3(),active:false});
  }
  if(!count)return {cars,update(){}};
  const block=new T.BoxGeometry(1,1,1);
  const body=new T.InstancedMesh(block,new T.MeshStandardMaterial({
    color:0xffffff,metalness:.42,roughness:.34,
  }),count);
  const cabin=new T.InstancedMesh(block,new T.MeshStandardMaterial({
    color:0x364963,metalness:.62,roughness:.21,
  }),count);
  const glow=new T.MeshBasicMaterial({color:0xffffff,toneMapped:false});
  const head=new T.InstancedMesh(block,glow,count*4);
  const trail=!mobile&&!software?new T.InstancedMesh(block,
    new T.MeshBasicMaterial({color:0xffffff,toneMapped:false}),count*2):null;
  for(const o of [body,cabin,head,trail].filter(Boolean)){
    o.instanceMatrix.setUsage(T.DynamicDrawUsage);o.frustumCulled=false;scene.add(o);
  }
  cars.forEach((c,i)=>{
    body.setColorAt(i,toColor(c.color));
    const white=padColor.clone().multiplyScalar(2.5),red=redColor.clone().multiplyScalar(1.8);
    head.setColorAt(i*4,white);head.setColorAt(i*4+1,white);
    head.setColorAt(i*4+2,red);head.setColorAt(i*4+3,red);
    if(trail){const streak=red.clone().multiplyScalar(.38);trail.setColorAt(i*2,streak);trail.setColorAt(i*2+1,streak)}
  });
  function form(o,i,p,yaw,dx,dy,dz,sx,sy,sz,fade){
    if(fade<.02){o.setMatrixAt(i,drop);return}
    const a=Math.sin(yaw),b=Math.cos(yaw);
    node.position.set(p.x+dx*b+dz*a,p.y+dy,p.z-dx*a+dz*b);
    node.rotation.set(0,yaw,0);
    node.scale.set(sx*fade,sy*fade,sz*fade);node.updateMatrix();
    o.setMatrixAt(i,node.matrix);
  }
  function update(time){
    cars.forEach((c,i)=>{
      const fade=c.lane.at(time,c.offset??0,c.position,c.forward);
      const p=c.position,f=c.forward,yaw=Math.atan2(f.x,f.z);
      const length=c.length??4.05,width=c.width??1.73;
      c.active=fade>.3;
      form(body,i,p,yaw,0,.50,0,width,.65,length,fade);
      form(cabin,i,p,yaw,0,1.015,-.205,width*.82,.47,length*.53,fade);
      for(let j=0;j<4;j++){
        const x=width*.33*(j%2?1:-1),z=length*.502*(j<2?1:-1);
        form(head,i*4+j,p,yaw,x,.59,z,.29,.17,.08,fade);
        if(trail&&j>=2){
          const extent=Math.min(.86,Math.abs(c.lane.loop.speed)*.025);
          form(trail,i*2+j-2,p,yaw,x,.59,z-extent*.52,.115,.076,extent,fade);
        }
      }
    });
    for(const o of [body,cabin,head,trail].filter(Boolean))o.instanceMatrix.needsUpdate=true;
  }
  return {cars,update};
}

export async function setupOsakaLive(scene,model,item,data,dir,{mobile,software}){
  const lighting=data.lighting??{},dusk=toColor(lighting.fogColor??0x27344a);
  scene.background=dusk;
  const loader=new T.TextureLoader();
  const optional=async name=>{
    if(!name)return null;
    try{
      const t=await loader.loadAsync(dir+name);
      t.colorSpace=T.SRGBColorSpace;
      return t;
    }catch(e){
      console.warn('Optional Osaka lighting texture unavailable:',name);
      return null;
    }
  };
  const [roadMap,probe,localProbe]=await Promise.all([
    optional(item.lightmap),optional(item.reflection),optional(item.localReflection),
  ]);
  const features=makeCars(scene,data.traffic?.loops??[],mobile,software);
  // Only car bodies need PBR illumination; the city material's own bake stays intact.
  scene.add(new T.HemisphereLight(0xa7c4f2,0x7b5550,.85));
  const sky=new T.DirectionalLight(0xc1d1ed,1.65);
  sky.position.set(-30,95,120);scene.add(sky);
  const dynamic=(data.lights??[]).map((l,i)=>({...l,p:vec(...l.position),color:toColor(l.color),phase:l.phase??i*1.76}));
  const maxLights=software?2:mobile?4:6;
  const lampPos=Array.from({length:maxLights},()=>new T.Vector4());
  const lampTint=Array.from({length:maxLights},()=>new T.Vector4());
  const lampAim=Array.from({length:maxLights},()=>new T.Vector4());
  const active=features.cars.map(car=>({car,d:0})),sorted=dynamic.slice();
  const common={
    parallel:{value:0},
    practical:{value:roadMap},probe:{value:probe},localProbe:{value:localProbe},fog:{value:dusk},
    center:{value:vec(...(lighting.localProbeCenter??[0,2.15,38]))},
    radius:{value:lighting.localProbeRadius??24},probeYaw:{value:lighting.probeYaw??0},
    lampPos:{value:lampPos},lampTint:{value:lampTint},lampAim:{value:lampAim},
    mapBounds:{value:new T.Vector4(...(lighting.practicalBounds??[-166,-120,330,335]))},
  };
  function materialSetup(o,m){
    if(!m)return;
    if(m.map)m.map.anisotropy=software?1:mobile?2:4;
    const gloss=allowGloss(m,o),rough=m.userData.atlasRoughness??o.userData.atlasRoughness??.54;
    const original=m.onBeforeCompile;
    m.customProgramCacheKey=()=>['atlas-osaka-live-v1',Number(!!roadMap),Number(!!probe),Number(!!localProbe),maxLights].join('_');
    m.onBeforeCompile=(s,r)=>{
      original.call(m,s,r);
      Object.assign(s.uniforms,{
        atlasParallel:common.parallel,atlasPractical:common.practical,
        atlasProbe:common.probe,atlasLocalProbe:common.localProbe,atlasDusk:common.fog,atlasBounds:common.mapBounds,
        atlasProbeCenter:common.center,atlasProbeRadius:common.radius,atlasProbeYaw:common.probeYaw,
        atlasLightPos:common.lampPos,atlasLightTint:common.lampTint,atlasLightAim:common.lampAim,
        atlasFinish:{value:new T.Vector2(gloss,rough)},
      });
      s.vertexShader='varying vec3 atlasPos;\n'+s.vertexShader.replace('#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n atlasPos=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader=(roadMap?'#define ATLAS_STREET_FORM\n':'')+(probe?'#define ATLAS_ENV_PROBE\n':'')+
        (localProbe?'#define ATLAS_LOCAL_PROBE\n':'')+`
        #define ATLAS_LOCAL ${maxLights}
        varying vec3 atlasPos;
        uniform float atlasParallel;
        uniform sampler2D atlasPractical,atlasProbe,atlasLocalProbe;
        uniform vec3 atlasDusk,atlasProbeCenter;
        uniform float atlasProbeYaw,atlasProbeRadius;
        uniform vec4 atlasBounds,atlasLightPos[ATLAS_LOCAL],atlasLightTint[ATLAS_LOCAL],atlasLightAim[ATLAS_LOCAL];
        uniform vec2 atlasFinish;
        vec2 reflectionUV(vec3 r) {
          return vec2(fract(atan(r.z,r.x)*.15915494+.5+atlasProbeYaw/360.),asin(clamp(r.y,-1.,1.))*.31830989+.5);
        }
      `+s.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 n=normalize(cross(dFdx(atlasPos),dFdy(atlasPos)));
        vec3 ray=normalize(cameraPosition-atlasPos);
        vec3 viewAxis=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
        vec3 eye=normalize(mix(ray,viewAxis,atlasParallel));
        float gloss=atlasFinish.x,rough=atlasFinish.y;
        float horizon=1.-abs(dot(eye,n));
        float ground=pow(abs(n.y),3.)*(1.-smoothstep(9.,32.,atlasPos.y));
        // True Cycles street irradiance where present, kept separate from dynamic work.
        #ifdef ATLAS_STREET_FORM
          vec2 lm=(vec2(atlasPos.x,atlasPos.z)-atlasBounds.xy)/atlasBounds.zw;
          lm.y=1.-lm.y;
          float fade=smoothstep(0.,.10,min(min(lm.x,lm.y),min(1.-lm.x,1.-lm.y)));
          vec3 baked=texture2D(atlasPractical,clamp(lm,0.,1.)).rgb;
          float streetWeight=(1.-smoothstep(3.,32.,atlasPos.y))*(.48+.52*abs(n.y));
          outgoingLight+=baked*fade*streetWeight*(.09+.22*sqrt(max(outgoingLight,vec3(0.))+.004));
        #endif
        vec3 reflected=reflect(-eye,n);
        vec3 refl=mix(atlasDusk*.68,vec3(.27,.261,.325),smoothstep(-.16,.82,reflected.y));
        #ifdef ATLAS_ENV_PROBE
          if(gloss>.15)refl=mix(refl,texture2D(atlasProbe,reflectionUV(reflected),rough*4.).rgb,.78);
        #endif
        #ifdef ATLAS_LOCAL_PROBE
          vec3 rel=atlasPos-atlasProbeCenter;
          float localDistance=length(rel);
          if(gloss>.16&&localDistance<atlasProbeRadius){
            // Sphere-proxy parallax keeps arcade lights aligned on nearby wet paving.
            float e=dot(rel,reflected);
            float hit=-e+sqrt(max(0.,e*e+atlasProbeRadius*atlasProbeRadius-dot(rel,rel)));
            vec3 localRay=normalize(rel+reflected*hit);
            float blend=1.-smoothstep(atlasProbeRadius*.38,atlasProbeRadius,localDistance);
            refl=mix(refl,texture2D(atlasLocalProbe,reflectionUV(localRay),rough*3.5).rgb,blend);
          }
        #endif
        outgoingLight+=refl*gloss*(.034+.43*horizon*horizon)*(1.-.68*rough);
        vec3 moving=vec3(0.);
        for(int i=0;i<ATLAS_LOCAL;i++){
          vec3 L=atlasLightPos[i].xyz-atlasPos;
          float radius=atlasLightPos[i].w;
          float rr=dot(L,L);
          if(rr<radius*radius){
            vec3 l=L*inversesqrt(max(.001,rr));
            vec4 aim=atlasLightAim[i];
            float beam=mix(1.,smoothstep(.44,.96,dot(aim.xyz,-l)),aim.w);
            float attenuation=pow(max(0.,1.-sqrt(rr)/radius),2.)*beam;
            float diffuse=max(dot(n,l),0.);
            vec3 h=normalize(l+eye);
            float spec=pow(max(0.,dot(n,h)),mix(84.,9.,rough));
            vec4 tint=atlasLightTint[i];
            moving+=tint.rgb*tint.a*attenuation*(.28*diffuse+gloss*(.15+1.1*ground)*spec);
          }
        }
        outgoingLight+=moving;
        float distanceToStreet=length(cameraPosition-atlasPos);
        float haze=smoothstep(550.,2250.,distanceToStreet)*.85;
        outgoingLight=mix(outgoingLight,atlasDusk*1.20,haze);
        #include <opaque_fragment>
      `);
    };
  }
  model.traverse(o=>{
    if(!o.isMesh)return;
    if(Array.isArray(o.material))o.material=o.material.map(m=>{const x=m.clone();materialSetup(o,x);return x});
    else{ o.material=o.material.clone();materialSetup(o,o.material) }
  });
  function update(t,camera,parallel){
    common.parallel.value=parallel;
    features.update(t);
    for(let i=0;i<maxLights;i++)lampPos[i].w=0;
    sorted.sort((a,b)=>a.p.distanceToSquared(camera.position)-b.p.distanceToSquared(camera.position));
    const spots=Math.min(maxLights>>1,sorted.length);
    for(let i=0;i<spots;i++){
      const l=sorted[i],p=l.p,c=l.color;
      const w=1+.13*Math.sin(t*(l.frequency??2.2)+l.phase)+.06*Math.sin(t*4.1+l.phase*2);
      lampPos[i].set(p.x,p.y,p.z,l.distance??17);
      lampTint[i].set(c.r,c.g,c.b,(l.intensity??.5)*w);
      lampAim[i].set(0,-1,0,0);
    }
    camera.getWorldDirection(direction);
    point.copy(camera.position).addScaledVector(direction,15);
    if(direction.y<-.3&&camera.position.y>55){
      let a=-camera.position.y/direction.y;
      point.copy(camera.position).addScaledVector(direction,a);
    }
    for(const c of active)c.d=c.car.active?c.car.position.distanceToSquared(point):Infinity;
    active.sort((a,b)=>a.d-b.d);
    for(let i=spots;i<maxLights;i++){
      const c=active[i-spots]?.car;
      if(!c?.active)continue;
      const p=c.position,f=c.forward;
      temp.copy(p).addScaledVector(f,(c.length??4.05)*.50);
      lampPos[i].set(temp.x,temp.y+.64,temp.z,mobile?19:26);
      lampColor.copy(padColor);
      lampTint[i].set(lampColor.r,lampColor.g,lampColor.b,1.65);
      lampAim[i].set(f.x,-.155,f.z,1);
    }
  }
  return {update,carCount:features.cars.length};
}
