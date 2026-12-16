"""Strip optional JPEG metadata from local GLB images, without re-encoding.

Only the embedded image buffer-view lengths change. Their remaining padding,
node/mesh accessors, and EXT_meshopt compressed bytes are not relocated.
"""
import json
import struct
import sys
from pathlib import Path
SRC,DST=map(Path,sys.argv[1:])
assert SRC.resolve()!=DST.resolve(),'Use a distinct output file'
old=SRC.read_bytes()
magic,version,length,n,chunk=struct.unpack_from('<4sIII4s',old)
assert (magic,version,length,chunk)==(b'glTF',2,len(old),b'JSON')
doc=json.loads(old[20:20+n])
size,tag=struct.unpack_from('<I4s',old,20+n)
assert tag==b'BIN\0'
blob=bytearray(old[28+n:])
assert size==len(blob)
def stripjpeg(data):
    assert data[:2]==b'\xff\xd8'
    parts=[data[:2]]
    cursor=2
    while cursor+4<=len(data):
        assert data[cursor]==255
        tag=data[cursor+1]
        if tag in (0xda,0xd9):
            parts.append(data[cursor:])
            return b''.join(parts)
        length=struct.unpack_from('>H',data,cursor+2)[0]
        end=cursor+2+length
        assert length>=2 and end<=len(data)
        if tag not in (0xe1,0xe2,0xed,0xfe):parts.append(data[cursor:end])
        cursor=end
    raise ValueError('Incomplete JPEG')
for im in doc.get('images',[]):
    if im['mimeType']!='image/jpeg':continue
    view=doc['bufferViews'][im['bufferView']]
    assert view.get('buffer',0)==0
    start=view.get('byteOffset',0)
    orig=view['byteLength']
    clean=stripjpeg(blob[start:start+orig])
    if len(clean)==orig:continue
    blob[start:start+orig]=clean+b'\0'*(orig-len(clean))
    view['byteLength']=len(clean)
    print(im.get('name','unnamed image'),orig-len(clean),'metadata bytes removed')
j=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode()
j+=b' '*(-len(j)%4)
new=struct.pack('<4sIII4s',b'glTF',2,28+len(j)+len(blob),len(j),b'JSON')+j+struct.pack('<I4s',len(blob),b'BIN\0')+blob
DST.write_bytes(new)
