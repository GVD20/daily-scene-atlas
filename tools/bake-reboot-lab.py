"""Transfer Borrowed Eight's approved Blender scene to an efficient static GLB.

Run on a packed source in a disposable background process; never save the .blend.
The room, working machine and story details keep true meshes. Cycles bakes real
diffuse colour, direct light, indirect bounce and emission, not camera photos.
"""
import argparse,ctypes as ct,json,math,re,struct,sys,zlib
from pathlib import Path
import bpy,bmesh
import numpy as np

cli=argparse.ArgumentParser(description=__doc__)
cli.add_argument('out',type=Path)
cli.add_argument('--size',type=int,default=1536,help='Nominal atlas size; hero gets 25%% more')
cli.add_argument('--samples',type=int,default=9)
cli.add_argument('--threads',type=int,default=2)
cli.add_argument('--exposure-offset',type=float,default=0)
cli.add_argument('--oidn',type=Path,help='Open Image Denoise 2.x shared library, for filtering linear HDR light maps')
cli.add_argument('--print-size',type=int,default=384,help='Small irradiance atlas for the original UV-mapped print artwork')
args=cli.parse_args(sys.argv[sys.argv.index('--')+1:])
assert 128<=args.size<=2048 and 1<=args.samples<=48 and 1<=args.threads<=4
assert -2<=args.exposure_offset<=2 and 128<=args.print_size<=768
out=args.out.resolve();out.mkdir(parents=True,exist_ok=True)
context=bpy.context;scene=context.scene
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=args.samples
scene.cycles.max_bounces=5;scene.cycles.diffuse_bounces=3;scene.cycles.glossy_bounces=2
scene.cycles.use_denoising=False;scene.cycles.use_adaptive_sampling=False
scene.cycles.sample_clamp_indirect=3.5
scene.render.threads_mode='FIXED';scene.render.threads=args.threads
scene.render.bake.target='IMAGE_TEXTURES';scene.render.bake.margin_type='EXTEND'
scene.render.image_settings.file_format='JPEG';scene.render.image_settings.quality=92
scene.render.image_settings.color_mode='RGB';scene.view_settings.exposure+=args.exposure_offset

layout={
    'room':(96_000,.98),
    'relays':(145_000,1.25),
    'evidence':(99_000,1.18),
    'furniture':(100_000,.85),
    'river':(81_000,.74),
    'prints':(36_000,1.0),
}
tech_names={'AtlasLocal','AtlasGenerated','AtlasRandom'}
bake_pass={'COLOR','DIFFUSE','DIRECT','INDIRECT','EMIT'}

class LightmapDenoise:
    # Open Image Denoise 2.x C API; use the CPU so NumPy memory is accessible.
    # https://www.openimagedenoise.org/documentation.html
    def __init__(self,path,threads):
        lib=ct.CDLL(str(path));p=ct.c_void_p;c=ct.c_char_p;i=ct.c_int;z=ct.c_size_t
        def bind(name,result,*arguments):
            f=getattr(lib,'oidn'+name);f.restype=result;f.argtypes=arguments;return f
        self.create=bind('NewFilter',p,p,c)
        self.set_image=bind('SetSharedFilterImage',None,p,c,p,i,z,z,z,z,z)
        self.set_bool=bind('SetFilterBool',None,p,c,ct.c_bool)
        self.commit=bind('CommitFilter',None,p)
        self.execute=bind('ExecuteFilter',None,p)
        self.error=bind('GetDeviceError',i,p,ct.POINTER(c))
        self.release_filter=bind('ReleaseFilter',None,p)
        self.release_device=bind('ReleaseDevice',None,p)
        self.device=bind('NewDevice',p,i)(1)  # OIDN_DEVICE_TYPE_CPU
        if not self.device:self.check()
        bind('SetDeviceInt',None,p,c,i)(self.device,b'numThreads',threads)
        bind('CommitDevice',None,p)(self.device)
        self.check()
    def check(self):
        error=ct.c_char_p()
        if self.error(self.device,ct.byref(error)):
            raise RuntimeError('OIDN: '+(error.value or b'unknown error').decode(errors='replace'))
    def __call__(self,rgba):
        h,w=rgba.shape[:2]
        rgb=np.require(np.nan_to_num(rgba[:,:,:3],nan=0.,posinf=12.,neginf=0.),dtype=np.float32,requirements='C')
        np.maximum(rgb,0,out=rgb)
        out=np.empty_like(rgb)
        f=self.create(self.device,b'RT')
        if not f:self.check()
        try:
            for name,data in [(b'color',rgb),(b'output',out)]:
                self.set_image(f,name,data.ctypes.data,3,w,h,0,0,0)  # OIDN_FORMAT_FLOAT3
            self.set_bool(f,b'hdr',True)
            self.commit(f);self.execute(f);self.check()
        finally:self.release_filter(f)
        return np.maximum(out,0)
    def close(self):self.release_device(self.device)

native_oidn=Path(bpy.app.binary_path).parent/'lib/libOpenImageDenoise.so'
oidn_path=args.oidn or (native_oidn if native_oidn.is_file() else None)
denoise=LightmapDenoise(oidn_path,args.threads) if oidn_path else None

match=lambda phrase,name: re.search(phrase,name,re.I) is not None

def label(o):
    return ' '.join([o.name,*[c.name for c in o.users_collection]]).replace('_',' ')

def group(o):
    # The authored collection hierarchy and object names are used only for
    # batching. An explicit object override is useful for fine lettering.
    custom=o.get('atlas_bake_group')
    if custom in layout:return custom
    n=label(o)
    if match(r'fog|atmosphere|haze|volume|photoboard|reference plane',n):return None
    if match(r'ledger|receipt|ticket|bicycle|roadster|treadle|pedal|bracket|carry lamp|innermost label|punch|paper tape|typewheel|calculator text',n):return 'evidence'
    if match(r'relay|coil|patch lead|braided wire|lamp row|bulb|computer|console|tail light|taillight|terminal|handwheel',n):return 'relays'
    if match(r'river|towers|shore|hill|terrain|sky backdrop|outside|exterior|distance',n):return 'river'
    if match(r'bench|drawer|shelf|parts|desk|chalk|tools|furniture|anglepoise|wall clock',n):return 'furniture'
    return 'room'

def select(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:o.select_set(True)
    context.view_layer.objects.active=objects[0]

def tri(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)

def keep_faces(mesh,ids):
    if len(ids)==len(mesh.polygons):return
    bm=bmesh.new();bm.from_mesh(mesh);bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.index not in ids],context='FACES')
    loose=[v for v in bm.verts if not v.link_faces]
    if loose:bmesh.ops.delete(bm,geom=loose,context='VERTS')
    bm.to_mesh(mesh);bm.free();mesh.update()

def copy_coords(o,source):
    me=o.data;count=len(me.vertices)
    pos=np.empty((count,3),'f');me.vertices.foreach_get('co',pos.reshape(-1))
    base=pos.min(0);scale=np.maximum(pos.max(0)-base,1.e-6)
    for name,value in [('AtlasLocal',pos),('AtlasGenerated',(pos-base)/scale)]:
        me.attributes.new(name,'FLOAT_VECTOR','POINT').data.foreach_set('vector',value.reshape(-1))
    seed=(zlib.crc32(source.name.encode())+.5)/4294967296.
    me.attributes.new('AtlasRandom','FLOAT','POINT').data.foreach_set('value',np.full(count,seed,'f'))
    uv=next((layer for layer in me.uv_layers if layer.active_render),None)
    original=uv.name if uv else None
    raw=np.zeros(len(me.loops)*2,'f')
    if uv:uv.uv.foreach_get('vector',raw)
    me.uv_layers.new(name='AtlasSourceUV',do_init=False).uv.foreach_set('vector',raw)
    if original:me.uv_layers[original].active_render=True
    return o

def shader_coords(m):
    m.use_nodes=True;tree=m.node_tree;cache={}
    implicit={'TEX_NOISE','TEX_VORONOI','TEX_WAVE','TEX_MUSGRAVE','TEX_BRICK','TEX_CHECKER',
        'TEX_MAGIC','TEX_WHITE_NOISE','TEX_GRADIENT'}
    def attr(name,output='Vector'):
        if name not in cache:
            cache[name]=tree.nodes.new('ShaderNodeAttribute');cache[name].attribute_name=name
        return cache[name].outputs[output]
    def redirect(current,new):
        for word in list(current.links):tree.links.new(new,word.to_socket)
    source_uv=None
    for n in list(tree.nodes):
        if n.type=='TEX_COORD':
            if n.outputs['UV'].is_linked:
                if source_uv is None:source_uv=tree.nodes.new('ShaderNodeUVMap');source_uv.uv_map='AtlasSourceUV'
                redirect(n.outputs['UV'],source_uv.outputs[0])
            if n.outputs['Generated'].is_linked:redirect(n.outputs['Generated'],attr('AtlasGenerated'))
            if n.outputs['Object'].is_linked and not n.object:redirect(n.outputs['Object'],attr('AtlasLocal'))
        if n.type=='OBJECT_INFO' and n.outputs['Random'].is_linked:
            redirect(n.outputs['Random'],attr('AtlasRandom','Fac'))
        if n.type=='BSDF_PRINCIPLED' and n.inputs['Metallic'].default_value>.73 and not n.inputs['Metallic'].is_linked:
            # Retain recognisable brass/steel tone without freezing a sharp
            # reflection from the offline hero camera onto all viewpoints.
            n.inputs['Metallic'].default_value=.67
        vec=n.inputs.get('Vector')
        if not vec or vec.is_linked:continue
        if n.type in implicit:tree.links.new(attr('AtlasGenerated'),vec)
        if n.type=='TEX_IMAGE':
            if source_uv is None:source_uv=tree.nodes.new('ShaderNodeUVMap');source_uv.uv_map='AtlasSourceUV'
            tree.links.new(source_uv.outputs[0],vec)

def optics(m):
    if not m.use_nodes or not m.node_tree:return None
    n=m.name.casefold();nodes=m.node_tree.nodes
    if any(o.type=='OUTPUT_MATERIAL' and o.inputs['Volume'].is_linked and not o.inputs['Surface'].is_linked for o in nodes):return 'omit'
    if match(r'tail.?light|carry lamp|ruby|red fresnel',n):return None
    bsdf=next((v for v in nodes if v.type=='BSDF_PRINCIPLED'),None)
    transmission=bsdf.inputs['Transmission Weight'] if bsdf else None
    if match(r'glaz|window ?glass|clear glass|bulb envelope',n) or (transmission and not transmission.is_linked and transmission.default_value>.55):
        return 'window' if match(r'glaz|window|pane',n) else 'bulb'
    return None

working=bpy.data.collections.new('Atlas transfer')
scene.collection.children.link(working)
dg=context.evaluated_depsgraph_get()
source=[o for o in context.view_layer.objects if o.type in {'MESH','CURVE','FONT','SURFACE'}
             and o.visible_get() and not o.hide_render and not o.get('atlas_bake_exclude')]
neutral=bpy.data.materials.new('Neutral atlas surface');neutral.use_nodes=True
groups={g:[] for g in layout};lenses={'window':[],'bulb':[]}
source_groups={}
for o in sorted(source,key=lambda x:x.name):
    bucket=group(o)
    if not bucket:continue
    data=bpy.data.meshes.new_from_object(o.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg)
    if not data or not len(data.polygons):
        if data:bpy.data.meshes.remove(data)
        continue
    data.validate(verbose=False,clean_customdata=False);data.update()
    if not data.materials:data.materials.append(neutral)
    for i,m in enumerate(data.materials):
        if not m:data.materials[i]=neutral
    flags=[(optics(m),'prints' if m.name.startswith('Print • ') else bucket) for m in data.materials];parts={}
    for f in data.polygons:parts.setdefault(flags[f.material_index],set()).add(f.index)
    for (flag,job),ids in parts.items():
        if flag=='omit':continue
        me=data if len(parts)==1 else data.copy()
        keep_faces(me,ids)
        obj=bpy.data.objects.new(o.name+' receiver',me);working.objects.link(obj);obj.matrix_world=o.matrix_world.copy()
        if flag:lenses[flag].append(obj)
        else:
            groups[job].append(copy_coords(obj,o))
            source_groups.setdefault(job,[]).append(o.name)
    if not data.users:bpy.data.meshes.remove(data)
# The original source remains intact on disk. Leave its illumination and
# world active; only the source meshes and any source-only volumes are hidden.
for o in context.view_layer.objects:
    if o.type in {'MESH','CURVE','FONT','SURFACE','VOLUME'} and working not in o.users_collection:
        o.hide_render=True;o.hide_set(True)
assert any(groups.values()),'No visible static source geometry'
for m in {m for objs in groups.values() for o in objs for m in o.data.materials}:shader_coords(m)

def merge(chunks):
    select(chunks)
    if len(chunks)>1:bpy.ops.object.join()
    return context.object

def reduce(o,budget):
    original=tri(o)
    if original<=budget:return
    select([o]);m=o.modifiers.new('Atlas triangle ceiling','DECIMATE');m.ratio=budget/original
    bpy.ops.object.modifier_apply(modifier=m.name)

def bake_group(obj,name,size):
    margin=max(2,round(size/410))
    select([obj])
    original=next((uv.name for uv in obj.data.uv_layers if uv.active_render),None)
    uv=obj.data.uv_layers.new(name='AtlasBakeUV',do_init=False);obj.data.uv_layers.active=uv;uv_name=uv.name
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.0015,correct_aspect=False)
    bpy.ops.uv.select_all(action='SELECT');bpy.ops.uv.pack_islands(rotate=True,margin=margin/size*.84,shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')
    if original:obj.data.uv_layers[original].active_render=True
    image=bpy.data.images.new('Cycles Combined '+name,size,size,float_buffer=True,alpha=False)
    image.colorspace_settings.name='Linear Rec.709'
    for m in set(obj.data.materials):
        node=m.node_tree.nodes.new('ShaderNodeTexImage');node.image=image;m.node_tree.nodes.active=node
    print('BAKE',name,tri(obj),'triangles at',size,args.samples,'spp',flush=True)
    def render(mode,passes):
        assert 'FINISHED' in bpy.ops.object.bake(type=mode,pass_filter=passes,target='IMAGE_TEXTURES',
            use_clear=True,uv_layer=uv_name,margin=margin)
    def pixels():
        rgba=np.empty((size,size,4),dtype=np.float32);image.pixels.foreach_get(rgba.reshape(-1));return rgba
    if name=='prints':
        # The original UV and full-size authored ink are kept independently.
        # Only survey the diffuse irradiance on a small offline atlas.
        render('DIFFUSE',{'DIRECT','INDIRECT'});light=pixels()
        return denoise(light) if denoise else light[:,:,:3]
    render('COMBINED',bake_pass)
    if denoise:
        rgba=pixels();rgba[:,:,:3]=denoise(rgba)
        image.pixels.foreach_set(rgba.reshape(-1));image.update()
    path=out/f'baked-{name}.jpg';image.save_render(str(path),scene=scene)
    assert path.stat().st_size>500,name
    return path

batched={}
for name,objs in groups.items():
    if not objs:continue
    o=merge(objs);reduce(o,layout[name][0]);o.data.validate(verbose=False,clean_customdata=False);o.data.update();batched[name]=o
# Keep physically authored glass present during the original direct/indirect bounce;
# replace it by lightweight alpha only after sampling all the opaque groups.
maps={}
for name,obj in batched.items():
    size=args.print_size if name=='prints' else max(128,min(2560,round(args.size*layout[name][1]/64)*64))
    maps[name]=bake_group(obj,name,size)
if denoise:denoise.close()

def assign(o,m,name):
    mesh=o.data
    mesh.materials.clear();mesh.materials.append(m)
    for f in mesh.polygons:f.material_index=0
    for attrib in list(mesh.attributes):
        if attrib.name in tech_names:mesh.attributes.remove(attrib)
    o.name=name;mesh.name=name
    return o

assets=[]
print_light={}
if 'prints' in batched:
    obj=batched.pop('prints');me=obj.data
    h,w=maps['prints'].shape[:2]
    baked=me.uv_layers['AtlasBakeUV'];samples={}
    for face in me.polygons:
        uv=sum((baked.uv[i].vector for i in face.loop_indices),baked.uv[face.loop_indices[0]].vector*0)/len(face.loop_indices)
        pix=maps['prints'][int(np.clip(round(uv.y*(h-1)),0,h-1)),int(np.clip(round(uv.x*(w-1)),0,w-1))]
        if all(np.isfinite(pix)) and np.max(pix)>.001:
            samples.setdefault(face.material_index,[]).append(pix.tolist())
    slots=sorted({f.material_index for f in me.polygons})
    for i in slots:
        source=me.materials[i]
        original=next(n.image for n in source.node_tree.nodes if n.type=='TEX_IMAGE' and n.image)
        key=source.name.removeprefix('Print • ')
        m=bpy.data.materials.new('Borrowed Eight ink '+key);m.use_nodes=True
        nodes=m.node_tree.nodes;links=m.node_tree.links
        tex=nodes.new('ShaderNodeTexImage');tex.image=original.copy();tex.image.name='Author ink '+key
        w,h=tex.image.size
        maximum=1300 if key in {'ledger','relay-board','ticket'} else 920
        if max(w,h)>maximum:tex.image.scale(max(1,round(w*maximum/max(w,h))),max(1,round(h*maximum/max(w,h))))
        shader=nodes.new('ShaderNodeBackground')
        links.new(tex.outputs[0],shader.inputs[0]);links.new(shader.outputs[0],nodes['Material Output'].inputs[0])
        me.materials[i]=m
        # Per-material light preserves the legibility of handwritten ink
        # without baking it into a noisy atlas. The broad shading remains
        # consistent with the authored lights. Cap the light lift for glTF.
        measured=np.median(samples.get(i,[(.56,.56,.56)]),axis=0)
        print_light[m.name]=[float(x) for x in np.clip(measured**.55,.29,1.)]+[1.]
        print('Ink',key,len(samples.get(i,[])),'measured fragments:',print_light[m.name],flush=True)
    for u in list(me.uv_layers):
        if u.name!='AtlasSourceUV':me.uv_layers.remove(u)
    me.uv_layers.active_index=0;me.uv_layers[0].active_render=True
    for attr in list(me.attributes):
        if attr.name in tech_names:me.attributes.remove(attr)
    obj.name='Borrowed Eight original ink';me.name=obj.name
    assets.append(obj)
for name,obj in batched.items():
    m=bpy.data.materials.new('Cycles Combined '+name);m.use_nodes=True
    nodes=m.node_tree.nodes;links=m.node_tree.links
    tex=nodes.new('ShaderNodeTexImage');tex.image=bpy.data.images.load(str(maps[name]))
    shader=nodes.new('ShaderNodeBackground');links.new(tex.outputs[0],shader.inputs[0])
    links.new(shader.outputs[0],nodes['Material Output'].inputs[0])
    for layer in list(obj.data.uv_layers):
        if layer.name!='AtlasBakeUV':obj.data.uv_layers.remove(layer)
    obj.data.uv_layers.active_index=0
    assets.append(assign(obj,m,'Borrowed Eight '+name))

for kind,objects in lenses.items():
    if not objects:continue
    obj=merge(objects);reduce(obj,14_000)
    m=bpy.data.materials.new('Offline optics approximation '+kind);m.use_nodes=True
    m.surface_render_method='BLENDED';shader=m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(.62,.78,.89,1)
    shader.inputs['Roughness'].default_value=.25
    shader.inputs['Alpha'].default_value=.12 if kind=='window' else .18
    shader.inputs['Metallic'].default_value=.12
    assets.append(assign(obj,m,'Borrowed Eight glass '+kind))
total=sum(map(tri,assets))
assert 0<total<=620000
select(assets)
assert 'FINISHED' in bpy.ops.export_scene.gltf(filepath=str(out/'scene.glb'),export_format='GLB',use_selection=True,
    export_yup=True,export_animations=False,export_cameras=False,export_lights=False,export_extras=False,export_image_format='JPEG')
if print_light:
    path=out/'scene.glb';blob=path.read_bytes();header=struct.unpack_from('<4sII',blob)
    assert header[:2]==(b'glTF',2)
    size,kind=struct.unpack_from('<I4s',blob,12);assert kind==b'JSON'
    data=json.loads(blob[20:20+size]);matched=set()
    for m in data['materials']:
        if m.get('name') not in print_light:continue
        m.setdefault('pbrMetallicRoughness',{})['baseColorFactor']=print_light[m['name']]
        matched.add(m['name'])
    assert matched==set(print_light),'Every printed material must be transferred'
    chunk=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
    chunk+=b' '*((-len(chunk))%4);binary=blob[20+size:]
    path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,20+len(chunk)+len(binary),len(chunk),b'JSON')+chunk+binary)
(out/'bake-report.json').write_text(json.dumps(dict(samples=args.samples,triangles=total,filtered_lightmaps=bool(denoise),
    original_ink_materials=len(print_light),
    groups={name:{'triangles':tri(o),'receivers':len(source_groups[name])} for name,o in batched.items()},
    optics=[kind for kind,objs in lenses.items() if objs]),indent=2)+'\n')
