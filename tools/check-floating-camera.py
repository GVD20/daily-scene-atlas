"""Geometry checks for authored orbit, manual ranges and alternate viewing eye.

blender -b SOURCE --disable-autoexec -t 2 --python-exit-code 42     -P tools/check-floating-camera.py -- SCENE_MANIFEST
"""
import bpy,json,math,sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from pathlib import Path

def fixed(p):return Vector((p[0],-p[2],p[1]))
d=json.loads(Path(sys.argv[sys.argv.index('--')+1]).read_text())
bounds=d['camera']['controls'];keys=d['camera']['keys']
target=Vector(bounds['target']);verts=[];polys=[];names=[]
dg=bpy.context.evaluated_depsgraph_get()
for o in bpy.context.view_layer.objects:
    if o.hide_render or not o.visible_get() or o.type not in {'MESH','CURVE','FONT','SURFACE'}:continue
    label=' '.join([o.name,*[c.name for c in o.users_collection]]).lower()
    if any(w in label for w in ['ocean','sea surface','haze','fog volume','atmosphere','distant horizon']):continue
    e=o.evaluated_get(dg)
    me=e.to_mesh()
    if not me:continue
    n=len(verts);verts.extend([e.matrix_world@v.co for v in me.vertices])
    for p in me.polygons:
        polys.append(tuple(int(i+n) for i in p.vertices));names.append(o.name)
    e.to_mesh_clear()
assert polys,'No authored solids to validate'
tree=BVHTree.FromPolygons(verts,polys,all_triangles=False)
def where(p):
    _,_,index,dist=tree.find_nearest(fixed(p))
    return (dist,names[index],list(p))
def hermite(a,b,c,d,t,tension=.42):
    return (2*t**3-3*t*t+1)*b+(t**3-2*t*t+t)*tension*(c-a)+(-2*t**3+3*t*t)*c+(t**3-t*t)*tension*(d-b)
N=len(keys)
orbit=[]
for i in range(N):
    a,b,c,d0=(Vector(keys[j%N]) for j in [i-1,i,i+1,i+2])
    for j in range(42):orbit.append(where(hermite(a,b,c,d0,j/42)))
studio=[]
# The policy positions on a fixed point and never accepts a pan.
eye=Vector(d['inside']['controls']['position'])
assert all(list(eye)==k[:3] or math.dist(eye,k[:3])<1.e-5 for k in d['inside']['keys'])
for k in d['inside']['keys']:
    az,el=[math.radians(r) for r in k[3:]]
    ray=Vector((math.sin(az)*math.cos(el),math.sin(el),-math.cos(az)*math.cos(el)))
    _,_,idx,dist=tree.ray_cast(fixed(eye),fixed(ray),100)
    studio.append({'yaw_pitch':k[3:],'center':names[idx] if idx is not None else 'sky / sea','range':dist})
manual=[]
for i in range(21):
    az=math.radians(bounds['yaw'][0]+i*(bounds['yaw'][1]-bounds['yaw'][0])/20)
    for j in range(9):
        el=math.radians(bounds['pitch'][0]+j*(bounds['pitch'][1]-bounds['pitch'][0])/8)
        for l in range(7):
            R=bounds['distance'][0]+l*(bounds['distance'][1]-bounds['distance'][0])/6
            manual.append(where(target+Vector((-R*math.sin(az)*math.cos(el),-R*math.sin(el),R*math.cos(az)*math.cos(el)))))
print('Exterior tour nearest (m, object, Three position):',min(orbit))
print('Manual grid nearest (m, object, Three position):',min(manual))
print('Interior eye nearest:',where(eye),'Center rays:',studio)
assert min(orbit)[0]>.28 and min(manual)[0]>.19 and where(eye)[0]>.26,'Camera may be inside or grazing geometry'
