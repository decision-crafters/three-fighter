#!/usr/bin/env python3
"""Build a labelled contact sheet from a render output dir (frames.json + frames/*.png).
Each cell shows one tick on a 320x240 frame, aligned on the sprite axis, with the ground line,
Clsn2 hurtboxes (blue), Clsn1 hitboxes (red) and the projected hit bones (yellow dots)."""
import json, os, sys
from PIL import Image, ImageDraw

out = sys.argv[1] if len(sys.argv) > 1 else 'out'
m = json.load(open(os.path.join(out, 'frames.json')))
AX, AY = m['axis']
W, H = m['frame']
CELL_W, CELL_H = W * 3 // 4, H * 3 // 4 + 16
cols = 8
rows_total = sum((len(mv['frames']) + cols - 1) // cols for mv in m['moves'])
sheet = Image.new('RGB', (cols * CELL_W, rows_total * CELL_H + 4), (38, 40, 50))
d = ImageDraw.Draw(sheet)
row0 = 0
for mv in m['moves']:
    for i, f in enumerate(mv['frames']):
        cx, cy = (i % cols) * CELL_W, (row0 + i // cols) * CELL_H
        cell = Image.new('RGBA', (W, H), (70, 76, 96, 255))
        cd = ImageDraw.Draw(cell)
        cd.line([(0, AY), (W, AY)], fill=(120, 126, 150, 255))
        spr = Image.open(os.path.join(out, f['sprite'])).convert('RGBA')
        cell.alpha_composite(spr, (AX - f['axis'][0], AY - f['axis'][1]))
        for b in f['boxes']['c2']:
            cd.rectangle([AX + b[0], AY + b[1], AX + b[2], AY + b[3]], outline=(70, 140, 255, 255))
        for b in f['boxes']['c1']:
            cd.rectangle([AX + b[0], AY + b[1], AX + b[2], AY + b[3]], outline=(255, 60, 60, 255), width=2)
        cd.line([(AX - 3, AY), (AX + 3, AY)], fill=(255, 255, 0, 255))
        small = cell.convert('RGB').resize((CELL_W, H * 3 // 4), Image.LANCZOS)
        sheet.paste(small, (cx, cy + 14))
        tag = f"{mv['group']},{i} t{f['tick']}" + (f" {f['phase']}" if f['phase'] else '') + (' KEY' if f['key'] else '') + (' CLIP' if f['clipped'] else '')
        d.text((cx + 3, cy + 2), tag[:30], fill=(255, 230, 120) if f['key'] else (210, 214, 224))
    nrows = (len(mv['frames']) + cols - 1) // cols
    d.text((4, row0 * CELL_H + 2), f"move: {mv['name']} (group {mv['group']})"[:60], fill=(160, 255, 180))
    row0 += nrows
sheet.save(os.path.join(out, 'contact_sheet.png'))

# also a strip GIF per move at 60 ticks/s (each tick shown), on a flat background
for mv in m['moves']:
    ims = []
    for f in mv['frames']:
        cell = Image.new('RGBA', (W, H), (70, 76, 96, 255))
        spr = Image.open(os.path.join(out, f['sprite'])).convert('RGBA')
        cell.alpha_composite(spr, (AX - f['axis'][0], AY - f['axis'][1]))
        ims.append(cell.convert('RGB'))
    if ims:
        ims[0].save(os.path.join(out, f"preview_{mv['group']}_{mv['name']}.gif"), save_all=True, append_images=ims[1:], duration=17, loop=0)
# full-size strip of each move's KEY frames (plus active frames), easier to judge poses than the small sheet
for mv in m['moves']:
    sel = [f for f in mv['frames'] if f['key'] or f['boxes']['c1']]
    if not sel:
        continue
    strip = Image.new('RGB', (W * len(sel), H + 18), (38, 40, 50))
    sd = ImageDraw.Draw(strip)
    for j, f in enumerate(sel):
        cell = Image.new('RGBA', (W, H), (70, 76, 96, 255))
        cd = ImageDraw.Draw(cell)
        cd.line([(0, AY), (W, AY)], fill=(120, 126, 150, 255))
        spr = Image.open(os.path.join(out, f['sprite'])).convert('RGBA')
        cell.alpha_composite(spr, (AX - f['axis'][0], AY - f['axis'][1]))
        for b in f['boxes']['c2']:
            cd.rectangle([AX + b[0], AY + b[1], AX + b[2], AY + b[3]], outline=(70, 140, 255, 255))
        for b in f['boxes']['c1']:
            cd.rectangle([AX + b[0], AY + b[1], AX + b[2], AY + b[3]], outline=(255, 60, 60, 255), width=2)
        strip.paste(cell.convert('RGB'), (j * W, 18))
        sd.text((j * W + 4, 3), f"{mv['group']},{f['image']} t{f['tick']} {f['phase']}" + (' KEY' if f['key'] else ' active'), fill=(255, 230, 120))
    strip.save(os.path.join(out, f"keys_{mv['group']}_{mv['name']}.png"))
print('contact sheet:', os.path.join(out, 'contact_sheet.png'))
