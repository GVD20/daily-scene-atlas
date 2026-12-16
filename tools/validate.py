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
          'CC0 1.0':'https://creativecommons.org/publicdomain/zero/1.0/',
          'Public domain':None,'Original':None,'AI generated':None}
def check(value,msg):
    if not value:raise ValueError(msg)
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def http(s):return urlparse(s).scheme=='https' and bool(urlparse(s).netloc)
def solid(value):return isinstance(value,str) and value.strip()
def file(folder,name):
    check(re.fullmatch('[a-zA-Z0-9_-]+[.](webp|png|jpe?g|glb)',name),'Unsafe filename: '+name)
    path=folder/name
    check(path.is_file() and not path.is_symlink() and path.stat().st_size,'Missing: '+name)
    return path
def glb(path):
    raw=path.read_bytes()
    sig,ver,n,j,tag=struct.unpack_from('<4sIII4s',raw)
    check((sig,ver,n,tag)==(b'glTF',2,len(raw),b'JSON'),'Malformed GLB')
    g=json.loads(raw[20:20+j])
    check(g.get('meshes') and g.get('nodes') and g.get('scenes'),'Empty geometry')
    check(not any('uri' in b for b in g.get('images',[])+g.get('buffers',[])),'External GLB asset')
    check(all(i.get('mimeType') in ['image/jpeg','image/png','image/webp'] for i in g.get('images',[])),'Unsupported maps')
    prims=[p for m in g['meshes'] for p in m['primitives']]
    tris=sum(g['accessors'][p.get('indices',p['attributes']['POSITION'])]['count']//3 for p in prims)
    check(0<tris<=650000 and len(prims)<=150,'Geometry exceeds budget')
    check(n<12_000_000,'GLB exceeds budget')
    return f"{tris:,} tris · {len(prims)} primitives · {len(g.get('images',[]))} maps · {n/1e6:.2f} MB"
def validate(slug):
    check(re.fullmatch(r'20\d\d-\d\d-\d\d-[a-z0-9]+(?:-[a-z0-9]+)*',slug),'Invalid scene ID')
    folder=SCENES/slug
    check(not folder.is_symlink(),'Symlinked scene')
    item=read(folder/'scene.json')
    check(all(solid(item[k]) for k in ['name','title','subtitle','text','location','note']),'Missing scene copy')
    check(int(item['number'])>0,'Missing issue number')
    check(item['created'][:10]==slug[:10] and item['created'].endswith('+08:00'),'Expected local creation timestamp +08:00')
    datetime.fromisoformat(item['created'])
    if item.get('reading'):check(http(item['reading']['url']),'Invalid source link')
    stats=glb(file(folder,item['model']))
    file(folder,item['poster'])
    if item.get('panorama'):file(folder,item['panorama'])
    check(len(item['stills'])>=2 and any('AO' in s['label'] for s in item['stills']),'Need colour and AO stills')
    for s in item['stills']:
        file(folder,s['file']);check(solid(s['alt']) and solid(s['label']),'Missing still label')
    for r in item['references']:
        data=file(folder,r['file']).read_bytes()
        check(not any(b in data for b in [b'Exif\x00\x00',b'http://ns.adobe.com/xap',b'eXIf']),'Strip EXIF/XMP before publishing')
        check(all(solid(r[k]) for k in ('name','title','creator','changes')),'Missing reference attribution')
        lic=r['license'];check(lic in LICENSES,'Uncleared reference: '+lic)
        if lic not in ('Original','AI generated'):check(http(r['source']),'Missing reference source')
        if LICENSES[lic]:check(r['licenseURL']==LICENSES[lic],'Wrong license URL')
    cam=item['camera']
    check(5<=cam['duration']<=300 and all(20<=cam[k]<=120 for k in ('fov','mobileFov')),'Invalid duration/FOV')
    check(len(cam['keys'])>=4 and all(len(k)==5 and all(math.isfinite(n) for n in k) for k in cam['keys']),'Need 4+ [x,y,z,yaw,pitch] keys')
    bounds=cam['bounds']
    for x,y,z,az,tilt in cam['keys']:
        check(bounds['height'][0]<=y<=bounds['height'][1] and abs(tilt)<=88,'Camera key beyond permitted height/pitch')
        if 'radius' in bounds:check(math.dist([x,z],bounds.get('center',[0,0]))<=bounds['radius'],'Camera key beyond radius')
        if 'box' in bounds:
            x0,x1,z0,z1=bounds['box'];check(x0<=x<=x1 and z0<=z<=z1,'Camera key outside box')
    check('radius' in bounds or 'box' in bounds,'Missing movement bounds')
    expected={item['model'],item['poster'],'scene.json'}|{s['file'] for s in item['stills']+item['references']}
    if item.get('panorama'):expected.add(item['panorama'])
    check({f.name for f in folder.iterdir()}==expected,'Remove unlisted assets in '+slug)
    check(sum(i.stat().st_size for i in folder.iterdir())<16_000_000,'Scene exceeds 16 MB')
    print(slug,stats)
    return item['number']
def run():
    arg=argparse.ArgumentParser()
    arg.add_argument('--add',help='Validate and register a new scene')
    args=arg.parse_args()
    index=SCENES/'index.json';ids=read(index)
    if args.add and args.add not in ids:ids.insert(0,args.add)
    check(ids and len(set(ids))==len(ids),'Empty or duplicate index')
    check([s[:10] for s in ids]==sorted((s[:10] for s in ids),reverse=True),'Keep the latest scene first')
    seed={'2026-12-15-pantheon','2026-12-15-cloud-sea-observatory'}
    for d in {s[:10] for s in ids}:
        same={s for s in ids if s[:10]==d}
        check(len(same)<=1 or same==seed,'Only the two original 15 Dec launch issues can share a date')
    check(set(ids)=={d.name for d in SCENES.iterdir() if d.is_dir()},'Index/folder mismatch')
    numbers=[validate(s) for s in ids]
    check(len(set(numbers))==len(ids) and numbers==sorted(numbers,reverse=True),'Duplicate/out-of-order issue numbers')
    if args.add:index.write_text(json.dumps(ids,indent=2)+'\n',encoding='utf-8')
    print('OK:',len(ids),'scene(s)')
if __name__=='__main__':run()
