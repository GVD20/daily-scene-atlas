"""Transfer the actual packed floating-bar project to the web: isolated UV
atlases baked in Cycles and separate marked optics. Never save the .blend."""
import argparse,bpy,bmesh,json,math,sys
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('out',type=Path);p.add_argument('--size',type=int,default=1536)
p.add_argument('--samples',type=int,default=10);p.add_argument('--threads',type=int,default=2)
p.add_argument('--face-budget',type=int,default=420000)
a=p.parse_args(sys.argv[sys.argv.index('--')+1:])
assert 128<=a.size<=2560 and 1<=a.samples<=48 and 1<=a.threads<=8
a.out=a.out.resolve();a.out.mkdir(parents=True,exist_ok=True)
bl=bpy.context;s=bl.scene;s.render.engine='CYCLES';s.cycles.device='CPU'
s.cycles.samples=a.samples;s.cycles.max_bounces=5;s.cycles.diffuse_bounces=3;s.cycles.glossy_bounces=2
s.cycles.use_denoising=False;s.cycles.use_adaptive_sampling=False
s.render.threads_mode='FIXED';s.render.threads=a.threads
s.render.bake.target='IMAGE_TEXTURES';s.render.bake.margin_type='EXTEND';s.render.bake.use_clear=True

def label(o):return ' '.join([o.name,*[c.name for c in o.users_collection]]).lower()
def sea(o):
    n=label(o)
    return any(w in n for w in ['ocean','sea surface','haze','fog volume','atmosphere','distant horizon'])
def zone(o):
    n=label(o)
    if any(w in n for w in ['saloon','optics','crt','radio','table','serving','still life','bottle','glass','label','stereo','interior']):
        return 'interior'
    if any(w in n for w in ['counter','seat','bench','booth','drawer','jukebox','under bar','chair','rack']):
        return 'furnishing'
    if any(w in n for w in ['deck','pontoon','hull','boat','rail','piling','fender','mooring','beacon','pier']):
        return 'deck'
    return 'shell'

def optic(m):
    n=m.name.lower()
    kind=m.get('bar_optics')
    for tag in ['glass','contact','spirit','volume','ice','mist']:
        if n.startswith('bar | '+tag+' |'):kind=tag
    if kind=='volume':return 'omit'
    if kind=='mist':kind='dew'
    if not kind and ('window glass' in n or 'glazing' in n):kind='pane'
    bsdf=(next((v for v in m.node_tree.nodes if v.type=='BSDF_PRINCIPLED'),None)
          if m.use_nodes and m.node_tree else None)
    if not kind and bsdf and bsdf.inputs['Transmission Weight'].default_value>.24:
        kind='pane' if any(v in n for v in ['window','pane','glazing']) else 'glass'
    if not kind:return None
    rgb=m.get('bar_rgb',bsdf.inputs['Base Color'].default_value[:3] if bsdf else [.83,.94,.90])
    ior=m.get('bar_ior',bsdf.inputs['IOR'].default_value if bsdf else 1.51)
    return (str(kind),tuple(round(max(.04,min(1.,float(c))),3) for c in rgb),round(float(ior),3))

def select(items):
    bpy.ops.object.select_all(action='DESELECT')
    for o in items:o.select_set(True)
    bl.view_layer.objects.active=items[0]

def keep_faces(data,keep):
    if len(keep)==len(data.polygons):return
    bm=bmesh.new();bm.from_mesh(data);bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.index not in keep],context='FACES')
    extra=[v for v in bm.verts if not v.link_faces]
    if extra:bmesh.ops.delete(bm,geom=extra,context='VERTS')
    bm.to_mesh(data);bm.free();data.update()

src=[o for o in bl.view_layer.objects if o.type in {'MESH','CURVE','FONT','SURFACE','META'} and o.visible_get() and not o.hide_render]
work=bpy.data.collections.new('Web transfer');s.collection.children.link(work)
bakes={};lenses={};assets=[]
dg=bl.evaluated_depsgraph_get()
neutral=bpy.data.materials.new('Neutral');neutral.use_nodes=True
for orig in sorted(src,key=lambda ob:ob.name):
    if sea(orig):
        orig.hide_render=True
        continue
    try:data=bpy.data.meshes.new_from_object(orig.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg)
    except RuntimeError:continue
    if not data or not len(data.polygons):
        if data:bpy.data.meshes.remove(data)
        continue
    if not data.materials:data.materials.append(neutral)
    for idx,m in enumerate(data.materials):
        if m is None:data.materials[idx]=neutral
    keys=[optic(m) for m in data.materials];regions={}
    for f in data.polygons:regions.setdefault(keys[f.material_index],set()).add(f.index)
    for key,faces in regions.items():
        if key=='omit':continue
        copy=data if len(regions)==1 else data.copy()
        keep_faces(copy,faces)
        o=bpy.data.objects.new(orig.name+' • receiver',copy);work.objects.link(o)
        o.matrix_world=orig.matrix_world.copy()
        if key is None:bakes.setdefault(zone(orig),[]).append(o)
        else:lenses.setdefault(key,[]).append(o)
    if not data.users:bpy.data.meshes.remove(data)
    orig.hide_render=True;orig.hide_set(True)

face_count=sum(len(o.data.polygons) for group in list(bakes.values())+list(lenses.values()) for o in group)
assert bakes and 0<face_count<=a.face_budget,f'No usable static source or too many polygons: {face_count}'
print('Source',face_count,'faces,',len(src),'objects; baked groups',[(k,len(g)) for k,g in bakes.items()],
      'optical groups',len(lenses),flush=True)

maps=[]
for key,objs in sorted(bakes.items()):
    size=max(128,min(2560,round(a.size*(1.25 if key in ['interior','shell'] else 1)/64)*64))
    if len(objs)<=2 and sum(len(o.data.polygons) for o in objs)<200:size=min(size,640)
    margin=max(3,round(size/512))
    select(objs)
    original={o:next((uv.name for uv in o.data.uv_layers if uv.active_render),None) for o in objs}
    for o in objs:o.data.uv_layers.active=o.data.uv_layers.new(name='WebLightUV',do_init=False)
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(67),island_margin=.0018,correct_aspect=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True,margin=margin/size*.86,shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in objs:
        if original[o]:o.data.uv_layers[original[o]].active_render=True
    image=bpy.data.images.new('Cycles Combined '+key,size,size,float_buffer=True,alpha=False)
    image.colorspace_settings.name='Linear Rec.709'
    for mat in {m for o in objs for m in o.data.materials}:
        mat.use_nodes=True;nodes=mat.node_tree.nodes
        n=nodes.new('ShaderNodeTexImage');n.image=image;nodes.active=n
    print('Cycles Combined',key,size,a.samples,len(objs),flush=True)
    assert 'FINISHED' in bpy.ops.object.bake(type='COMBINED',pass_filter={'COLOR','DIFFUSE','DIRECT','INDIRECT','EMIT'},
        target='IMAGE_TEXTURES',use_clear=True,uv_layer=objs[0].data.uv_layers.active.name,margin=margin)
    s.render.image_settings.file_format='JPEG';s.render.image_settings.color_mode='RGB';s.render.image_settings.quality=92
    path=a.out/f'baked-{key}.jpg';image.save_render(str(path),scene=s)
    assert path.stat().st_size>2000
    maps.append((key,objs,path))

# Do not swap earlier receiver batches before a later bounce sees original materials.
def combined(objs,mat,name):
    for o in objs:
        me=o.data
        me.materials.clear();me.materials.append(mat)
        for f in me.polygons:f.material_index=0
    select(objs)
    if len(objs)>1:bpy.ops.object.join()
    o=bl.object;o.name=name;o.data.name=name
    assets.append(o)
    return o

for key,objs,path in maps:
    mat=bpy.data.materials.new('Cycles Combined • '+key);mat.use_nodes=True
    nodes=mat.node_tree.nodes;links=mat.node_tree.links
    tex=nodes.new('ShaderNodeTexImage');tex.image=bpy.data.images.load(str(path));tex.image.name='Cycles bake '+key
    em=nodes.new('ShaderNodeBackground')
    links.new(tex.outputs[0],em.inputs[0]);links.new(em.outputs[0],nodes['Material Output'].inputs[0])
    for o in objs:
        me=o.data;keep=me.uv_layers.active.name
        for layer in list(me.uv_layers):
            if layer.name!=keep:me.uv_layers.remove(layer)
        me.uv_layers.active_index=0
    combined(objs,mat,'Bar • '+key)['atlas_baked']='Cycles Combined: diffuse albedo, direct, 3 indirect diffuse bounces, emission'

for idx,((kind,rgb,ior),objs) in enumerate(sorted(lenses.items())):
    mat=bpy.data.materials.new('Lens • '+kind);mat.use_nodes=True
    bsdf=mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value=(*rgb,1);bsdf.inputs['Roughness'].default_value=.17
    o=combined(objs,mat,f'Optics • {kind} {idx+1}')
    for q in (o,mat):q['bar_optics']=kind;q['bar_rgb']=list(rgb);q['bar_ior']=ior

assert 1<=len(assets)<=143
select(assets)
assert 'FINISHED' in bpy.ops.export_scene.gltf(filepath=str(a.out/'scene.glb'),export_format='GLB',use_selection=True,
    export_yup=True,export_animations=False,export_cameras=False,export_lights=False,export_extras=True,export_image_format='JPEG')
(a.out/'bake-report.json').write_text(json.dumps({'samples':a.samples,'threads':a.threads,'faces':face_count,
    'atlases':len(maps),'opticalDraws':len(lenses)},indent=2)+'\n')
