#!/usr/bin/env python3
"""The optional authored story is an ordered set of semantic paragraphs."""
from validate import scene_story
good={'title':'短篇','paragraphs':['第一段。','第二段；角括号 <b> 作为故事文字。']}
scene_story(good)
for invalid in ({**good,'title':''},{**good,'title':'多行\n标题'},{**good,'paragraphs':[]},
                {**good,'paragraphs':[[ '嵌套' ]]},{**good,'paragraphs':[' ']},
                {**good,'paragraphs':['文'*1601]},{**good,'paragraphs':['文'*1500]*9},
                {'title':'不要注入模板','html':'<h1>模板</h1>'}):
    try:scene_story(invalid)
    except ValueError:pass
    else:raise AssertionError(f'Invalid story accepted: {str(invalid)[:66]}')
print('Story manifests: title, ordered semantic paragraphs, bounded length, no HTML field.')
