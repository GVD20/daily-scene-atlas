"""Before Noon. An architectural study after Rome's Pantheon.
Run with Blender 5.3, background mode. Extra args after --: main, detail, ao, both (full set), preview, preview-detail, preview-ao.
All geometry and materials are generated in this file; there are no linked assets.
"""
import bpy, os, sys, time, math, random
from math import sin,cos,pi,tau,sqrt,asin,acos,atan2
from mathutils import Vector
t0=time.monotonic(); root=os.path.dirname(os.path.realpath(__file__))
os.chdir(root)
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
mode=args[0] if args else 'both'
preview=mode.startswith('preview')
random.seed(1281)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.render.engine='CYCLES'
sc.cycles.device='CPU'
sc.cycles.use_denoising=True
sc.cycles.samples=5 if preview else 18
sc.cycles.max_bounces=3 if preview else 5
sc.cycles.diffuse_bounces=2 if preview else 3
sc.cycles.glossy_bounces=1
sc.cycles.volume_bounces=0
sc.cycles.sample_clamp_indirect=8
sc.cycles.use_adaptive_sampling=True
sc.cycles.adaptive_threshold=0.055
sc.cycles.adaptive_min_samples=4 if preview else 7
sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.render.image_settings.color_depth='8'
sc.render.image_settings.color_mode='RGB'
sc.render.film_transparent=False
sc.render.compositor_device='CPU'
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.view_settings.exposure=1.42
sc.render.use_persistent_data=True
bpy.context.preferences.filepaths.save_version=0
def log(*args):
    print(f'[{time.monotonic()-t0:.1f} s]', *args, flush=True)

def mat(name,base,rough=.55,contrast=.25,freq=2.4,veins=0,metal=0,glow=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    n=m.node_tree.nodes;l=m.node_tree.links.new
    bs=n.get('Principled BSDF')
    bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
    m.diffuse_color=(*base,1)
    bs.inputs['Base Color'].default_value=(*base,1)
    if glow:
        bs.inputs['Emission Color'].default_value=(*base,1)
        bs.inputs['Emission Strength'].default_value=glow
    if contrast:
        def node(tp,x,y):
            b=n.new(tp);b.location=x,y;return b
        tex=node('ShaderNodeTexCoord',-1170,180).outputs['Object']
        def noise(x,y,s,k,d):
            a=node('ShaderNodeTexNoise',x,y)
            a.inputs['Scale'].default_value=s;a.inputs['Detail'].default_value=k
            a.inputs['Roughness'].default_value=.67
            if d:a.inputs['Distortion'].default_value=d
            l(tex,a.inputs['Vector']);return a.outputs[0]
        stone=noise(-900,200,freq,6,veins)
        ramp=node('ShaderNodeValToRGB',-610,200);cr=ramp.color_ramp
        stops=[(.27,1-contrast),(.47,1-contrast*.16),(.65,1+contrast*.78),(.8,1+contrast)]
        if veins:stops.extend([(.416,1-contrast*.3),(.425,1-contrast*.84),(.432,1+contrast*.35),(.56,1+contrast*.25),(.572,1+contrast*.67)])
        for i,(pos,k) in enumerate(stops):
            a=cr.elements[i] if i<2 else cr.elements.new(pos);a.position=pos
            a.color=(*(v*k for v in base),1)
        l(stone,ramp.inputs[0])
        micro=noise(-890,-220,22 if not veins else 14,3,0)
        mix=node('ShaderNodeMixRGB',-270,210)
        mix.blend_type='MULTIPLY';mix.inputs[0].default_value=.21
        l(ramp.outputs[0],mix.inputs[1]);l(micro,mix.inputs[2]);l(mix.outputs[0],bs.inputs['Base Color'])
        bump=node('ShaderNodeBump',-300,-200)
        bump.inputs['Strength'].default_value=.25 if not veins else .14
        bump.inputs['Distance'].default_value=.012 if not veins else .004
        l(micro,bump.inputs['Height']);l(bump.outputs[0],bs.inputs['Normal'])
    return m
plaster=mat('01 • Weathered pozzolana',(.455,.424,.37),.83,.264,2.9)
shadow=mat('02 • Soot and lime',(.32,.29,.25),.84,.25,2.9)
pale=mat('03 • Travertino',(.69,.56,.42),.58,.28,2.6)
white=mat('04 • Carrara',(.74,.664,.554),.36,.34,.92,1.9)
honey=mat('05 • Giallo antico',(.46,.314,.19),.36,.49,.94,2.1)
grey=mat('06 • Bardiglio',(.19,.191,.176),.38,.58,1.34,2.2)
green=mat('07 • Verde antico',(.057,.107,.097),.30,.83,1.4,3.5)
red=mat('08 • Rosso antico',(.224,.069,.044),.34,.68,1.12,2.5)
pink=mat('09 • Breccia',(.455,.326,.25),.42,.48,1.06,1.8)
dark=mat('10 • Basalt',(.045,.037,.028),.52,.18,4)
gold=mat('11 • Fire gilding',(.78,.432,.123),.31,.15,3,0,.7)
brass=mat('12 • Old bronze',(.23,.104,.036),.41,.24,3,0,.63)
wood=mat('13 • Walnut',(.072,.024,.01),.46,.34,3)
floorIvory=mat('14 • Luni, honed',(.61,.52,.39),.23,.31,.9,1.8)
floorRed=mat('15 • Porphyry, honed',(.238,.068,.045),.21,.73,3.6,2.2)
floorGreen=mat('16 • Serpentine, honed',(.072,.119,.107),.22,.8,1.6,2.7)
floorGrey=mat('17 • Egyptian granite',(.265,.25,.212),.24,.7,3,1.8)
flame=mat('18 • Votives',(1,.36,.047),.4,0,glow=65)

# Mesh batches, grouped by architectural component
class Batch:
    def __init__(self):self.v=[];self.f=[];self.m={};self.idx=[]
    def poly(self,m,vs):
        start=len(self.v);self.v.extend(vs);self.f.append(tuple(range(start,start+len(vs))))
        self.idx.append(self.m.setdefault(m,len(self.m)))
    def flush(self,name):
        me=bpy.data.meshes.new(name);me.from_pydata(self.v,[],self.f)
        for m in self.m:me.materials.append(m)
        me.polygons.foreach_set('material_index',self.idx);me.update()
        ob=bpy.data.objects.new(name,me);sc.collection.objects.link(ob)
        self.__init__();return ob
B=Batch()
q=B.poly
def P(a,r,z):return (r*sin(a),r*cos(a),z)
def T(a,x,y,z):return (x*cos(a)+y*sin(a),y*cos(a)-x*sin(a),z)
def join(m,c1,c2):
    for i in range(len(c1)-1):q(m,[c1[i],c1[i+1],c2[i+1],c2[i]])
def block(m,a,x,y,z,w,d,h,sl=0):
    v=[T(a,x+u*w/2,y+t*d/2,z+f*h/2+sl*u*w/2) for f in [-1,1] for u,t in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    for ids in [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]:q(m,[v[i] for i in ids])
def curve(r,z,l=-pi,u=pi,n=None):
    n=n or max(2,round((u-l)*70))
    return [P(l+(u-l)*i/n,r,z) for i in range(n+1)]
def arc(m,r,z,z2,l=-pi,u=pi,n=None):
    join(m,curve(r,z,l,u,n),curve(r,z2,l,u,n))
def band(m,r,rb,z,z2,l=-pi,u=pi,n=None):
    lists=[curve(s,t,l,u,n) for s,t in [(rb,z),(r,z),(r,z2),(rb,z2)]]
    for i in range(3):join(m,lists[i],lists[i+1])
    for i in (0,-1):q(m,[L[i] for L in lists])
def roundel(m,a,x,y,z,r,h,n=32):
    c=[T(a,x+r*cos(tau*i/n),y+r*sin(tau*i/n),z) for i in range(n+1)]
    u=[(X,Y,Z+h) for X,Y,Z in c]
    join(m,c,u);q(m,u[:-1]);q(m,c[:-1][::-1])
def frame(m,a,x,y,z,w,h,t,d=.09):
    for i in (-1,1):
        block(m,a,x+i*(w-t)/2,y,z,t,d,h)
        block(m,a,x,y,z+i*(h-t)/2,w-2*t,d,t)
def arch(m,a,x,y,z,r1,r2,d,l=0,u=pi,n=56):
    def cr(r,dy):return [T(a,x+r*cos(l+(u-l)*i/n),y+dy,z+r*sin(l+(u-l)*i/n)) for i in range(n+1)]
    L=[cr(r1,d),cr(r1,0),cr(r2,0),cr(r2,d)]
    for i in range(3):join(m,L[i],L[i+1])
    for i in (0,-1):q(m,[c[i] for c in L])
def disk(m,a,x,y,z,r,n=40):q(m,[T(a,x+r*cos(tau*i/n),y,z+r*sin(tau*i/n)) for i in range(n)])
R=21.65
# 140 tapered, four-stepped coffers carved into a spherical shell.
def S(a,t,d=0):return P(a,(R+d)*cos(t),R+(R+d)*sin(t))
step=tau/28
def rim(a,l,h,dx,dz,d):
    x1=a+dx;x2=a+step-dx;t1=l+dz;t2=h-dz
    corners=[(x1,t1),(x2,t1),(x2,t2),(x1,t2),(x1,t1)]
    edges=[]
    for (aa,tt),(ab,tb) in zip(corners,corners[1:]):
        edges += [S(aa+(ab-aa)*i/5,tt+(tb-tt)*i/5,d) for i in range(5)]
    return edges+[edges[0]]
levels=[.033,.257,.459,.642,.804,.945]
for row,(l,h) in enumerate(zip(levels,levels[1:])):
    dh=h-l
    for k in range(28):
        a=(k-.5)*step
        def edge(f,d):return rim(a,l,h,f*step,dh*f,d)
        prev=edge(0,0)
        for j in range(4):
            f=.108+j*.043
            dep=dh*R*.047
            for ff,depth,m in [(f,j*dep,plaster),(f+.004,j*dep+.023,pale),(f+.008,(j+1)*dep,shadow if j>1 else plaster)]:
                nxt=edge(ff,depth);join(m,prev,nxt);prev=nxt
        q(shadow,prev[:-1])
B.flush('01  |  Lacunaria  ·  5 rows × 28 stepped cavities')
lt=acos(4.45/R);lip=R+sqrt(R*R-4.45**2)
for l,u,n in [(0,levels[0],2),(levels[-1],lt,32)]:
    for i in range(n):
        a=l+(u-l)*i/n;b=l+(u-l)*(i+1)/n
        join(plaster,curve(R*cos(a),R+R*sin(a),n=280),curve(R*cos(b),R+R*sin(b),n=280))
for r,z,h,m in [(4.61,-.08,.06,pale),(4.54,-.02,.1,brass),(4.45,.08,.16,gold),(4.45,.24,.57,grey),(4.42,.81,.08,brass),(4.39,.89,.05,gold)]:
    band(m,r,r+.25,lip+z,lip+z+h,n=200)
B.flush('02  |  Calotte and bronze oculus  ·  8.90 m')
log('Dome ready')
# Opus sectile: alternating round and square porphyry and serpentine fields
pitch=3.59
for i in range(-8,9):
 for j in range(-8,9):
    x=i*pitch;y=j*pitch
    if x*x+y*y>31**2:continue
    circ=(i+j)%2
    def outline(r,c=False,dz=0):
        p=[]
        for k in range(65):
            t=tau*k/64;u,v=cos(t),sin(t)
            b=r if c else r/max(abs(u),abs(v))
            p.append((x+u*b,y+v*b,dz))
        return p
    m=(floorRed if i%2 else floorGreen) if circ else (floorGrey if i%2 else floorRed)
    last=outline(pitch/2,False,-.014)
    for f,c,ma in [(.496,0,dark),(.431,0,floorGrey),(.421,0,floorGreen),(.349,circ,floorIvory),(.337,circ,floorGrey),(.322,circ,floorIvory)]:
        nxt=outline(f*pitch,c,-.009 if f==.337 else 0);join(ma,last,nxt);last=nxt
    q(m,last[:-1])
B.flush('03  |  Opus sectile  ·  marble pavement')
# Cylindrical drum, springing cornices, flanking exedrae
bay=pi/4; half=bay/2; w=.236; Y=R*cos(w);W=R*sin(w);cz=12.5
def column(a,x,y,z,h,m,mini=False):
    s=h/10.7;r=.598*s
    def level(f):return z+s*f
    block(white,a,x,y,level(.18),1.58*s,1.58*s,.36*s)
    for rad,f,t,ma in [(.76,.35,.1,grey),(.755,.45,.19,white),(.68,.64,.11,pale),(.73,.75,.14,white),(.642,.89,.062,gold),(.553,9.10,.11,gold),(.59,9.21,.12,pale),(.66,9.33,.29,white),(.73,9.62,.32,white),(.80,9.94,.34,pale),(.84,10.28,.11,white)]:
        roundel(ma,a,x,y,level(f),rad*s,t*s,n=24)
    N=20 if not mini else 16
    def shaft(f,b):
        c=[]
        for k in range(N):
            for du,dr in ((0,1),(.14,1),(.36,.963),(.56,.941),(.76,.963),(.97,1)):
                t=tau*(k+du)/N
                c.append(T(a,x+r*b*dr*cos(t),y+r*b*dr*sin(t),level(f)))
        return c+[c[0]]
    join(m,shaft(.95,1),shaft(9.1,.88))
    for j in range(8):
        t=tau*j/8
        for f,rad,b in [(9.25,.58,0),(9.61,.71,.35)]:
            ct=t+b
            def leaf(d,v,lift):return T(a,x+s*(d*cos(ct)-v*sin(ct)),y+s*(d*sin(ct)+v*cos(ct)),level(f+lift))
            c=leaf(rad+.14,0,.32)
            edge=[leaf(rad-.03,0,0),leaf(rad+.05,.16,.28),leaf(rad+.18,.14,.44),leaf(rad+.22,0,.47),leaf(rad+.18,-.14,.44),leaf(rad+.05,-.16,.28),leaf(rad-.03,0,0)]
            for p,pp in zip(edge,edge[1:]):q(white,[p,pp,c])
    for sgn in (-1,1):
        for side in (-1,1):
            roundel(white,a,x+sgn*.69*s,y+side*.64*s,level(10.05),.187*s,.32*s,n=10)
            disk(pale,a,x+sgn*.68*s,y+side*.65*s-.193*s,level(10.14),.177*s,n=14)
    block(white,a,x,y,level(10.49),1.85*s,1.85*s,.21*s)
    block(pale,a,x,y,level(10.645),1.97*s,1.97*s,.11*s)
def pediment(a,x,y,z,w,h,m,tri=True):
    if tri:
        q(m,[T(a,x-w/2,y,z),T(a,x+w/2,y,z),T(a,x,y,z+h)])
        for sgn in (-1,1):
            for zz,d,t,ma in [(0,.1,.14,white),(.112,.175,.072,pale),(-.14,.056,.065,honey)]:
                block(ma,a,x+sgn*w/4,y-d,z+h/2+zz,w/2+.13,d*2+.16,t,-sgn*h*2/w)
    else:
        rr=w*w/(8*h)+h/2;t=acos(w/(2*rr));Z=z+h-rr
        q(m,[T(a,x+rr*cos(t+(pi-2*t)*i/36),y,Z+rr*sin(t+(pi-2*t)*i/36)) for i in range(37)])
        arch(white,a,x,y-.18,Z,rr-.11,rr+.1,.3,t,pi-t)
        arch(pale,a,x,y-.23,Z,rr+.1,rr+.16,.35,t,pi-t)
    for off,t,ma,d in [(-.31,.20,m,.19),(-.19,.08,white,.21),(-.08,.14,pale,.26),(.016,.055,honey,.29)]:
        block(ma,a,x,y-d/2,z+off,w+.18,d+.2,t)
def curveframe(a,r,xspan,z,h,t,m):
    band(m,r,r+.135,z-h/2,z-h/2+t,a-xspan,a+xspan)
    band(m,r,r+.135,z+h/2-t,z+h/2,a-xspan,a+xspan)
    for k in (-1,1):
        ax=a+k*(xspan-t/(2*r));band(m,r,r+.135,z-h/2+t,z+h/2-t,ax-t/(2*r),ax+t/(2*r))
for k in range(8):
    a=k*bay; b=a+half
    # Continuous stonework between the eight structural openings
    arc(pink,R,0,10.7,a+w,a+bay-w)
    for z,h,r,m in [(0,.46,21.4,grey),(.46,.14,21.32,pale),(.6,3.88,21.62,grey),(4.48,.095,21.48,pale),(4.575,.25,21.59,green),(4.825,.10,21.5,pale),(8.8,.24,21.56,grey),(9.04,.09,21.52,pale),(10.32,.38,21.58,pale)]:
        band(m,r,21.68,z,z+h,a+w,a+bay-w)
    for sgn in (-1,1):
        c=b+sgn*.101
        for z,h,m in [(2.57,3.38,red),(6.85,3.13,honey),(9.68,1.21,green)]:
            band(m,21.55,21.68,z-h/2,z+h/2,c-.032,c+.032)
            curveframe(c,21.46,.033,z,h,.114,white)
        disk(grey,c,0,21.44,7.82,.54)
        arch(white,c,0,21.37,7.82,.51,.57,.1,0,tau,32)
        disk(red,c,0,21.35,7.82,.34)
    # Secondary aedicules
    block(grey,b,0,21.19,1.02,4.6,.89,2.04)
    for z,hh,mm,ww in [(.21,.42,grey,4.9),(.49,.15,white,4.7),(1.76,.12,white,4.64),(1.95,.18,pale,4.8)]:
        block(mm,b,0,20.92,z,ww,1.04,hh)
    block(red,b,0,21.24,4.30,2.77,.48,4.51);frame(white,b,0,20.93,4.3,2.69,4.39,.14,.15)
    block(dark,b,0,20.916,4.25,2.11,.076,3.91)
    frame(brass,b,0,20.855,4.28,2.09,3.99,.066,.12)
    disk(gold,b,0,20.8,4.85,.68)
    disk(red,b,0,20.78,4.85,.641)
    for f,h,t in [(4.4,2.32,.1),(4.85,.1,1.15)]:
        block(gold,b,0,20.68,f,t,.11,h)
    for sgn in (-1,1):column(b,sgn*1.58,20.55,2.02,4.64,red if k%2 else honey,True)
    block(green,b,0,20.65,6.84,4.31,1.04,.35)
    pediment(b,0,20.27,7.33,4.57,.97,green,k%2)
    for sgn in (-1,1):
        x=sgn*(W+.39)
        block(honey,a,x,Y-.07,5.35,.98,.74,10.7)
        for z,h,ww,dd,m in [(.35,.7,1.54,.99,white),(9.75,.22,1.22,1.1,pale),(10.10,.52,1.52,1.13,white),(10.5,.4,1.82,1.35,pale)]:block(m,a,x,Y-.21,z,ww,dd,h)
    if k%4:
        # Deep chapels with paired full-height freestanding columns
        block(grey,a,0,25.65,5.35,11,.3,10.7)
        block(dark,a,0,23.1,10.74,10.5,5.4,.1)
        for side in (-1,1):
            block(pink,a,side*(W+.15),23.27,5.35,.32,4.68,10.7)
            column(a,side*1.84,Y-.54,0,10.7,honey if k%2 else pink)
        for j in range(-2,3):
            block(red if j else dark,a,2*j,25.42,5.27,1.82,.08,8.98)
            frame(pale,a,j*2,25.26,5.27,1.94,9,.112)
        for z,t,m in [(.14,.28,grey),(.36,.16,white),(.47,.065,brass)]:
            block(m,a,0,22.97,z,10.34,5.14,t)
        for j in range(23):
            block(brass,a,(j-11)*.448,22.4,1.12,.069,.067,1.4)
        for z in (.58,1.71,1.81):block(brass,a,0,22.4,z,10.32,.085,.07)
        block(white,a,0,23.54,1.37,3.57,1.15,1.65)
        block(pale,a,0,23.54,2.23,3.93,1.38,.14)
        block(red,a,0,23.54,2.56,2.86,.85,.49)
        continue
    # Principal exedra. Semicircular, lined with warm polished marble.
    def cap(t,f):return T(a,W*cos(t)*cos(f),Y+W*sin(t)*cos(f),cz+W*sin(f))
    for i in range(15):
        t=pi*i/15;u=t+pi/15
        for z,h,m in [(0,2.16,wood),(2.16,6.94,pink if i%2==0 else grey),(9.1,1.61,pale),(10.71,1.79,red)]:
            L=[[T(a,W*cos(t+j*(u-t)/4),Y+W*sin(t+j*(u-t)/4),v) for j in range(5)] for v in (z,z+h)]
            join(m,L[0],L[1])
        for j in range(14):
            l=pi*j/28;r=pi*(j+1)/28
            join(honey if (j+i)%2 else pink,[cap(t,l),cap((u+t)/2,l),cap(u,l)],[cap(t,r),cap((u+t)/2,r),cap(u,r)])
    for z,r,h,m in [(2.04,W-.12,.16,white),(8.96,W-.14,.16,pale),(10.5,W-.31,.24,white),(10.74,W-.42,.16,pale),(12.04,W-.32,.17,pale),(12.21,W-.43,.29,white)]:
        def L(rd,Z):return [T(a,rd*cos(pi*j/80),Y+rd*sin(pi*j/80),Z) for j in range(81)]
        join(m,L(W,z),L(r,z));join(m,L(r,z),L(r,z+h));join(m,L(r,z+h),L(W,z+h))
    for sgn in (-1,1):column(a,sgn*(W+.05),Y-.65,0,10.7,pink)
    for z,wid,dep,h,m in [(.12,9.6,4.65,.24,grey),(.36,8.5,4.31,.24,pale),(.56,7.73,3.69,.16,white),(1.5,5.1,1.7,1.76,red),(2.41,5.41,1.96,.16,white),(2.72,4.4,.95,.46,honey)]:
        block(m,a,0,Y+1.65,z,wid,dep,h)
    frame(gold,a,0,Y+.77,1.51,4.98,1.59,.105)
    block(gold,a,0,Y+2.08,4.26,.092,.1,2.77)
    block(gold,a,0,Y+2.08,4.78,1.36,.12,.108)
    for j in (-2,-1,1,2):
        roundel(gold,a,j*.94,Y+1.11,2.48,.062,.86)
        roundel(white,a,j*.94,Y+1.11,3.34,.054,.49)
        roundel(flame,a,j*.94,Y+1.11,3.83,.032,.122)
    for z,wid,h,m in [(6.26,2.13,3.13,green),(6.26,1.93,2.91,red)]:
        block(m,a,0,Y+4.77,z,wid,.24,h);frame(gold,a,0,Y+4.60,z,wid,h,.095)
    disk(gold,a,0,Y+4.45,6.32,.48)
    # Rosette medallions set in the semi-dome, with tiny octagonal edge tiles.
    for count,f,rr in [(9,.218,.682),(6,.632,.704),(3,1.077,.65)]:
        for j in range(count):
            t=(j+.5)*pi/count
            def J(x,y,d):
                pt=((W-d)*cos(t)*cos(f)-x*sin(t)-y*sin(f)*cos(t),(W-d)*sin(t)*cos(f)+x*cos(t)-y*sin(f)*sin(t),(W-d)*sin(f)+y*cos(f))
                return T(a,pt[0],Y+pt[1],cz+pt[2])
            def ornament(r,d,n=8):
                return [J(rr*r*cos(tau*(i+.5)/n),rr*r*sin(tau*(i+.5)/n),d) for i in range(n+1)]
            c=ornament(1.0,.104)
            for r,d,m in [(.93,.119,gold),(.8,.113,green),(.71,.127,gold),(.55,.13,grey),(.45,.14,green),(.3,.145,red),(.13,.15,gold)]:
                d2=ornament(r,d);join(m,c,d2);c=d2
            q(gold,c[:-1])
            for r in range(8):
                b=tau*r/8
                q(honey,[J(rr*u*cos(ang),rr*u*sin(ang),.164) for u,ang in [(.24,b),(.53,b+.19),(.695,b),(.53,b-.19)]])
    for j in range(21):
        if 8<j<12:continue
        t=(j+.5)*pi/21
        x=(W-.38)*cos(t);y=Y+(W-.38)*sin(t)
        block(wood,a,x,y,1.65,.62,.38,3.3)
        block(brass,a,x,y,3.34,.63,.41,.1)
        roundel(wood,a,x,y,3.36,.112,.4,n=8)
        roundel(gold,a,x,y,3.76,.056,.13,n=8)
    for j in range(32):
        t=tau*j/32
        q(gold,[T(a,r*cos(th),Y+4.425,6.32+r*sin(th)) for r,th in [(.39,t-.07),(.7 if j%2 else .85,t),(.39,t+.07)]])
    disk(brass,a,0,Y+4.391,6.32,.382)
    disk(gold,a,0,Y+4.371,6.32,.326)
    block(red,a,0,Y+4.344,6.32,.069,.06,.516)
    block(red,a,0,Y+4.344,6.36,.387,.06,.064)
B.flush('04  |  Order I  ·  chapels, fluted colonnade and aedicules')
log('Lower drum ready')
# Second order, framed attic windows and spandrels
for k in range(8):
    a=k*bay;b=a+bay/2
    l=a+(w if k%4==0 else 0);u=a+bay-(w if (k+1)%4==0 else 0)
    for z,h,r,m in [(10.68,.37,21.12,white),(11.05,.093,20.93,honey),(11.143,.155,20.80,pale),(11.298,.071,20.73,grey),(11.369,.64,21.02,red),(12.009,.104,20.82,pale),(12.113,.068,20.64,white),(12.181,.27,20.68,honey),(12.451,.122,20.41,pale),(12.573,.073,20.32,white),(12.646,.181,20.23,pale),(12.827,.097,20.13,honey),(12.924,.106,20.01,white),(13.03,.225,21.16,grey)]:
        band(m,r,21.77,z,z+h,l,u)
    n=round((u-l)*77)
    for j in range(n):
        block(pale,l+(j+.5)*(u-l)/n,0,20.55,12.31,.153,.54,.233)
    # Wide marble fields between the window groups
    for c in ([b] if k%4==0 else [a,b]):
        z=16.19
        arc(pink,R,13.24,18.98,c-.116,c+.116)
        curveframe(c,21.58,.115,z,5.48,.415,grey)
        curveframe(c,21.52,.102,z,5.23,.19,white)
        curveframe(c,21.49,.095,z,4.95,.121,honey)
        curveframe(c,21.53,.083,z,4.39,.12,green)
        curveframe(c,21.45,.111,z,5.55,.051,pale)
    for c in (a+bay/4,a+3*bay/4):
        if (k%4==0 and c<b) or ((k+1)%4==0 and c>b):continue
        # Deep, blind oblongs. The reveals are real geometry.
        block(grey,c,0,22.86,16.12,3.66,.14,5.87)
        for side in (-1,1):
            block(honey,c,side*1.44,22.12,16.07,.67,1.46,5.9)
        for z,h in [(13.79,1.31),(18.16,1.83)]:block(grey,c,0,22.08,z,3.69,1.52,h)
        frame(white,c,0,21.31,15.98,2.86,3.98,.285,.29)
        frame(pale,c,0,21.18,15.98,3.14,4.24,.12,.18)
        frame(honey,c,0,21.26,15.98,2.31,3.41,.056,.12)
        block(white,c,0,21.21,13.8,3.46,.55,.19)
        pediment(c,0,21.18,18.39,3.44,.72,green,True)
        if k%3==2:
            for j in range(-7,8):
                block(honey,c,j*.144,22.26,16,.047,.072,3.55)
            for j in range(-8,9):block(honey,c,0,22.23,16+j*.192,2.24,.086,.036)
    arc(grey,R,18.98,20.25,l,u)
    for c in ([b] if k%4==0 else [a,b]):
        band(pink,21.575,21.67,19.18,19.77,c-.125,c+.125)
        curveframe(c,21.45,.125,19.485,.655,.127,pale)
        curveframe(c,21.47,.116,19.485,.39,.055,red)
    if k%4:continue
    # Deep, gilded principal apse architrave and marble spandrels
    for j in range(80):
        t=pi*j/80;u2=pi*(j+1)/80
        q(pink,[T(a,W*cos(v),Y,z) for v,z in [(t,cz+W*sin(t)),(u2,cz+W*sin(u2)),(u2,20.26),(t,20.26)]])
    for m,r,rr,dep in [(white,W-.06,W+.134,.33),(honey,W+.12,W+.23,.24),(white,W+.21,W+.49,.31),(pink,W+.47,W+.77,.24),(white,W+.74,W+.91,.32),(grey,W+.89,W+1.04,.18)]:
        arch(m,a,0,Y-dep,cz,r,rr,dep+.1,0,pi,96)
    for side in (-1,1):
        block(grey,a,side*(W+.53),Y-.06,15.77,1.25,.28,5.55)
        frame(white,a,side*(W+.53),Y-.23,15.77,1.13,5.46,.12)
        for z in (11.0,11.72,12.31,12.65,12.92):block(white,a,side*W,Y-.34,z,1.8,1.68,.284)
    frame(white,a,0,Y-.09,19.37,10.36,.81,.14,.18)
    block(red,a,0,Y-.065,19.37,10.1,.113,.52)
    block(honey,a,0,Y-.32,19.11,1.21,.59,1.72)
    frame(white,a,0,Y-.61,19.11,1.16,1.67,.132,.19)
    disk(gold,a,0,Y-.76,19.13,.375)
for z,h,r,m in [(20.07,.11,21.50,white),(20.18,.08,21.38,grey),(20.26,.19,21.34,red),(20.45,.112,21.21,pale),(20.562,.104,21.14,honey),(20.666,.30,21.06,pale),(20.966,.15,20.86,white),(21.116,.16,20.74,pale),(21.276,.098,20.70,honey),(21.374,.077,20.59,white),(21.451,.199,21.38,shadow)]:
    band(m,r,21.87,z,z+h)
for j in range(448):block(white,tau*j/448,0,21,20.798,.18,.35,.263)
arc(shadow,31,-.3,21.65)
band(dark,21.65,31.1,21.62,21.65)
B.flush('05  |  Attic, pediments, reveals, cornices')
log('Upper drum ready')
def light(name,typ,xyz,target,power,color,size):
    d=bpy.data.lights.new(name,typ);d.energy=power;d.color=color
    if typ=='AREA':d.shape='DISK';d.size=size
    elif typ=='SUN':d.angle=size
    elif typ=='POINT':d.shadow_soft_size=size
    o=bpy.data.objects.new(name,d);sc.collection.objects.link(o);o.location=xyz
    o.rotation_euler=(Vector(target)-Vector(xyz)).to_track_quat('-Z','Y').to_euler()
    return o
def camera(name,xyz,az,tilt,lens,fit='VERTICAL'):
    d=bpy.data.cameras.new(name);o=bpy.data.objects.new(name,d);sc.collection.objects.link(o)
    o.location=xyz;o.rotation_euler=(pi/2+math.radians(tilt),0,-math.radians(az))
    d.sensor_fit=fit;d.sensor_height=36;d.sensor_width=36;d.lens=lens
    d.clip_start=.05;d.clip_end=180
    return o
main=camera('A  |  The day, suspended',(0,-18.56,1.68),0,31.8,17.85)
detail=camera('B  |  Eye of heaven',(-1.42,-2.81,5.4),18,83,20,'HORIZONTAL')
sunvec=(.478,.437,-1.)
lights=[]
lights.append(light('Solar disc  |  afternoon','SUN',(0,0,44),(sunvec[0],sunvec[1],44+sunvec[2]),28,(1,.721,.394),.017))
lights.append(light('Oculus  |  skylight','AREA',(0,0,41.7),(0,0,0),1820,(.39,.627,1),8.58))
lights.append(light('Diffuse return  |  high','POINT',(-2,-3,22),(0,0,0),730,(.66,.786,1),9.8))
lights.append(light('Diffuse return  |  gallery','POINT',(7,6,6),(0,0,0),215,(1,.59,.32),6.3))
lights.append(light('Candles  |  apse','POINT',(0,22.1,5.6),(0,0,0),49,(1,.454,.143),1.15))
world=bpy.data.worlds.new('Lapis air');sc.world=world;world.use_nodes=True
wn=world.node_tree.nodes;wl=world.node_tree.links.new
background=wn.get('Background');background.inputs[0].default_value=(.425,.64,1,1)
lp=wn.new('ShaderNodeLightPath');lp.location=(-620,100)
mix=wn.new('ShaderNodeMath');mix.operation='MULTIPLY_ADD';mix.location=(-350,150)
mix.inputs[1].default_value=7.5;mix.inputs[2].default_value=.74
wl(lp.outputs['Is Camera Ray'],mix.inputs[0]);wl(mix.outputs[0],background.inputs[1])
# First-order single scattering. The volume is the physical extrusion of the
# 8.9 m aperture along the sun vector. The camera path integrates its length.
def atmosphere():
    m=bpy.data.materials.new('Sunstruck dust  |  single-scatter radiance')
    m.use_nodes=True;n=m.node_tree.nodes;l=m.node_tree.links.new
    out=n.get('Material Output');n.remove(n.get('Principled BSDF'))
    vol=n.new('ShaderNodeEmission');vol.location=(0,0)
    vol.inputs[0].default_value=(1,.75,.48,1)
    vol.inputs[1].default_value=.015
    l(vol.outputs[0],out.inputs['Volume'])
    N=160
    def ring(z):
        return [(4.409*cos(tau*i/N)+(43.62-z)*sunvec[0],4.409*sin(tau*i/N)+(43.62-z)*sunvec[1],z) for i in range(N+1)]
    lo=ring(-1);hi=ring(43.62);join(m,lo,hi)
    q(m,lo[:-1][::-1]);q(m,hi[:-1])
    obj=B.flush('06  |  Motes of light  ·  aperture extrusion')
    obj.visible_diffuse=False;obj.visible_glossy=False;obj.visible_shadow=False;obj.display_type='WIRE'
    return obj
motes=atmosphere()
# A mild, optical highlight bloom. Retain all direct illumination from Cycles.
def optics():
    c=bpy.data.node_groups.new('Lens  |  restrained halation','CompositorNodeTree')
    sc.compositing_node_group=c;c.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
    r=c.nodes.new('CompositorNodeRLayers');r.location=(-470,110)
    g=c.nodes.new('CompositorNodeGlare');g.location=(-140,110)
    g.inputs['Type'].default_value='Fog Glow';g.inputs['Quality'].default_value='High'
    g.inputs['Size'].default_value=.78
    g.inputs['Threshold'].default_value=.8
    g.inputs['Strength'].default_value=.147
    o=c.nodes.new('NodeGroupOutput');o.location=(160,110)
    c.links.new(r.outputs['Image'],g.inputs['Image']);c.links.new(g.outputs['Image'],o.inputs[0])
optics()
# Optional white model uses the same geometry, studio fill and per-hit raytraced cavity shading.
def clay():
    sc.compositing_node_group=None
    motes.hide_render=True
    for o in lights:o.hide_render=True
    m=bpy.data.materials.new('Alabaster  |  raytraced ambient occlusion')
    m.use_nodes=True;n=m.node_tree.nodes;l=m.node_tree.links.new
    bs=n.get('Principled BSDF');out=n.get('Material Output');n.remove(bs)
    ao=n.new('ShaderNodeAmbientOcclusion');ao.location=(-660,200)
    ao.samples=8;ao.inputs['Distance'].default_value=3.9
    pow=n.new('ShaderNodeMath');pow.operation='POWER';pow.inputs[1].default_value=1.115;pow.location=(-425,220)
    l(ao.outputs[1],pow.inputs[0])
    geo=n.new('ShaderNodeNewGeometry');geo.location=(-660,-110)
    dot=n.new('ShaderNodeVectorMath');dot.operation='DOT_PRODUCT';dot.inputs[1].default_value=(-.69,-.48,.539);dot.location=(-440,-50);l(geo.outputs['Normal'],dot.inputs[0])
    math1=n.new('ShaderNodeMath');math1.operation='MULTIPLY_ADD';math1.inputs[1].default_value=.305;math1.inputs[2].default_value=.66
    math1.location=(-245,-80);l(dot.outputs['Value'],math1.inputs[0])
    mm=n.new('ShaderNodeMath');mm.operation='MULTIPLY';mm.location=(-50,50);l(pow.outputs[0],mm.inputs[0]);l(math1.outputs[0],mm.inputs[1])
    em=n.new('ShaderNodeEmission');em.location=(130,40);l(mm.outputs[0],em.inputs[0]);l(em.outputs[0],out.inputs['Surface'])
    out.location=(355,0);sc.view_layers[0].material_override=m
    background.inputs[0].default_value=(1,1,1,1)
    sc.view_settings.view_transform='Standard';sc.view_settings.look='None';sc.view_settings.exposure=0
    sc.cycles.samples=3 if preview else 9
    sc.cycles.max_bounces=0
def render(cam,name,w,h):
    sc.camera=cam;sc.render.resolution_x=w;sc.render.resolution_y=h
    sc.render.filepath=os.path.join(root,name+'.png')
    log('Starting',name,w,h,sc.cycles.samples)
    if name=='main':
        sc.render.filepath='//main.png'
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(root,'pantheon.blend'),compress=True)
        sc.render.filepath=os.path.join(root,'main.png')
    then=time.monotonic();bpy.ops.render.render(write_still=True)
    log(name,'rendered in %.1f seconds'%(time.monotonic()-then))
sc.camera=main
for area in bpy.context.screen.areas if bpy.context.screen else []:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.shading.color_type='MATERIAL'
log('Scene ready',sum(len(o.data.polygons) for o in sc.objects if o.type=='MESH'),'polygons')
if mode in ('preview','both','main'):render(main,'preview' if preview else 'main',*( (464,580) if preview else (1280,1600) ))
if mode in ('preview-detail','both','detail'):render(detail,'preview-detail' if preview else 'detail',*( (560,420) if preview else (1600,1200) ))
if mode in ('preview-ao','both','ao'):
    clay();render(main,'preview-ao' if preview else 'white-ao',*( (464,580) if preview else (1280,1600) ))
