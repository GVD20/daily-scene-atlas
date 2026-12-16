// CSS pixels, radians and logarithmic zoom. The scene policy constrains every step.
export const angleDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
export const wheelPixels=(delta,mode,page)=>delta*(mode===1?16:mode===2?page:1);
const caps=[1600,1600,2.4,3.4], cap=(v,max)=>Math.max(-max,Math.min(max,v));
export class Glide{
  constructor(){this.reset()}
  reset(){this.v=[0,0,0,0];this.last=null;this.until=0;this.count=0}
  record(t,dx,dy,zoom=0,twist=0){
    if(this.last!==null){
      const dt=(t-this.last)/1000;
      if(dt<.004)return;
      if(dt>.105){this.reset();this.last=t;return}
      const blend=1-Math.exp(-dt/.029);
      for(const [i,d] of [dx,dy,zoom,twist].entries()){
        const v=cap(d/dt,caps[i]);this.v[i]=this.count?this.v[i]+blend*(v-this.v[i]):v*.72;
      }
      this.count++;
    }
    this.last=t;
  }
  release(t){
    const age=this.last===null?1:(t-this.last)/1000;
    if(!this.count||age>.086||age<-.03){this.reset();return false}
    this.v=this.v.map(v=>v*Math.exp(-Math.max(0,age)/.052));this.until=t+395;return true;
  }
  step(t,dt){
    if(!this.until||t>this.until||dt>.11||
      Math.max(Math.abs(this.v[0]),Math.abs(this.v[1]),480*Math.abs(this.v[2]),280*Math.abs(this.v[3]))<8){
      this.reset();return null;
    }
    const k=Math.exp(-Math.min(dt,.045)/.086);
    const delta=this.v.map(v=>v*.086*(1-k));this.v=this.v.map(v=>v*k);return delta;
  }
}
export class WheelDose{
  add(delta){this.value=cap((this.value??0)+delta,1.2)}
  reset(){this.value=0}
  step(dt){
    if(Math.abs(this.value??0)<.00012){this.reset();return 0}
    const amount=this.value*(1-Math.exp(-Math.min(dt,.09)/.048));this.value-=amount;return amount;
  }
}
