#!/usr/bin/env python3
"""Check the public source manifest beneath a GitHub Release; no network I/O."""
from validate import blend_source

ROOT='https://github.com/GVD20/daily-scene-atlas/releases/download/'
GOOD={'filename':'原始工程.blend','blender':'5.3.1','bytes':15_000_001,'url':ROOT+'source-orbit-1/atlas.blend'}
blend_source(GOOD)
blend_source({**GOOD,'url':ROOT+'source-orbit-1/atlas.zip','contents':'包含工程和纹理。'})
blend_source({**GOOD,'variant':'网页展厅版','contents':'离线电影原工程不在此包。'})
def rejects(**bad):
    try:blend_source({**GOOD,**bad})
    except ValueError:return
    raise AssertionError(f'Accepted malformed source: {bad}')
rejects(filename='../private.blend')
rejects(filename='C:\\work\\Something.blend')
rejects(filename=' misnamed.blend')
rejects(blender='latest')
rejects(blender='5.3')
rejects(bytes=True)
rejects(bytes=-1)
rejects(url='https://user@github.com/GVD20/daily-scene-atlas/releases/download/v1/example.blend')
rejects(url='https://github.com/GVD20/personal-site/releases/download/v1/example.blend')
rejects(url=ROOT+'v1/example.blend?token=example')
rejects(url=ROOT+'v1/%2fexample.blend')
rejects(url=ROOT+'v1/example.zip')
rejects(contents='纹理位于 /workspace/example')
rejects(variant='网页展厅版')
rejects(variant='离线'+chr(10)+'电影',contents='scope')
print('Source manifests: pinned same-repository assets, verified Blender version, ZIP notes and private-path rejection.')
