"""One-shot web transfer for modest, opaque, static Blender scenes with real geometry.
Run in a disposable background Blender process. Does not write to the source .blend.
"""
import bpy,sys,math
from pathlib import Path
args=sys.argv[sys.argv.index('--')+1:]
out=Path(args[0]).resolve();out.mkdir(parents=True,exist_ok=True)
res=int(args[1]) if len(args)>1 else 2048
samples=int(args[2]) if len(args)>2 else 8
assert 64<=res<=4096 and 1<=samples<=128
sc=bpy.context.scene
sc.render.engine='CYCLES';sc.cycles.device='CPU'
sc.cycles.samples=samples;sc.cycles.max_bounces=3
sc.cycles.use_denoising=False;sc.cycles.use_adaptive_sampling=False
sc.render.threads_mode='FIXED';sc.render.threads=3
sc.render.bake.margin=5;sc.render.bake.margin_type='EXTEND'
sc.render.bake.target='IMAGE_TEXTURES';sc.render.bake.use_clear=True
sc.view_settings.view_transform='Standard';sc.view_settings.look='None';sc.view_settings.exposure=0
bpy.ops.object.select_all(action='DESELECT')
objects=[o for o in bpy.context.view_layer.objects if o.type in {'MESH','CURVE','FONT','SURFACE'} and not o.hide_render and o.visible_get()]
assert objects,'No visible render geometry'
for o in objects:o.select_set(True)
bpy.context.view_layer.objects.active=objects[0]
bpy.ops.object.convert(target='MESH')
objects=list(bpy.context.selected_objects)
assert sum(len(o.data.polygons) for o in objects)<250000,'Create a lighter web proxy first'
# Freeze procedural object coordinates before joining by baking each object
# independently into the same UV atlas. Group tiny meshes upstream to save time.
for o in objects:
    if not o.data.materials:o.data.materials.append(bpy.data.materials.new('Neutral'))
    uv=o.data.uv_layers.new(name='AtlasUV',do_init=False)
    o.data.uv_layers.active=uv
    for m in o.data.materials:
        assert m and m.library is None,'Localise assets and fill empty material slots first'
        m.use_nodes=True
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(62),island_margin=.003,correct_aspect=False)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True,margin=.004,shape_method='AABB')
bpy.ops.object.mode_set(mode='OBJECT')
image=bpy.data.images.new('DiffuseLight',res,res,alpha=False,float_buffer=True)
image.colorspace_settings.name='Linear Rec.709'
for m in {m for o in objects for m in o.data.materials}:
    nodes=m.node_tree.nodes;n=nodes.new('ShaderNodeTexImage')
    n.image=image;nodes.active=n
# Capture emission and direct/indirect diffuse; avoid freezing specular highlights.
sc.render.bake.use_clear=False
for o in objects:
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
    assert 'FINISHED' in bpy.ops.object.bake(type='COMBINED',pass_filter={'COLOR','DIFFUSE','DIRECT','INDIRECT','EMIT'},
        target='IMAGE_TEXTURES',use_clear=False,uv_layer='AtlasUV',margin=5,margin_type='EXTEND')
sc.render.image_settings.file_format='JPEG';sc.render.image_settings.quality=92
sc.render.image_settings.color_mode='RGB';sc.view_settings.view_transform='AgX'
texture=out/'lit.jpg';image.save_render(str(texture),scene=sc)
mat=bpy.data.materials.new('Cycles diffuse');mat.use_nodes=True
n=mat.node_tree.nodes;l=mat.node_tree.links
tex=n.new('ShaderNodeTexImage');tex.image=bpy.data.images.load(str(texture))
em=n.new('ShaderNodeBackground');l.new(tex.outputs[0],em.inputs[0]);l.new(em.outputs[0],n['Material Output'].inputs[0])
for o in objects:
    o.select_set(True);m=o.data;m.materials.clear();m.materials.append(mat)
    for layer in list(m.uv_layers):
        if layer.name!='AtlasUV':m.uv_layers.remove(layer)
    m.uv_layers.active_index=0
bpy.context.view_layer.objects.active=objects[0]
if len(objects)>1:bpy.ops.object.join()
bpy.context.object.name='Architecture';bpy.context.object.data.name='Baked surface'
assert 'FINISHED' in bpy.ops.export_scene.gltf(filepath=str(out/'scene.glb'),export_format='GLB',use_selection=True,export_yup=True,
    export_animations=False,export_cameras=False,export_lights=False,export_extras=False,export_image_format='JPEG')
