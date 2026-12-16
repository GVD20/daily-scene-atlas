/* Depth-reprojected camera motion blur; the city itself is rendered only once. */
import * as T from './vendor/engine.js';

export function createCinemaPass(renderer,mobile,lighting={}){
  const gl=renderer.getContext();
  const hdr=gl.getExtension('EXT_color_buffer_float');
  const target=new T.WebGLRenderTarget(1,1,{
    depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,type:hdr?T.HalfFloatType:T.UnsignedByteType,
  });
  const screen=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const triangle=new T.BufferGeometry().setAttribute('position',
    new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const matrix=new T.Matrix4(),previous=new T.Matrix4(),size=new T.Vector2();
  const material=new T.ShaderMaterial({
    defines:{ATLAS_TAPS:mobile?3:5,ATLAS_GLOW:mobile?2:4},depthTest:false,depthWrite:false,toneMapped:false,
    uniforms:{image:{value:target.texture},depthMap:{value:target.depthTexture},
      currentInverse:{value:matrix},lastViewProjection:{value:previous},
      pixel:{value:new T.Vector2(1,1)},maxTrail:{value:mobile?8.:16.},
      glowLimit:{value:(lighting.bloomThreshold??.76)*.68},glowStrength:{value:(lighting.bloomStrength??.48)*(mobile ? .36 : .54)}},
    vertexShader:`
      varying vec2 tex;
      void main(){tex=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      varying vec2 tex;
      uniform sampler2D image, depthMap;
      uniform mat4 currentInverse,lastViewProjection;
      uniform vec2 pixel;
      uniform float maxTrail,glowLimit,glowStrength;
      vec3 luminous(vec2 p){
        vec3 col=texture2D(image,clamp(p,.5*pixel,1.-.5*pixel)).rgb;
        float value=dot(col,vec3(.2126,.7152,.0722));
        return col*smoothstep(glowLimit,glowLimit+.33,value);
      }
      void main(){
        vec3 sharp=texture2D(image,tex).rgb;
        float depth=texture2D(depthMap,tex).x;
        if(depth>=.9999999){gl_FragColor=vec4(sharp,1.);}
        else{
          vec4 world=currentInverse*vec4(tex*2.-1.,depth*2.-1.,1.);
          vec4 was=lastViewProjection*world; // homogeneous; no divide by world.w needed
          vec2 delta=was.w>1.e-6?(was.xy/was.w*.5+.5)-tex:vec2(0.);
          float len=length(delta/pixel);
          delta*=min(1.,maxTrail/max(.001,len));
          if(len>.42){
            vec3 sum=sharp*1.45;
            float total=1.45;
            for(int i=0;i<ATLAS_TAPS;i++){
              float w=float(i)/float(ATLAS_TAPS-1)-.32;
              vec2 p=tex+w*delta;
              vec2 safe=clamp(p,.5*pixel,1.-.5*pixel);
              float other=texture2D(depthMap,safe).x;
              // Protect silhouette edges, especially warm signage against the sky.
              float err=abs(other-depth);
              float allow=max(1.e-6,(1.-depth)*.16);
              float weight=(1.-smoothstep(allow,6.*allow,err))*(1.-.53*abs(w));
              sum+=texture2D(image,safe).rgb*weight;
              total+=weight;
            }
            sharp=sum/total;
          }
          gl_FragColor=vec4(sharp,1.);
        }
        vec3 aura=luminous(tex+vec2(2.3,0.)*pixel)+luminous(tex-vec2(2.3,0.)*pixel);
        #if ATLAS_GLOW > 2
          aura+=luminous(tex+vec2(0.,2.3)*pixel)+luminous(tex-vec2(0.,2.3)*pixel);
        #endif
        gl_FragColor.rgb+=aura*(glowStrength/float(ATLAS_GLOW));
        #include <colorspace_fragment>
      }
    `,
  });
  const screenMesh=new T.Mesh(triangle,material);
  screenMesh.frustumCulled=false;screen.add(screenMesh);
  return {
    render(scene,camera,before){
      renderer.getDrawingBufferSize(size);
      if(target.width!==size.x||target.height!==size.y)target.setSize(size.x,size.y);
      material.uniforms.pixel.value.set(1/size.x,1/size.y);
      matrix.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse);
      previous.multiplyMatrices(before.projectionMatrix,before.matrixWorldInverse);
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      renderer.setRenderTarget(null);
      renderer.render(screen,ortho);
    },
    dispose(){target.dispose();triangle.dispose();material.dispose()},
  };
}
