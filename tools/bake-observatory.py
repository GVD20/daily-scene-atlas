"""Convert the original Cloud Sea Observatory into a locally textured web mesh."""
from pathlib import Path
import bpy,sys,numpy as np,struct,json,time
out=Path(sys.argv[sys.argv.index('--')+1]).resolve()
out.mkdir(exist_ok=True,parents=True)
t0=time.monotonic()
def log(*args):print(f'{time.monotonic()-t0:.2f}s',*args,flush=True)
sc=bpy.context.scene
sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.render.threads_mode='FIXED';sc.render.threads=3
sc.cycles.samples=3;sc.cycles.use_denoising=False;sc.cycles.use_adaptive_sampling=False
sc.cycles.max_bounces=2;sc.cycles.diffuse_bounces=1;sc.cycles.glossy_bounces=0
sc.render.bake.margin=0
sc.render.image_settings.file_format='JPEG';sc.render.image_settings.quality=91
sc.view_settings.view_transform='Standard';sc.view_settings.look='None';sc.view_settings.exposure=0
def select(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:o.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
def attr(items,key,width=3,dtype='f'):
    buf=np.empty(len(items)*width,dtype=dtype);items.foreach_get(key,buf)
    return buf.reshape(-1,width) if width>1 else buf
def uvmap(o,uv):
    layer=o.data.uv_layers.new(name='BakeUV')
    layer.data.foreach_set('uv',np.ascontiguousarray(uv,'f').reshape(-1))
    o.data.update()
def shader(m):return next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
def output(m):return next(n for n in m.node_tree.nodes if n.type=='OUTPUT_MATERIAL').inputs[0]
def c4(a):
    return np.round(255*np.clip(a,0,1)).astype('B')
groups=list(sc.collection.children);assert len(groups)==10 and 'Split copper' in groups[2].name
for c in groups[7:9]:c.hide_render=True;c.hide_viewport=True
# Freeze evaluated world-space geometry with the same layout and materials.
# Remove expensive bevels on tiny fasteners and rock fragments; keep larger forms.
merged=[]
for c in groups[:7]:
    obs=[o for o in c.objects if o.type in {'MESH','CURVE'}]
    for o in obs:
        if o.type=='CURVE':o.data.bevel_resolution=0
        elif o.name.split('.')[0] in {'Basalt','Rivet','Fastener','Bolt','Anchor','Tread','Plate','Rail foot'}:
            o.modifiers.clear()
    select(obs);bpy.ops.object.convert(target='MESH');bpy.ops.object.join()
    parent=bpy.context.object
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    merged.append(parent)
    log('Frozen',c.name,len(parent.data.vertices))
mats=sorted({m for o in merged for m in o.data.materials},key=lambda a:a.name)
ids={m:i for i,m in enumerate(mats)}
textured=[m for m in mats if shader(m).inputs['Base Color'].is_linked]
# Bake signed tangent relief and neutral colour into 256 px source shader
# samples, on a physical XYZ plane. Project them along the dominant surface
# axis in world coordinates. No images from the concept were used.
def coupons():
    if all((out/f'{ids[m]}-{tag}.jpg').exists() for m in textured for tag in ('base','normal')):return
    cols=4;size=224;total=cols*size
    assert len(textured)<=cols**2
    for c in groups[:7]+groups[9:]:c.hide_render=True
    d=bpy.data.meshes.new('Stone coupons')
    vs=[];fs=[];uv=[]
    for i,m in enumerate(textured):
        x,y=i%cols,i//cols
        fs.append(tuple(range(len(vs),len(vs)+4)))
        for a,b in [(0,0),(1,0),(1,1),(0,1)]:
            vs.append(((x+a)*3.5,(y+b)*3.5,0));uv.append(((x+a)/cols,(y+b)/cols))
    d.from_pydata(vs,[],fs);o=bpy.data.objects.new('Stone coupons',d);sc.collection.objects.link(o)
    uvmap(o,uv)
    for i,m in enumerate(textured):
        d.materials.append(m);d.polygons[i].material_index=i
    select([o])
    for tag,kind in [('base','EMIT'),('normal','NORMAL')]:
        img=bpy.data.images.new(tag,width=total,height=total,alpha=False)
        if tag!='base':img.colorspace_settings.name='Non-Color'
        created=[]
        for m in textured:
            bs=shader(m);links=m.node_tree.links;n=m.node_tree.nodes
            target=n.new('ShaderNodeTexImage');em=n.new('ShaderNodeEmission')
            target.image=img;n.active=target;created.append((m,target,em))
            if kind=='EMIT':
                links.new(bs.inputs['Base Color'].links[0].from_socket,em.inputs[0]);links.new(em.outputs[0],output(m))
        log('Baking texture',tag)
        assert 'FINISHED' in bpy.ops.object.bake(type=kind,target='IMAGE_TEXTURES')
        px=np.empty(total*total*4,np.float32)
        img.pixels.foreach_get(px);px=px.reshape(total,total,4)
        for i,(m,target,em) in enumerate(created):
            bs=shader(m);m.node_tree.links.new(bs.outputs[0],output(m))
            m.node_tree.nodes.remove(target);m.node_tree.nodes.remove(em)
            x,y=(i%cols)*size,(i//cols)*size
            tile=bpy.data.images.new('coupon',width=size,height=size,alpha=False)
            tile.colorspace_settings.name=img.colorspace_settings.name
            tile.pixels.foreach_set(np.ascontiguousarray(px[y:y+size,x:x+size]).reshape(-1))
            tile.file_format='JPEG';tile.filepath_raw=str(out/f'{ids[m]}-{tag}.jpg');tile.save(quality=92)
            bpy.data.images.remove(tile)
        bpy.data.images.remove(img)
    bpy.data.objects.remove(o,do_unlink=True)
    for c in groups[:7]+groups[9:]:c.hide_render=False
    log('Colour and tangent relief baked',len(textured),'materials')
coupons()

def lighting():
    sc.render.bake.target='VERTEX_COLORS'
    ao=bpy.data.materials.new('Cavity tracer');ao.use_nodes=True
    n=ao.node_tree.nodes;links=ao.node_tree.links
    a=n.new('ShaderNodeAmbientOcclusion');a.inputs['Distance'].default_value=.95;a.samples=16
    e=n.new('ShaderNodeEmission');links.new(a.outputs['AO'],e.inputs[0]);links.new(e.outputs[0],n['Material Output'].inputs[0])
    for j,o in enumerate(merged):
        file=out/f'ao{j}.npy'
        if file.exists():continue
        select([o])
        me=o.data;slots=list(me.materials)
        for i in range(len(slots)):me.materials[i]=ao
        c=me.color_attributes.new(name='Sky',type='FLOAT_COLOR',domain='CORNER')
        me.color_attributes.active_color=c
        assert 'FINISHED' in bpy.ops.object.bake(type='EMIT',target='VERTEX_COLORS')
        field=attr(c.data,'color',4)[:,0]
        assert field.max()>.5
        np.save(file,field)
        me.color_attributes.remove(c)
        for i,m in enumerate(slots):me.materials[i]=m
        log('AO',j,np.percentile(field,[0,10,50,90,100]))
    for m in mats:
        bs=shader(m);n=m.node_tree.nodes;l=m.node_tree.links
        d=n.new('ShaderNodeBsdfDiffuse');d.inputs[0].default_value=m.diffuse_color
        l.new(d.outputs[0],output(m))
    for j,o in enumerate(merged):
        file=out/f'light{j}.npy'
        if file.exists():continue
        select([o]);me=o.data
        c=me.color_attributes.new(name='Irradiance',type='FLOAT_COLOR',domain='CORNER')
        me.color_attributes.active_color=c
        assert 'FINISHED' in bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},target='VERTEX_COLORS')
        radiance=attr(c.data,'color',4)[:,:3]
        np.save(file,radiance)
        me.color_attributes.remove(c)
        log('Irradiance',j,np.percentile(radiance,[10,50,95],axis=0))
lighting()
doc={'asset':{'version':'2.0','generator':'Atlas / Cycles transfer'},
     'extensionsUsed':['KHR_texture_transform','KHR_materials_emissive_strength'],
     'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'materials':[],
     'samplers':[{'wrapS':33648,'wrapT':33648}],'textures':[],'images':[],
     'accessors':[],'bufferViews':[]}
data=bytearray()
def put(key,value):
    doc[key].append(value);return len(doc[key])-1
def view(raw):
    data.extend(bytes(-len(data)%4));i=len(data);data.extend(raw)
    return put('bufferViews',dict(buffer=0,byteOffset=i,byteLength=len(raw)))
def accessor(a,key):
    a=np.ascontiguousarray(a);dim=a.shape[1] if a.ndim>1 else 1
    d=dict(type='VEC'+str(dim) if dim>1 else 'SCALAR',componentType={'B':5121,'I':5125,'f':5126}[a.dtype.char],
           count=len(a),bufferView=view(a.tobytes()))
    if a.dtype.char=='B':d['normalized']=True
    if key=='POSITION':d.update(min=a.min(0).tolist(),max=a.max(0).tolist())
    return put('accessors',d)
def texture(i,tag):
    key=f'{i}-{tag}';image=put('images',dict(name=key,mimeType='image/jpeg',bufferView=view((out/(key+'.jpg')).read_bytes())))
    return {'index':put('textures',{'sampler':0,'source':image}),'extensions':{'KHR_texture_transform':{'scale':[28.,28.],'offset':[-14.,-14.]}}}
for i,m in enumerate(mats):
    bs=shader(m);metal=bs.inputs['Metallic'].default_value
    p={'roughnessFactor':bs.inputs['Roughness'].default_value,'metallicFactor':metal}
    offer={'name':m.name,'doubleSided':True,'pbrMetallicRoughness':p}
    if m in textured:
        p['baseColorTexture']=texture(i,'base')
        offer['normalTexture']={**texture(i,'normal'),'scale':.8}
        # The roughness image is grayscale, so its B channel is NOT a metallic
        # mask. Keep specular content visible with the original scalar metallic.
    else:
        p['baseColorFactor']=list(bs.inputs['Base Color'].default_value)
    glow=bs.inputs['Emission Strength'].default_value
    if glow:
        offer['emissiveFactor']=list(bs.inputs['Emission Color'].default_value)[:3]
        offer['extensions']={'KHR_materials_emissive_strength':{'emissiveStrength':float(min(3.,glow))}}
    put('materials',offer)
def world(a):
    q=a[:,[0,2,1]].copy();q[:,2]*=-1;return q
for j,o in enumerate(merged):
    me=o.data;me.calc_loop_triangles()
    xyz=attr(me.vertices,'co')[attr(me.loops,'vertex_index',1,'i')]
    n=attr(me.corner_normals,'vector')
    pidx=np.repeat(np.arange(len(me.polygons)),attr(me.polygons,'loop_total',1,'i'))
    sn=attr(me.polygons,'normal')[pidx]
    axis=np.argmax(abs(sn),axis=1)
    uv=np.stack([np.where(axis==0,xyz[:,1],xyz[:,0]),np.where(axis==2,-xyz[:,1],-xyz[:,2])],axis=1)/98+.5
    ao=np.load(out/f'ao{j}.npy')
    lit=np.load(out/f'light{j}.npy')
    light=np.clip(lit,0,.7)
    tint=.83+.17*(light/.7)
    color=c4((.39+.61*ao[:,None])*tint)
    pos,n=world(xyz),world(n)
    tris=attr(me.loop_triangles,'loops',3,'i')
    mi=attr(me.polygons,'material_index',1,'i')[pidx[tris[:,0]]]
    prims=[]
    for i,m in enumerate(me.materials):
        used,f=np.unique(tris[mi==i].ravel(),return_inverse=True)
        if not len(used):continue
        # keep seams and original normals; weld co-located exact attributes
        key=np.column_stack([pos[used].round(5),uv[used].round(6),n[used].round(4),color[used]])
        _,one,map=np.unique(key,axis=0,return_index=True,return_inverse=True)
        v=used[one]
        at={'POSITION':accessor(pos[v],'POSITION'),'NORMAL':accessor(n[v],'NORMAL'),
            'TEXCOORD_0':accessor(uv[v],'TEXCOORD_0'),'COLOR_0':accessor(color[v],'COLOR_0')}
        prims.append(dict(attributes=at,indices=accessor(map.reshape(-1)[f.ravel()].astype('I'),'indices'),material=ids[m]))
    idx=put('meshes',dict(name=groups[j].name,primitives=prims))
    doc['scenes'][0]['nodes'].append(put('nodes',dict(name=groups[j].name,mesh=idx)))
    log('Exported',groups[j].name)
data.extend(bytes(-len(data)%4));doc['buffers']=[{'byteLength':len(data)}]
s=json.dumps(doc,separators=(',',':')).encode();s+=b' '*(-len(s)%4)
with (out/'scene.glb').open('wb') as f:
    f.write(struct.pack('<4sIII4s',b'glTF',2,28+len(s)+len(data),len(s),b'JSON'));f.write(s);f.write(struct.pack('<I4s',len(data),b'BIN\x00'));f.write(data)
