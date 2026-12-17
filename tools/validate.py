#!/usr/bin/env python3
"""Validate every public scene. --add YYYY-MM-DD-slug prepends a validated entry."""
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse
import argparse,json,re,struct,sys,math
ROOT=Path(__file__).resolve().parents[1]
SCENES=ROOT/'scenes'
LICENSES={'CC BY-SA 4.0':'https://creativecommons.org/licenses/by-sa/4.0/',
          'CC BY 4.0':'https://creativecommons.org/licenses/by/4.0/',
          'CC BY 2.0':'https://creativecommons.org/licenses/by/2.0/',
          'CC0 1.0':'https://creativecommons.org/publicdomain/zero/1.0/',
          'Public domain':None,'Original':None,'AI generated':None}
def check(value,msg):
    if not value:raise ValueError(msg)
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def http(s):return urlparse(s).scheme=='https' and bool(urlparse(s).netloc)
def solid(value):return isinstance(value,str) and value.strip()
def file(folder,name,ext='webp|png|jpe?g|glb'):
    check(isinstance(name,str) and re.fullmatch('[a-zA-Z0-9_-]+[.]('+ext+')',name),'Unsafe filename: '+str(name))
    path=folder/name
    check(path.is_file() and not path.is_symlink() and path.stat().st_size,'Missing: '+name)
    return path
def glb(path,feature=False):
    raw=path.read_bytes()
    sig,ver,n,j,tag=struct.unpack_from('<4sIII4s',raw)
    check((sig,ver,n,tag)==(b'glTF',2,len(raw),b'JSON'),'Malformed GLB')
    g=json.loads(raw[20:20+j])
    check(g.get('meshes') and g.get('nodes') and g.get('scenes'),'Empty geometry')
    check(not any('uri' in b for b in g.get('images',[])+g.get('buffers',[])),'External GLB asset')
    check(all(i.get('mimeType') in ['image/jpeg','image/png','image/webp'] for i in g.get('images',[])),'Unsupported maps')
    prims=[p for m in g['meshes'] for p in m['primitives']]
    tris=sum(g['accessors'][p.get('indices',p['attributes']['POSITION'])]['count']//3 for p in prims)
    check(0<tris<=(880000 if feature else 650000) and len(prims)<=150,'Geometry exceeds budget')
    check(n<(20_000_000 if feature else 12_000_000),'GLB exceeds budget')
    return tris,f"{tris:,} tris · {len(prims)} primitives · {len(g.get('images',[]))} maps · {n/1e6:.2f} MB"
RELEASE_SOURCE=re.compile(
    r'https://github\.com/GVD20/daily-scene-atlas/releases/download/'
    r'[A-Za-z0-9][A-Za-z0-9._-]{0,99}/[A-Za-z0-9][A-Za-z0-9._-]{0,179}\.(blend|zip)'
)
def blend_source(source):
    check(type(source) is dict,'Blender source descriptor must be an object')
    required={'filename','blender','bytes','url'}
    check(required<=set(source)<=required|{'contents','variant'},'Blender source needs filename, blender, bytes and url')
    name=source['filename']
    def safe_text(value,limit):
        return solid(value) and value==value.strip() and len(value)<=limit and not re.search(r'[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]',value)
    check(safe_text(name,120) and name.endswith('.blend') and len(name)>6 and not any(c in name for c in ('/',chr(92),':')),
          'Source filename must be the editable .blend basename')
    version=source['blender']
    check(type(version) is str and re.fullmatch(r'[1-9]\d?\.\d{1,2}\.\d{1,3}',version),'Use the tested Blender version, e.g. 5.3.1')
    check(type(source['bytes']) is int and 0<source['bytes']<2_000_000_000,'Invalid source download size')
    url=source['url']
    match=RELEASE_SOURCE.fullmatch(url) if type(url) is str else None
    check(match,'Source URL must be a versioned release asset of GVD20/daily-scene-atlas')
    if 'contents' in source:
        check(safe_text(source['contents'],240),'Invalid source archive note')
        check(not re.search(r'(?:/workspace/|/home/|/Users/|file://|[A-Za-z]:[/\\])',source['contents']),
              'Source archive note exposes a local path')
    if 'variant' in source:
        check(safe_text(source['variant'],24) and 'contents' in source,'Name the source edition and describe its scope')
    if match.group(1)=='zip':check('contents' in source,'Explain what is inside a source ZIP')
    return source

def scene_story(story):
    check(type(story) is dict and set(story)=={'title','paragraphs'},'Story needs a title and paragraphs')
    title=story['title']
    ps=story['paragraphs']
    check(solid(title) and title==title.strip() and len(title)<=96 and not any(c in title for c in ('\n','\r')),
          'Invalid story title')
    check(type(ps) is list and 1<=len(ps)<=24 and all(solid(p) and p==p.strip() and len(p)<=1600 for p in ps),
          'Story paragraphs must be nonempty plain text')
    check(sum(map(len,ps))<=12000,'Story exceeds text budget')

def sequence(v,n):
    return isinstance(v,list) and len(v)==n and all(isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x) for x in v)
def ordered(v,lo,hi,allow_equal=False):
    return sequence(v,2) and lo<=v[0]<=v[1]<=hi and (allow_equal or v[0]<v[1])
def camera(cam):
    check(5<=cam['duration']<=300 and all(20<=cam[k]<=120 for k in ('fov','mobileFov')),'Invalid duration/FOV')
    check(.015<=cam.get('near',.06)<cam.get('far',240)<=8500,'Invalid clipping planes')
    cfg=cam['controls'];mode=cfg['mode']
    check(mode in {'walk','orbit','map','look'},'Choose walk, orbit, map or look')
    check(.05<=cfg.get('speed',1)<=10 and .001<=cfg.get('angularSpeed',.1)<=2,'Invalid control speed')
    keys=cam['keys']
    check(len(keys)>=4 and all(sequence(k,3 if mode=='orbit' else 5) for k in keys),'Invalid camera key shape')
    yaw=cfg.get('yaw');pitch=cfg.get('pitch',[-87.9,87.9])
    if yaw:check(ordered(yaw,-360,360) and yaw[1]-yaw[0]<=360,'Invalid yaw window')
    check(ordered(pitch,-88,88),'Invalid pitch window')
    check('orbitDrag' not in cfg or mode=='orbit' and cfg['orbitDrag'] in {'grab','camera'},'Invalid orbit drag style')
    check('anchorLens' not in cfg or (mode=='orbit' and type(cfg['anchorLens']) is bool),'Invalid lens-shift policy')
    if mode=='orbit':
        pivot=cfg.get('target');distance=cfg.get('distance')
        check(sequence(pivot,3) and ordered(distance,.1,1000),'Orbit requires a target and positive range')
        for key in keys:
            x,y,z=(a-b for a,b in zip(key,pivot))
            dist=math.dist(key,pivot)
            tilt=-math.degrees(math.atan2(y,math.hypot(x,z)))
            az=-math.degrees(math.atan2(x,z))
            if yaw:az=(az-sum(yaw)/2+180)%360-180+sum(yaw)/2
            check(distance[0]<=dist<=distance[1] and pitch[0]<=tilt<=pitch[1] and (not yaw or yaw[0]<=az<=yaw[1]),'Orbit camera key outside allowed sector')
        return
    if mode=='look':
        pivot=cfg.get('position',keys[0][:3])
        check(sequence(pivot,3) and all(k[:3]==pivot for k in keys),'Fixed-look keys must share the same position')
    else:
        b=cam.get('bounds',{})
        check(ordered(b.get('height'),-1000,1000,True) and ('radius' in b or 'box' in b),'Need a motion volume')
        check(not ('box' in b and 'radius' in b),'Choose exactly one shape for motion volume')
        if 'radius' in b:check(0<b['radius']<=1500 and sequence(b.get('center',[0,0]),2),'Invalid radius or centre')
        if 'box' in b:check(sequence(b['box'],4) and b['box'][0]<b['box'][1] and b['box'][2]<b['box'][3],'Invalid movement box')
        if mode=='walk':check(b['height'][0]==b['height'][1],'Walk is flat: use a single eye height')
        if mode=='map':
            near,depth,far=(cam.get(k,d) for k,d in [('anchorNear',1),('anchorDepth',11),('anchorFar',40)])
            check(.1<=near<=depth<=far<=1000,'Invalid pick range')
        for x,y,z,_,_ in keys:
            check(b['height'][0]<=y<=b['height'][1],'Camera key beyond permitted height')
            if 'radius' in b:
                check(math.dist([x,z],b.get('center',[0,0]))<=b['radius'],'Camera key beyond radius')
            if 'box' in b:
                x0,x1,z0,z1=b['box'];check(x0<=x<=x1 and z0<=z<=z1,'Camera key outside box')
    for *_,az,tilt in keys:
        check((not yaw or yaw[0]<=az<=yaw[1]) and pitch[0]<=tilt<=pitch[1],'Camera key outside angular limits')

def camera_pose(p,fov=False):
    check(sequence(p,len(p)) and len(p) in ([8,10] if fov else [7]),'Malformed cinema pose')
    check(all(abs(x)<8500 for x in p[:3]) and abs(math.hypot(*p[3:7])-1)<.006,'Invalid position/quaternion')
    if fov:check(15<=p[7]<=110 and all(abs(x)<=1.5 for x in p[8:]),'Invalid cinematic lens')

def cinema(folder,manifest):
    path=file(folder,manifest['cinema'],'json')
    check(path.stat().st_size<1_800_000,'Cinema data exceeds 1.8 MB')
    tour=read(path);c=tour['cover'];fpv=tour['fpv']
    check(sequence(c['position'],3) and sequence(c['quaternion'],4),'Invalid orthographic cover')
    camera_pose(c['position']+c['quaternion'])
    check(1<=c.get('orthoHeight',c.get('orthoScale',0))<=3000 and .35<=c.get('aspect',.73)<=3.2,'Invalid cover framing')
    check(.35<=fpv.get('aspect',16/9)<=3.2 and .015<=fpv.get('near',.12)<=2,'Invalid FPV cover or near plane')
    fps=fpv['fps'];frames=fpv['frames']
    check(isinstance(fps,int) and 12<=fps<=60 and 8<=len(frames)<=3600,'Invalid camera sample rate/count')
    for p in frames:camera_pose(p,True)
    check(1<=tour.get('transitionSeconds',4.8)<=18 and 0<=tour.get('holdSeconds',1.6)<=12,'Invalid transition or hold')
    check(0<=fpv.get('shutter',.4)<=1 and sequence(tour.get('approachOffset',[0,0,0]),3),'Invalid shutter/fly-in')
    for p in (c,fpv):check(sequence(p.get('shift',p.get('lensShift',[0,0])),2),'Invalid lens shift')
    routes=tour.get('traffic',{}).get('loops',[])
    check(len(routes)<=18 and sum(len(route['cars']) for route in routes)<=180,'Traffic exceeds instance/route budget')
    for route in routes:
        points=route['points'];cars=route['cars']
        check(2+(route.get('closed',True))<=len(points)<=600 and all(sequence(p,3) for p in points),'Invalid traffic path')
        check(all(math.dist(a,b)>.025 for a,b in zip(points,points[1:])) and
              (not route.get('closed',True) or math.dist(points[0],points[-1])>.025),'Traffic repeats a point')
        check(.05<=route['speed']<=60 and 1<=len(cars)<=70 and all(abs(c.get('offset',0))<10000 for c in cars),'Traffic speed/count/offset')
    lights=tour.get('lights',[])
    check(len(lights)<=48,'Too many authored dynamic emitters')
    check(all(sequence(l['position'],3) and 0<=l.get('intensity',.5)<=20 and .2<=l.get('distance',17)<=85 for l in lights),'Invalid dynamic light')
    for key in ('reflection','localReflection'):
        if tour.get('lighting',{}).get(key):
            check(tour['lighting'][key]==manifest.get(key),'Declare each optional reflection probe in scene.json')


def clean_asset(path):
    """No file paths or photography metadata in artwork, sky, model or native film."""
    clean_bytes(path.read_bytes(),path)

def clean_bytes(b,path):
    markers=(b'Exif\x00\x00',b'http://ns.adobe.com/xap',b'<x:xmpmeta',b'file:///',
             b'/workspace/',b'/home/agent/',b'\\Users\\',b'/Users/',b'.blend')
    lower=b.lower()
    check(not any(m.lower() in lower for m in markers), 'Private metadata or source filename in '+path.name)
    if path.suffix.lower()=='.glb':
        n=struct.unpack_from('<I',b,12)[0]
        g=json.loads(b[20:20+n])
        check(b[24+n:28+n]==b'BIN\0','Missing GLB binary chunk')
        for i,im in enumerate(g.get('images',[])):
            view=g['bufferViews'][im['bufferView']]
            at=28+n+view.get('byteOffset',0)
            stop=at+view['byteLength']
            check(stop<=len(b),'Malformed embedded image')
            ext={'image/jpeg':'.jpg','image/webp':'.webp','image/png':'.png'}[im['mimeType']]
            clean_bytes(b[at:stop],Path(f'embedded-{i}{ext}'))
    if path.suffix.lower()=='.webp':
        check(b[:4]==b'RIFF' and b[8:12]==b'WEBP','Malformed WebP '+path.name)
        i=12
        while i+8<=len(b):
            name,n=struct.unpack_from('<4sI',b,i)
            check(name not in (b'EXIF',b'XMP ',b'ICCP'),'Unexpected WebP metadata '+path.name)
            i+=8+n+(n&1)
        check(i==len(b),'Malformed WebP chunk bounds '+path.name)
    if path.suffix.lower() in ('.jpg','.jpeg'):
        check(b[:2]==b'\xff\xd8','Malformed JPEG '+path.name)
        j=2
        while b[j:j+1]==b'\xff':
            tag=b[j+1]
            if tag in (0xda,0xd9):break
            check(tag not in (0xe1,0xe2,0xed,0xfe),'Unexpected JPEG metadata '+path.name)
            length=struct.unpack_from('>H',b,j+2)[0]
            check(length>=2 and j+2+length<=len(b),'Malformed JPEG segment '+path.name)
            j+=2+length


def validate(slug,require_source=False):
    check(re.fullmatch(r'20\d\d-\d\d-\d\d-[a-z0-9]+(?:-[a-z0-9]+)*',slug),'Invalid scene ID')
    folder=SCENES/slug
    check(not folder.is_symlink(),'Symlinked scene')
    item=read(folder/'scene.json')
    if 'story' in item:scene_story(item['story'])
    if 'blendSource' in item:blend_source(item['blendSource'])
    else:check(not require_source,'Missing public Blender source descriptor in '+slug)
    check(all(solid(item[k]) for k in ['name','title','subtitle','text','location','note']),'Missing scene copy')
    check(int(item['number'])>0,'Missing issue number')
    check(item['created'][:10]==slug[:10] and item['created'].endswith('+08:00'),'Expected local creation timestamp +08:00')
    datetime.fromisoformat(item['created'])
    if item.get('reading'):check(http(item['reading']['url']),'Invalid source link')
    feature=bool(item.get('cinema'))
    check(not feature or (item['lighting']=='osaka-live' and item['camera']['controls']['mode']=='orbit'),'Cinematic scene requires an appropriate manual policy')
    tris,stats=glb(file(folder,item['model']),feature)
    if item.get('detailModel'):
        check(feature,'Only the cinematic budget allows a separate geometry payload')
        detail_tris,detail_stats=glb(file(folder,item['detailModel']),feature)
        check(tris+detail_tris<=880000,'Total feature geometry exceeds budget')
        stats+=' + '+detail_stats
    if feature:cinema(folder,item)
    check(feature or not item['camera']['controls'].get('anchorLens'),'Dynamic optical shift is only for calibrated aerial cinema')
    if item.get('inside'):
        check(item['lighting']=='floating-bar' and item['camera']['controls']['mode']=='orbit' and
              item['inside']['controls']['mode']=='look','A second viewpoint needs a calibrated fixed-position look camera')
        camera(item['inside'])
    file(folder,item['poster'])
    for k in ('panorama','lightmap','reflection','localReflection'):
        if item.get(k):file(folder,item[k])
    check(len(item['stills'])>=2 and any('AO' in s['label'] for s in item['stills']),'Need colour and AO stills')
    for s in item['stills']:
        file(folder,s['file']);check(solid(s['alt']) and solid(s['label']),'Missing still label')
    def size_fields(entry):
        if 'width' in entry or 'height' in entry:
            check(all(type(entry.get(k)) is int and 48<=entry[k]<=8192 for k in ('width','height')),'Invalid image dimensions')
    for entry in item['stills']+item['references']:size_fields(entry)
    if 'galleryRatio' in item:check(.45<=item['galleryRatio']<=3,'Invalid gallery framing')
    if item.get('galleryAO'):
        check(any(s['file']==item['galleryAO'] and 'AO' in s['label'] for s in item['stills']),'Gallery AO must be a matching original AO still')
    if item['lighting']=='floating-bar':
        check(item.get('edition')=='special' and item.get('inside') and len(item['stills'])>=10 and
              any('组图' in s['label'] for s in item['stills']),'Bar requires true inside viewpoint, eight stills, white AO and montage')
        sea=item['sea']
        for key in ('skyTop','skyHorizon','horizonGlow','water'):
            check(re.fullmatch(r'#[0-9a-fA-F]{6}',sea[key]),'Invalid sea palette')
        check(sequence(sea['sun'],3) and .6<math.hypot(*sea['sun'])<1.4 and 0<=sea['sun'][1]<.5,'Invalid sun vector')
    for r in item['references']:
        data=file(folder,r['file']).read_bytes()
        check(not any(b in data for b in [b'Exif\x00\x00',b'http://ns.adobe.com/xap',b'eXIf']),'Strip EXIF/XMP before publishing')
        check(all(solid(r[k]) for k in ('name','title','creator','changes')),'Missing reference attribution')
        lic=r['license'];check(lic in LICENSES,'Uncleared reference: '+lic)
        if lic not in ('Original','AI generated'):check(http(r['source']),'Missing reference source')
        if LICENSES[lic]:check(r['licenseURL']==LICENSES[lic],'Wrong license URL')
    camera(item['camera'])
    expected={item['model'],item['poster'],'scene.json'}|{s['file'] for s in item['stills']+item['references']}
    for k in ('panorama','lightmap','reflection','localReflection'):
        if item.get(k):expected.add(item[k])
    for k in ('cinema','detailModel'):
        if item.get(k):expected.add(item[k])
    posters=item.get('posters',[])
    check(isinstance(posters,list) and len(posters)<=8,'Too many exhibition posters')
    poster_bytes=0
    for p in posters:
        check(solid(p['label']) and solid(p['alt']),'Missing poster label')
        size_fields(p)
        check(all(k in p for k in ('width','height')),'Poster requires dimensions')
        full=file(folder,p['file'],'webp|jpe?g')
        poster_bytes+=full.stat().st_size;clean_asset(full);expected.add(full.name)
        if p.get('preview'):
            thumb=file(folder,p['preview'],'webp|jpe?g')
            check(thumb.stat().st_size<450_000,'Poster thumbnail exceeds 450 kB')
            clean_asset(thumb);expected.add(thumb.name)
    if item.get('posterPDF'):
        check(posters,'Declare each published poster page')
        pdf=file(folder,item['posterPDF'],'pdf');clean_asset(pdf)
        with pdf.open('rb') as f:check(f.read(5)==b'%PDF-','Expected native poster PDF')
        poster_bytes+=pdf.stat().st_size;expected.add(pdf.name)
    check(poster_bytes<22_000_000,'On-demand poster/PDF budget')
    videos=item.get('videos',[])
    check(len(videos)<=4,'Too many native films')
    movie_bytes=0
    for v in videos:
        check(solid(v['label']) and solid(v['description']),'Missing film caption')
        check(all(isinstance(v[k],int) and 120<=v[k]<=3840 for k in ('width','height')),'Invalid video dimensions')
        mp4=file(folder,v['file'],'mp4');poster=file(folder,v['poster'],'webp|png|jpe?g')
        size=mp4.stat().st_size
        with mp4.open('rb') as f:check(f.read(8)[4:]==b'ftyp','Expected MP4 file')
        check(size<64_000_000,'Film exceeds 64 MB')
        clean_asset(mp4)
        movie_bytes+=size;expected.update([mp4.name,poster.name])
    check(movie_bytes<112_000_000,'Total optional film byte budget')
    check({f.name for f in folder.iterdir()}==expected,'Remove unlisted assets in '+slug)
    max_size=26_000_000 if (feature or item['lighting']=='floating-bar') else 16_000_000
    check(sum(i.stat().st_size for i in folder.iterdir())-movie_bytes-poster_bytes<max_size,'Scene exceeds byte budget excl. on-demand films')
    if item['lighting']=='floating-bar':
        for name in expected-{'scene.json'}:clean_asset(folder/name)
    print(slug,stats)
    return item['number']
def run():
    arg=argparse.ArgumentParser()
    arg.add_argument('--add',help='Validate and register a new scene')
    arg.add_argument('--require-sources',action='store_true',help='Require ready release downloads for every scene')
    args=arg.parse_args()
    index=SCENES/'index.json';ids=read(index)
    if args.add and args.add not in ids:ids.insert(0,args.add)
    check(ids and len(set(ids))==len(ids),'Empty or duplicate index')
    check([s[:10] for s in ids]==sorted((s[:10] for s in ids),reverse=True),'Keep the latest scene first')
    allowed_pairs=[
        {'2026-12-15-pantheon','2026-12-15-cloud-sea-observatory'},
        {'2026-12-16-osaka-shinsekai','2026-12-16-floating-bar'}  # explicitly requested special
    ]
    for d in {s[:10] for s in ids}:
        same={s for s in ids if s[:10]==d}
        check(len(same)<=1 or same in allowed_pairs,'Only the original launch and requested bar special can share a date')
    check(set(ids)=={d.name for d in SCENES.iterdir() if d.is_dir()},'Index/folder mismatch')
    numbers=[validate(s,args.require_sources or s==args.add) for s in ids]
    check(len(set(numbers))==len(ids) and numbers==sorted(numbers,reverse=True),'Duplicate/out-of-order issue numbers')
    if args.add:index.write_text(json.dumps(ids,indent=2)+'\n',encoding='utf-8')
    print('OK:',len(ids),'scene(s)')
if __name__=='__main__':run()
