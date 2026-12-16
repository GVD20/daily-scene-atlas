"""Web transfer from the FINAL relit Osaka .blend. No photo inputs.
Keep the authoring file untouched. Run in an external build directory with -t 2.
"""
from collections import defaultdict
from pathlib import Path
import bpy, numpy as np, time, json, math, sys, struct
from mathutils import Vector
work=Path(sys.argv[sys.argv.index('--')+1]).resolve();work.mkdir(parents=True,exist_ok=True)
source=bpy.context.scene
assert source.get('lighting_revision') and bpy.data.images.get('lettering.png').packed_file
source.frame_set(16)
t0=time.monotonic()
def log(*a):print(f'{time.monotonic()-t0:.1f}s',*a,flush=True)
def attrs(items,name,width=3,dtype='f'):
    a=np.empty(len(items)*width,dtype=dtype);items.foreach_get(name,a)
    return a.reshape(-1,width) if width>1 else a
def vec(v):return np.asarray(v,dtype='f')
def world_points(v,o):
    m=vec(o.matrix_world)
    return v@m[:3,:3].T+m[:3,3]
def swizzle(v):
    a=v[:,[0,2,1]].copy();a[:,2]*=-1;return a
def shoulder(rgb):
    rgb=np.maximum(0,rgb)
    return np.round(255*(1-np.exp(-1.58*np.minimum(.61,rgb))*(1+1.58*np.maximum(rgb-.61,0)/2.21)**(-2.21))).astype('B')
def grain(p):
    return .92+.096*np.sin(p[:,0]*.55+.4*np.sin(p[:,2]*.3))*np.sin(p[:,1]*.42)
segments=defaultdict(list)
bake_silhouettes=[]
counts=defaultdict(int)
def append(name,v,rgb,uv=None):
    if not len(v):return
    segments[name].append((v.reshape(-1,3),rgb.reshape(-1,3),None if uv is None else uv.reshape(-1,2)))
    counts[name]+=len(v)
def extract(o):
    mesh=o.data;mesh.calc_loop_triangles()
    p=mesh.polygons
    attr=mesh.attributes.get('Radiance')
    colors=attrs(attr.data,'vector') if attr else np.ones((len(p),3),'f')*.08
    uv=None
    if mesh.uv_layers:
        uv=attrs(mesh.uv_layers.active.uv,'vector',2)
    return (attrs(mesh.vertices,'co'),attrs(p,'center'),attrs(p,'normal'),attrs(p,'area',1),
            attrs(mesh.loop_triangles,'vertices',3,'i'),attrs(mesh.loop_triangles,'polygon_index',1,'i'),
            attrs(mesh.loop_triangles,'loops',3,'i'),colors,uv)
# Clump positions and hues are estimated from actual leaf geometry,
# so the original variants and all planted transforms survive.
phi=(1+math.sqrt(5))/2
ico=vec([(-1,phi,0),(1,phi,0),(-1,-phi,0),(1,-phi,0),(0,-1,phi),(0,1,phi),
         (0,-1,-phi),(0,1,-phi),(phi,0,-1),(phi,0,1),(-phi,0,-1),(-phi,0,1)])*.525731
ico_tri=np.array([(0,11,5),(0,5,1),(0,1,7),(0,7,10),(0,10,11),(1,5,9),(5,11,4),
 (11,10,2),(10,7,6),(7,1,8),(3,9,4),(3,4,2),(3,2,6),(3,6,8),(3,8,9),
 (4,9,5),(2,4,11),(6,2,10),(8,6,7),(9,8,1)])
def crown(data):
    _,p,n,area,tris,ti,ui,rgb,uv=data
    z=p[:,2];keep=(z>np.quantile(z,.11))&(area<.36)
    p=p[keep];rgb=rgb[keep]
    cell=np.floor(p/1.13+.4).astype('i')
    _,j=np.unique(cell,axis=0,return_inverse=True);j=j.ravel()
    count=np.bincount(j)
    means=lambda x:np.stack([np.bincount(j,weights=v)/count for v in x.T],axis=1)
    mean=means(p);pal=means(rgb)
    d=np.sqrt(np.maximum(.025,means(p*p)-mean*mean))
    # Broadest, densest crown cells first. Nearby silhouettes keep more clumps.
    rank=np.argsort(-count*(1+.10*mean[:,2]))
    return mean[rank],d[rank],pal[rank]
def tree(o,data,cache):
    if o.data.name not in cache:cache[o.data.name]=crown(data)
    centers,rad,shade=cache[o.data.name]
    xy=vec(o.location)[:2];detail=17 if np.linalg.norm(xy-[-54,-180])<170 else 10
    centers=centers[:detail];rad=rad[:detail];shade=shade[:detail]
    if not len(centers):return
    n=len(centers)
    jitter=1+.12*np.cos(centers[:,None,0]*3.51+np.arange(12)[None,:]*7.91)
    verts=centers[:,None,:]+ico[None,:,:]*jitter[:,:,None]*(.57+rad[:,None,:]*2.7)
    pos=world_points(verts.reshape(-1,3),o).reshape(n,12,3)
    hue=.68+.77*np.clip(ico[ico_tri].mean(1)[:,2],-.9,1)
    C=shoulder(shade[:,None,:]*hue[None,:,None]*np.array([1.66,1.27,1.14])+[.011,.013,.017])
    xyz=pos[:,ico_tri,:].reshape(-1,3,3)
    rgb=np.repeat(C.reshape(-1,3)[:,None,:],3,axis=1)
    append('Tennoji foliage',xyz,rgb)
def compute(o,data,section):
    v,loc,n,area,tri,pidx,ui,rgb,uv=data
    loc=world_points(loc,o)
    nr=n@vec(o.matrix_world)[:3,:3].T
    nr/=np.maximum(1e-7,np.linalg.norm(nr,axis=1,keepdims=True))
    far=np.linalg.norm(loc[:,:2],axis=1)
    bright=rgb.max(1)
    name=o.name
    keep=(area>.0001)&~((nr[:,2]<-.95)&(loc[:,2]<.02)&(area<1e4))
    if section=='02':keep&=(area>=.0055)|((area>.0011)&(bright>.85))
    elif name.startswith('Merchant'):
        keep&=(area>.119)|((area>.028)&(bright>1.1))
    elif name.startswith('Lightwell'):
        keep&=(area>.044)|((area>.012)&(bright>1.8))
    elif name.startswith('Tennoji'):
        keep&=(area>.41)|((area>.075)&(bright>.68))
    elif name.split(' • ')[0]=='Apartment':
        # Strip subpixel utility ledges from distant linked blocks, preserving mass,
        # roof breaks, bracket rows and a mottled selection of window lamps.
        keep&=(area>np.where(far<480,2.5,10))|((area>1)&(bright>np.where(far<490,.24,.49)))
        keep&=(nr[:,2]>-.55)
    elif name.startswith('Residential'):
        keep&=(area>1.28)|((area>.23)&(bright>.56))
    elif name.startswith('Architectural'):
        keep&=(area>.34)|((area>.045)&(bright>.44))
    elif name.startswith('West of'):
        keep&=(area>102)|((area>19)&(bright>.52))
    elif name.startswith('Endless roofs'):
        keep&=(area>120)
    elif name.startswith('East quarter'):
        keep&=(area>24)|((area>.28)&(bright>.62))
    elif name.startswith('The disappearing'):
        keep&=(area>14)
    elif name.startswith('商店街'):
        keep&=(area>.13)|((area>.027)&(bright>.35))
    elif section.startswith('04b'):
        keep&=(area>.049)|((area>.014)&(bright>1))
    elif section=='04':
        keep&=(area>.025)|((area>.006)&(bright>.22))
    elif name.startswith('Public works'):
        keep&=(area>.37)|((area>.105)&(bright>.44))
    templ=['Japonica','活字']
    sign=uv is not None and any(name.startswith(x) for x in templ)
    selected=keep[pidx]
    if not selected.any():return
    v=world_points(v,o);face=pidx[selected]
    if section=='02':group='Tsutenkaku tower'
    elif sign:group='Lettering'
    elif section in ('04','04b'):group='Hanshin Expressway'
    elif section=='06':group='Tennoji structures'
    elif section in ('03','08','09') and (name.startswith(('Merchant','Lightwell','Rainwater','Shinsekai','商店街','East signs'))):group='Shinsekai streets'
    elif name.startswith(('Apartment','Endless roofs','The disappearing','West of','East quarter')):
        group='Skyline'
    else:group='City blocks'
    xyz=v[tri[selected]]
    N=nr[face]
    tone=rgb[face].copy()
    if sign:
        tone=np.clip(tone*.64,.21,2.1)
    else:
        gain=(.815 + N@np.array([-.20,-.09,.43],'f'))
        tone*=np.maximum(.53,gain)[:,None]
        tone*=grain(loc[face])[:,None]
        L=tone@np.array([.2126,.7152,.0722],'f')
        # Compared with the Cycles negative: separate cool reflected skylight
        # from saturated warm practicals without giving evening shadows a black floor.
        tone=tone*np.array([.98,1.06,1.19])+np.maximum(0,.04-L)[:,None]*[.14,.21,.31]
        if name.startswith('The disappearing'):tone*=.39
        if section=='02':
            power=np.clip((tone.max(1)-.33)*.69,0,.72)
            tone=tone*(1-.47*power[:,None])+np.minimum(tone.max(1),4.2)[:,None]*power[:,None]*[.69,.64,.72]
        if group in ('Skyline','City blocks'):
            tone+=.018*np.clip((far[face]-470)/700,0,1)[:,None]*[.56,.92,1.3]
    C=shoulder(tone)
    color=np.repeat(C[:,None,:],3,axis=1)
    if sign:
        coord=uv[ui[selected]].copy();coord[:,:,1]=1-coord[:,:,1]
        append(group,xyz,color,coord)
    else:append(group,xyz,color)
    if group in ('Tsutenkaku tower','Shinsekai streets','City blocks','Hanshin Expressway','Tennoji structures'):
        p=loc[face];wet=(abs(p[:,0])<180)&(p[:,1]>-240)&(p[:,1]<144)
        # Use significant surfaces from the same authoring meshes as light blockers.
        k=wet&(area[face]>np.where(group=='Tsutenkaku tower',.19,1.6))&(p[:,2]>1.0)
        if k.any():bake_silhouettes.append(xyz[k].copy())
cache={};crowns={}
for cl in source.collection.children:
    group=cl.name.split(' ')[0]
    if group not in {'02','03','04','04b','05','06','08','09'}:continue
    for o in cl.objects:
        if o.type!='MESH' or o.hide_render:continue
        m=o.data
        if m.name not in cache:cache[m.name]=extract(o)
        data=cache[m.name]
        if group=='06' and o.name.startswith(('天王寺','低木')):tree(o,data,crowns)
        else:compute(o,data,group)
    log(cl.name,dict(counts))
del cache
assert 'Tennoji foliage' in segments
def output_model():
    # Pack independent terrain/architecture groups into a handful of draws,
    # welding identical flat colour corners before the Meshopt phase.
    doc={'asset':{'version':'2.0','generator':'Daily Atlas / Cycles Osaka transfer'},
         'extensionsUsed':['KHR_materials_unlit'],
         'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'materials':[],
         'samplers':[{'wrapS':33071,'wrapT':33071}],'textures':[],'images':[],
         'accessors':[],'bufferViews':[]}
    stream=bytearray()
    def put(key,value):doc[key].append(value);return len(doc[key])-1
    def view(raw):
        stream.extend(bytes(-len(stream)%4));i=len(stream);stream.extend(raw)
        return put('bufferViews',dict(buffer=0,byteOffset=i,byteLength=len(raw)))
    def acc(a,key):
        a=np.ascontiguousarray(a);dim=a.shape[1] if a.ndim>1 else 1
        d=dict(type='VEC'+str(dim) if dim>1 else 'SCALAR',
          componentType={'B':5121,'I':5125,'f':5126}[a.dtype.char],count=len(a),bufferView=view(a.tobytes()))
        if a.dtype.char=='B':d['normalized']=True
        if key=='POSITION':d.update(min=a.min(0).tolist(),max=a.max(0).tolist())
        return put('accessors',d)
    names=work/'signs.jpg'
    if not names.exists():
        image=bpy.data.images['lettering.png'].copy()
        image.scale(1536,1536)
        image.file_format='JPEG';image.filepath_raw=str(names);image.save(quality=91)
        bpy.data.images.remove(image)
    raw=names.read_bytes()
    # A generated lettering atlas from the project; no external photography.
    tex=put('images',{'name':'Printed signs','mimeType':'image/jpeg','bufferView':view(raw)})
    tex=put('textures',{'sampler':0,'source':tex})
    for name,rows in segments.items():
        v=swizzle(np.concatenate([a for a,_,_ in rows],axis=0)).astype('f')
        rgb=np.concatenate([b for _,b,_ in rows],axis=0)
        hasUV=name=='Lettering'
        uv=np.concatenate([c for _,_,c in rows],axis=0) if hasUV else None
        code=np.column_stack([v.round(3),rgb] + ([uv.round(6)] if hasUV else []))
        _,j,m=np.unique(code,axis=0,return_index=True,return_inverse=True);m=m.ravel()
        # Discard degenerate triangles after welding.
        t=m.reshape(-1,3)
        t=t[(t[:,0]!=t[:,1])&(t[:,1]!=t[:,2])&(t[:,2]!=t[:,0])]
        at={'POSITION':acc(v[j],'POSITION'),'COLOR_0':acc(rgb[j],'COLOR_0')}
        if hasUV:at['TEXCOORD_0']=acc(uv[j],'TEXCOORD_0')
        material={'name':name,'doubleSided':True,'extensions':{'KHR_materials_unlit':{}}}
        if hasUV:material['pbrMetallicRoughness']={'baseColorTexture':{'index':tex}}
        prim={'attributes':at,'indices':acc(t.astype('I').ravel(),'indices'),'material':put('materials',material)}
        mesh=put('meshes',{'name':name,'primitives':[prim]})
        doc['scenes'][0]['nodes'].append(put('nodes',{'name':name,'mesh':mesh}))
        log('Mesh',name,len(t),'triangles',len(j),'vertices')
    stream.extend(bytes(-len(stream)%4));doc['buffers']=[{'byteLength':len(stream)}]
    j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
    with (work/'scene.glb').open('wb') as f:
        f.write(struct.pack('<4sIII4s',b'glTF',2,28+len(j)+len(stream),len(j),b'JSON'));f.write(j)
        f.write(struct.pack('<I4s',len(stream),b'BIN\x00'));f.write(stream)
output_model()
def bake():
    # Actual relit Cycles practicals and indirect light, using the same
    # simplified subset as occluders. Project onto the street-only web layer;
    # details and luminance elsewhere remain the original Radiance attributes.
    sc=bpy.data.scenes.new('Atlas twilight transfer')
    sc.world=source.world;sc.render.engine='CYCLES';sc.cycles.device='CPU'
    sc.render.threads_mode='FIXED';sc.render.threads=2
    sc.cycles.samples=2;sc.cycles.max_bounces=2;sc.cycles.diffuse_bounces=1
    sc.cycles.use_adaptive_sampling=False;sc.cycles.use_denoising=False
    bpy.context.window.scene=sc
    im=bpy.data.images.new('Atlas Osaka · street light',width=768,height=768,alpha=False)
    mat=bpy.data.materials.new('Diffuse transfer');mat.use_nodes=True
    n=mat.node_tree.nodes;l=mat.node_tree.links
    diff=n.new('ShaderNodeBsdfDiffuse');diff.inputs[0].default_value=(.71,.71,.71,1)
    l.new(diff.outputs[0],n['Material Output'].inputs[0])
    node=n.new('ShaderNodeTexImage');node.image=im;n.active=node
    def object(name,verts,faces):
        m=bpy.data.meshes.new(name);m.from_pydata(verts,[],faces)
        m.materials.append(mat)
        o=bpy.data.objects.new(name,m);sc.collection.objects.link(o)
        return o
    log('Street bake blockers',sum(map(len,bake_silhouettes)))
    tr=np.concatenate(bake_silhouettes,axis=0)
    v,idx=np.unique(tr.reshape(-1,3).round(3),axis=0,return_inverse=True)
    object('Blockers',v.tolist(),idx.reshape(-1,3).tolist())
    recv=object('Transfer surface',[(-166,-215,.17),(164,-215,.17),(164,120,.17),(-166,120,.17)],[(0,1,2,3)])
    uv=recv.data.uv_layers.new(name='World domain')
    uv.uv.foreach_set('vector',[0,0,1,0,1,1,0,1])
    nlamps=0
    for o in source.objects:
        if o.type!='LIGHT' or o.hide_render:continue
        p=o.matrix_world.translation
        if o.data.type not in ('SUN','AREA','POINT','SPOT'):continue
        if o.data.type!='SUN' and (not -185<p.x<182 or not -225<p.y<135):continue
        new=bpy.data.objects.new('Practical',o.data)
        sc.collection.objects.link(new);new.matrix_world=o.matrix_world.copy();nlamps+=1
    log('Using relit Cycles lights',nlamps)
    recv.select_set(True);bpy.context.view_layer.objects.active=recv
    sc.render.bake.target='IMAGE_TEXTURES';sc.render.bake.margin=0
    assert 'FINISHED' in bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},target='IMAGE_TEXTURES')
    px=np.empty(768*768*4,np.float32);im.pixels.foreach_get(px)
    rgb=px.reshape(-1,4)[:,:3]
    log('Real bake radiance percentiles',np.percentile(rgb.max(1),[.0,10,50,90,99,100]).tolist())
    assert np.percentile(rgb.max(1),99)>.028
    # A radiance encoding for 8-bit display texture; clipping only very bright
    # emitters where the viewport handles the cinematic shoulder separately.
    px.reshape(-1,4)[:,:3]=np.minimum(1,rgb*.72)
    im.pixels.foreach_set(px)
    im.filepath_raw=str(work/'practical.jpg');im.file_format='JPEG';im.save(quality=89)
    log('Practical map written')
if not (work/'practical.jpg').exists():bake()
