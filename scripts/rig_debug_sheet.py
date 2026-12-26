#!/usr/bin/env python3
"""Draw the rig debug sheet from out/rig_debug/rig_debug.json (written by rig_debug.mjs)."""
import json, os, sys
from PIL import Image, ImageDraw

out = sys.argv[1] if len(sys.argv) > 1 else 'out'
d = json.load(open(os.path.join(out, 'rig_debug', 'rig_debug.json')))
W, H = d['frame']
panels = d['panels']
cols = 3 if len(panels) > 4 else max(1, len(panels))
rows = (len(panels) + cols - 1) // cols
TOP = 40
sheet = Image.new('RGB', (W * cols, TOP + H * rows), (24, 20, 36))
dr = ImageDraw.Draw(sheet)
dr.text((12, 8), d['title'] + '  |  cyan: spine/head   green: arms   blue: legs   gold: extra chains (wings, tail, crest)   grey: other', fill=(248, 240, 216))
chains = set(d.get('chainBones', []))

def colour(name):
    if name in chains:
        return (255, 216, 64)
    n = name.lower()
    if 'arm' in n or 'hand' in n or 'shoulder' in n or 'thumb' in n or 'index' in n:
        return (68, 255, 102)
    if 'leg' in n or 'foot' in n or 'toe' in n:
        return (68, 187, 255)
    if n in ('hips', 'spine', 'spine1', 'chest', 'neck', 'head', 'root') or n.startswith('head'):
        return (68, 255, 255)
    return (150, 150, 160)

for i, p in enumerate(panels):
    ox, oy = (i % cols) * W, TOP + (i // cols) * H
    cell = Image.new('RGBA', (W, H), (36, 30, 54, 255))
    raw = open(os.path.join(out, p['file']), 'rb').read()
    spr = Image.frombytes('RGBA', (p['w'], p['h']), raw)
    cell.alpha_composite(spr, (0, 0))
    cd = ImageDraw.Draw(cell)
    cd.line([(0, d['groundY']), (W, d['groundY'])], fill=(85, 68, 119, 255))
    bones = p['bones']
    for name, b in bones.items():
        par = b.get('parent')
        if par and par in bones:
            cd.line([tuple(bones[par]['screen']), tuple(b['screen'])], fill=colour(name), width=3 if name in chains else 2)
    for name, b in bones.items():
        x, y = b['screen']
        cd.ellipse([x - 3.5, y - 3.5, x + 3.5, y + 3.5], fill=(12, 8, 20))
        cd.ellipse([x - 2.2, y - 2.2, x + 2.2, y + 2.2], fill=colour(name))
    cd.rectangle([6, 6, W - 6, 26], fill=(12, 8, 20))
    scaled = [n for n, s in p.get('scales', {}).items() if any(abs(v) < 0.01 for v in s)]
    cd.text((10, 10), p['label'][:44], fill=(255, 244, 200))
    if scaled:
        cd.text((10, H - 16), ('ZERO-SCALED BONE: ' + ','.join(scaled[:4]))[:50], fill=(255, 90, 90))
    sheet.paste(cell.convert('RGB'), (ox, oy))
dst = os.path.join(out, 'rig_debug_sheet.png')
sheet.save(dst)
print('rig debug sheet:', dst)
