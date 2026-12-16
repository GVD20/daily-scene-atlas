"""Publish a small SDR copy of the original procedural Cycles environment.

The raw input is four float32 channels per pixel, latitude bottom-to-top.
Authoring uses a 4096×2048 source and the scene's chosen AgX/exposure.
"""
import bpy
import numpy as np
import sys
from pathlib import Path
args=sys.argv[sys.argv.index('--')+1:]
raw,out=map(Path,args[:2])
w,h=map(int,args[2:4]) if len(args)>=4 else (4096,2048)
assert w%4==0 and h%4==0 and raw.stat().st_size==w*h*16
a=np.memmap(raw,mode='r',dtype='<f4',shape=(h,w,4))
small=a.reshape(h//4,4,w//4,4,4).mean(axis=(1,3),dtype='f')
assert np.isfinite(small).all() and small[...,:3].max()>.02
img=bpy.data.images.new('Original bar environment',w//4,h//4,alpha=False,float_buffer=True)
img.colorspace_settings.name='Linear Rec.709'
img.pixels.foreach_set(small.reshape(-1))
s=bpy.context.scene
s.render.image_settings.file_format='JPEG';s.render.image_settings.color_mode='RGB';s.render.image_settings.quality=90
img.save_render(str(out),scene=s)
print('Original panoramic sky:',out.name,img.size[:])
