"""Render a Cycles atmosphere panorama and true AO clay image from observatory.blend."""
from pathlib import Path
import bpy, sys, math
bpy.context.preferences.filepaths.save_version=0
out=Path(sys.argv[sys.argv.index('--')+1]).resolve();out.mkdir(exist_ok=True,parents=True)
sc=bpy.context.scene
sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.render.threads_mode='FIXED';sc.render.threads=2
sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGB'
sc.cycles.use_adaptive_sampling=True;sc.cycles.adaptive_threshold=.065
sc.cycles.use_denoising=True
cols=list(sc.collection.children)
def render(tag,wh,samples):
    sc.render.resolution_x,sc.render.resolution_y=wh
    sc.cycles.samples=samples
    sc.render.filepath=str(out/(tag+'.png'))
    bpy.ops.render.render(write_still=True)
if not (out/'sky.png').exists():
    original=sc.camera
    for c in cols[:7]:c.hide_render=True
    data=bpy.data.cameras.new('Atmosphere sphere');pano=bpy.data.objects.new('Atmosphere sphere',data)
    sc.collection.objects.link(pano)
    pano.location=(3,-6,5)
    pano.rotation_euler=(math.pi/2,0,-math.pi/2)
    data.type='PANO';data.panorama_type='EQUIRECTANGULAR';data.clip_end=1400
    sc.camera=pano
    render('sky',(1120,560),3)
    sc.camera=original
    for c in cols[:7]:c.hide_render=False
if not (out/'white-ao.png').exists():
    for c in cols[7:]:c.hide_render=True
    clay=bpy.data.materials.new('Raytraced alabaster');clay.use_nodes=True
    nodes=clay.node_tree.nodes;links=clay.node_tree.links
    ao=nodes.new('ShaderNodeAmbientOcclusion');ao.samples=16;ao.inputs['Distance'].default_value=2.5
    geom=nodes.new('ShaderNodeNewGeometry')
    dot=nodes.new('ShaderNodeVectorMath');dot.operation='DOT_PRODUCT';dot.inputs[1].default_value=(-.57,-.374,.72);links.new(geom.outputs['Normal'],dot.inputs[0])
    light=nodes.new('ShaderNodeMath');light.operation='MULTIPLY_ADD';light.inputs[1].default_value=.232;light.inputs[2].default_value=.65;links.new(dot.outputs['Value'],light.inputs[0])
    fill=nodes.new('ShaderNodeMath');fill.operation='MULTIPLY_ADD';fill.inputs[1].default_value=.82;fill.inputs[2].default_value=.16;links.new(ao.outputs['AO'],fill.inputs[0])
    shade=nodes.new('ShaderNodeMath');shade.operation='MULTIPLY';links.new(fill.outputs[0],shade.inputs[0]);links.new(light.outputs[0],shade.inputs[1])
    e=nodes.new('ShaderNodeEmission');links.new(shade.outputs[0],e.inputs[0]);links.new(e.outputs[0],nodes['Material Output'].inputs[0])
    sc.view_layers[0].material_override=clay
    world=bpy.data.worlds.new('Clay neutral');world.use_nodes=True;world.node_tree.nodes['Background'].inputs[0].default_value=(.18,.18,.18,1);sc.world=world
    sc.view_settings.view_transform='Standard';sc.view_settings.look='None';sc.view_settings.exposure=0
    render('white-ao',(1120,700),5)
