"""In Blender with pantheon.blend open: -P tools/bake-pantheon.py -- /tmp/work
Transfer procedural stone and ray-traced cavities, then export the architecture.
No photographs are used as textures. All intermediates stay outside the site.
"""
import bpy, numpy as np, sys, math, time
from pathlib import Path
out=Path(sys.argv[sys.argv.index('--')+1]).resolve()
out.mkdir(exist_ok=True,parents=True)
t0=time.monotonic()
def log(*a):print(f'{time.monotonic()-t0:.2f}s',*a,flush=True)
sc=bpy.context.scene
sc.render.engine='CYCLES'
sc.cycles.device='CPU'
sc.render.threads_mode='FIXED'
sc.render.threads=3
sc.cycles.samples=1
sc.cycles.use_denoising=False
sc.cycles.use_adaptive_sampling=False
sc.compositing_node_group=None
sc.render.bake.margin=4
sc.render.bake.margin_type='EXTEND'
sc.render.bake.use_clear=True
sc.render.image_settings.file_format='JPEG'
sc.render.image_settings.quality=92
sc.render.image_settings.color_mode='RGB'
sc.view_settings.view_transform='Standard'
sc.view_settings.look='None'
sc.view_settings.exposure=0
groups=sorted((o for o in sc.objects if o.type=='MESH'),key=lambda o:o.name)
assert len(groups)==6 and 'Lacunaria' in groups[0].name
groups.pop().hide_render=True # dust in the aperture is integrated at display time
floor=groups.pop(2)
def select(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:o.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]

def export_ao():
    # Bake corner AO with all five geometry groups present as mutual occluders.
    # We remap AO later, to preserve a small amount of interreflected light.
    ao=bpy.data.materials.new('Local sky visibility')
    ao.use_nodes=True
    n=ao.node_tree.nodes;connect=ao.node_tree.links.new
    ao_node=n.new('ShaderNodeAmbientOcclusion')
    ao_node.inputs['Distance'].default_value=2.7
    ao_node.samples=24
    em=n.new('ShaderNodeEmission')
    connect(ao_node.outputs['AO'],em.inputs[0])
    connect(em.outputs[0],n['Material Output'].inputs[0])
    sc.render.bake.target='VERTEX_COLORS'
    for o in groups:
        cache=out/(o.name[:2]+'.npy')
        if cache.exists():continue
        select([o]);me=o.data
        a=me.color_attributes.new(name='Visibility',type='FLOAT_COLOR',domain='CORNER')
        me.color_attributes.active_color=a
        mats=list(me.materials)
        for i in range(len(mats)):me.materials[i]=ao
        log('Bake visibility',o.name)
        result=bpy.ops.object.bake(type='EMIT',target='VERTEX_COLORS')
        assert 'FINISHED' in result
        arr=np.empty(len(a.data)*4,np.float32)
        a.data.foreach_get('color',arr)
        ao_raw=arr[::4].copy()
        log('AO quantiles',np.percentile(ao_raw,[0,5,25,50,75,95,100]))
        assert ao_raw.max()>.5 and ao_raw.min()<.45
        np.save(cache,ao_raw)
        for i,m in enumerate(mats):me.materials[i]=m
        me.color_attributes.remove(a)
export_ao()

def attr(items,key,width=3,dtype='f'):
    buf=np.empty(len(items)*width,dtype=dtype)
    items.foreach_get(key,buf)
    return buf.reshape(-1,width) if width>1 else buf

def uvmap(me,uv):
    uvdata=me.uv_layers.new(name='BakeUV')
    uvdata.data.foreach_set('uv',np.ascontiguousarray(uv,'f').reshape(-1))
    me.update()

def bake_textures(obj,w,stem,sz=None):
    # EMIT avoids multiplying the base color by (1 - metallic) on metallic surfaces.
    select([obj])
    sc.render.bake.target='IMAGE_TEXTURES'
    sc.render.bake.margin=0
    for tag,kind in [('base','EMIT'),('normal','NORMAL')]:
        dest=out/(stem+'-'+tag+'.jpg')
        if dest.exists():continue
        image=bpy.data.images.new(stem+tag,width=w,height=w,alpha=False)
        if kind=='NORMAL':image.colorspace_settings.name='Non-Color'
        slots=[]
        for m in obj.data.materials:
            n=m.node_tree.nodes
            l=m.node_tree.links
            bs=n['Principled BSDF'];surface=n['Material Output'].inputs[0]
            node=n.new('ShaderNodeTexImage');node.image=image;n.active=node
            em=n.new('ShaderNodeEmission')
            if kind=='EMIT':
                base=bs.inputs['Base Color']
                if base.is_linked:l.new(base.links[0].from_socket,em.inputs[0])
                else:em.inputs[0].default_value=base.default_value
                l.new(em.outputs[0],surface)
            slots.append((n,l,bs,surface,node,em))
        log('Bake',stem,tag,w)
        assert 'FINISHED' in bpy.ops.object.bake(type=kind,target='IMAGE_TEXTURES')
        for n,l,bs,surface,node,em in slots:
            l.new(bs.outputs[0],surface);n.remove(node);n.remove(em)
        if sz:
            pix=np.empty(4*w*w,np.float32);image.pixels.foreach_get(pix)
            pix=pix.reshape(w,w,4)
            for i,m in enumerate(obj.data.materials):
                x=i%4*sz;y=i//4*sz
                tile=bpy.data.images.new('swatch',width=sz,height=sz,alpha=False)
                tile.colorspace_settings.name=image.colorspace_settings.name
                tile.pixels.foreach_set(np.ascontiguousarray(pix[y:y+sz,x:x+sz]).reshape(-1))
                tile.file_format='JPEG';tile.filepath_raw=str(out/(m.name[:2]+'-'+tag+'.jpg'))
                tile.save(quality=91)
                bpy.data.images.remove(tile)
        image.file_format='JPEG';image.filepath_raw=str(dest);image.save(quality=91)
        bpy.data.images.remove(image)
# Only the opus sectile's sub-centimetre grooves are flattened in the web model.
# Its tesserae, insets, grain and tangent detail come from the full source mesh.
m=floor.data
v=attr(m.vertices,'co')
uvmap(m,(v[attr(m.loops,'vertex_index',1,'i'),:2]/53)+.5)
bake_textures(floor,1792,'pavement')
for o in [*groups,floor]:o.hide_render=True
mats=sorted(set(m for o in groups for m in o.data.materials),key=lambda m:m.name)
stone=[m for m in mats if not m.name.startswith('18')]
v=[];faces=[];uv=[]
for i,m in enumerate(stone):
    x=i%4;y=i//4
    faces.append([len(v)+k for k in range(4)])
    for u,t in [(0,0),(1,0),(1,1),(0,1)]:
        v.append(((x+u)*5,(y+t)*5,0));uv.append(((x+u)/4,(y+t)/4))
me=bpy.data.meshes.new('Material coupons');me.from_pydata(v,[],faces)
for m in stone:me.materials.append(m)
for i,p in enumerate(me.polygons):p.material_index=i
uvmap(me,uv)
board=bpy.data.objects.new('Material coupons',me)
sc.collection.objects.link(board)
bake_textures(board,1024,'samples',256)
board.hide_render=True
log('Material transfer complete')

def bake_lighting():
    # Reuse the source sun, environmental sky, oculus and chapel lights. Diffuse
    # proxies remove camera-dependent highlights and keep one bounce affordable.
    sc.cycles.samples=5
    sc.cycles.max_bounces=1;sc.cycles.diffuse_bounces=1;sc.cycles.glossy_bounces=0
    sc.cycles.sample_clamp_indirect=.8
    sc.render.bake.target='VERTEX_COLORS'
    for o in [*groups,floor]:o.hide_render=False
    for m in bpy.data.materials:
        if not m.name[:2].isdigit() or m.name.startswith('18'):continue
        n=m.node_tree.nodes;conn=m.node_tree.links.new
        bs=n.new('ShaderNodeBsdfDiffuse');bs.inputs['Color'].default_value=m.diffuse_color
        conn(bs.outputs[0],n['Material Output'].inputs[0])
    for o in groups:
        cache=out/(o.name[:2]+'-light.npy')
        if cache.exists():continue
        select([o])
        me=o.data;a=me.color_attributes.new(name='Lit',type='FLOAT_COLOR',domain='CORNER')
        me.color_attributes.active_color=a
        log('Diffuse lighting',o.name)
        result=bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},target='VERTEX_COLORS')
        assert 'FINISHED' in result
        np.save(cache,attr(a.data,'color',4)[:,:3])
bake_lighting()

# Encode a small glTF 2.0 with ordinary PBR materials. No local URIs or camera
# data enter the GLB. Scalar roughness and metallic inputs are kept as scalars.
import json, struct
doc={'asset':{'version':'2.0','generator':'Atlas / Cycles transfer'},
     'extensionsUsed':['KHR_texture_transform'],'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'materials':[],
     'samplers':[{'wrapS':33648,'wrapT':33648}],'textures':[],'images':[],
     'accessors':[],'bufferViews':[]}
stream=bytearray()
def put(key,val):
    doc[key].append(val);return len(doc[key])-1
def view(raw):
    while len(stream)%4:stream.append(0)
    offset=len(stream);stream.extend(raw)
    return put('bufferViews',{'buffer':0,'byteOffset':offset,'byteLength':len(raw)})
def accessor(a,kind):
    a=np.ascontiguousarray(a)
    d={'type':kind,'componentType':{'f':5126,'I':5125,'B':5121}[a.dtype.char],
       'count':len(a),'bufferView':view(a.tobytes())}
    if a.dtype.char=='B':d['normalized']=True
    elif kind=='VEC3':d.update(min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist())
    return put('accessors',d)
def texture(key):
    k=put('images',{'mimeType':'image/jpeg','name':key,'bufferView':view((out/(key+'.jpg')).read_bytes())})
    ref={'index':put('textures',{'sampler':0,'source':k})}
    if not key.startswith('pavement'):
        ref['extensions']={'KHR_texture_transform':{'scale':[20,20],'offset':[-10,-10]}}
    return ref
def material(name,key,rough,metal):
    pbr={'roughnessFactor':rough,'metallicFactor':metal}
    info={'name':name,'doubleSided':True,'pbrMetallicRoughness':pbr}
    if key:
        pbr['baseColorTexture']=texture(key+'-base')
        info['normalTexture']={**texture(key+'-normal'),'scale':1.0}
    else:
        pbr['baseColorFactor']=[1,.38,.05,1]
        info['emissiveFactor']=[1,.38,.05]
    return put('materials',info)
ids={}
for m in mats:
    bs=m.node_tree.nodes['Principled BSDF']
    ids[m]=material(m.name,m.name[:2] if m in stone else None,
                    bs.inputs['Roughness'].default_value,bs.inputs['Metallic'].default_value)

def primitive(xyz,uv,c,tris,material_id):
    return {'attributes':{'POSITION':accessor(xyz.astype('f'),'VEC3'),
                          'TEXCOORD_0':accessor(uv.astype('f'),'VEC2'),
                          'COLOR_0':accessor(c.astype('B'),'VEC3')},
            'indices':accessor(tris.astype('I').ravel(),'SCALAR'),'material':material_id}
def mesh(name,prims):
    i=put('meshes',{'name':name,'primitives':prims})
    doc['scenes'][0]['nodes'].append(put('nodes',{'mesh':i,'name':name}))

def lighting(key,v,pidx):
    vis=np.load(out/(key+'.npy'))
    lit=np.load(out/(key+'-light.npy'))
    # Denoise the indirect term over a small voxel neighbourhood; retain
    # high-frequency geometry through local AO. Direct light is also resolved
    # per-pixel at display time so a single tall column cannot smear the sun.
    def mean(ids,a):
        count=np.bincount(ids)
        sums=np.bincount(ids,weights=a)
        return (sums/np.maximum(count,1))[ids]
    b=np.floor(v*1.2+70).astype('i')
    code=b[:,0]*256*256+b[:,1]*256+b[:,2]
    inv=np.unique(code,return_inverse=True)[1].reshape(-1)
    fill=np.stack([mean(inv,np.minimum(a,.23)) for a in lit.T],axis=1)
    ao=.48*vis+.52*mean(pidx,vis)
    exposed=(.23+.52*ao[:,None])*(.8+np.minimum(2.5*fill,.47))
    # Average co-located corners to avoid both seams and redundant GPU vertices.
    _,idx=np.unique(np.round(v,4),axis=0,return_inverse=True)
    values=np.stack([mean(idx.reshape(-1),a) for a in exposed.T],axis=1)
    return np.round(63*np.clip(values,0,1))*4

for o in groups:
    log('Emit',o.name)
    m=o.data;m.calc_loop_triangles()
    loops=attr(m.loop_triangles,'loops',3,'i')
    pidx=np.repeat(np.arange(len(m.polygons)),attr(m.polygons,'loop_total',1,'i'))
    xyz=attr(m.vertices,'co')[attr(m.loops,'vertex_index',1,'i')]
    n=attr(m.polygons,'normal')[pidx]
    rgb=lighting(o.name[:2],xyz,pidx)
    axis=np.argmax(abs(n),axis=1)
    uv=np.stack([np.where(axis==0,xyz[:,1],xyz[:,0]),
                 np.where(axis==2,-xyz[:,1],-xyz[:,2])],axis=1)/100+.5
    pos=xyz[:,[0,2,1]].copy();pos[:,2]*=-1  # Z up to Y up
    mi=attr(m.polygons,'material_index',1,'i')[pidx[loops[:,0]]]
    prims=[]
    for i,ma in enumerate(m.materials):
        used,tri=np.unique(loops[mi==i].ravel(),return_inverse=True)
        if not len(used):continue
        key=np.column_stack([pos[used],uv[used]])
        _,one,idx=np.unique(key.round(6),axis=0,return_index=True,return_inverse=True)
        one=used[one]
        prims.append(primitive(pos[one],uv[one],rgb[one],idx.ravel()[tri.ravel()],ids[ma]))
    mesh(o.name[:2],prims)
pavement=material('Pavement','pavement',.23,0)
mesh('03',[primitive(np.array([[-26.5,0,26.5],[26.5,0,26.5],[26.5,0,-26.5],[-26.5,0,-26.5]]),
                     np.array([[0,1],[1,1],[1,0],[0,0]]),np.full((4,3),255),np.array([0,1,2,0,2,3]),pavement)])
while len(stream)%4:stream.append(0)
doc['buffers']=[{'byteLength':len(stream)}]
j=json.dumps(doc,separators=(',',':')).encode()
j+=b' '*(-len(j)%4)
with (out/'scene.glb').open('wb') as f:
    f.write(struct.pack('<4sIII4s',b'glTF',2,28+len(j)+len(stream),len(j),b'JSON'))
    f.write(j);f.write(struct.pack('<I4s',len(stream),b'BIN\x00'));f.write(stream)
log('GLB ready')
