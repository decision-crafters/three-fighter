"""Review exported key poses at game scale in color, grayscale and silhouette."""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps


def build_sheet(directory):
    manifest = json.loads((directory / 'frames.json').read_text())
    scale = manifest.get('ikemen', {}).get('scale', 1)
    width, height = (round(v * scale) for v in manifest['frame'])
    ax, ay = manifest['axis']
    poses = [(move, frame) for move in manifest['moves']
             for frame in move['frames'] if frame['key']]
    if not poses:
        raise ValueError('No key poses in render manifest')
    columns = min(4, len(poses))
    rows = (len(poses) + columns - 1) // columns
    cell_width = max(180, width + 8)
    cell_height = 3 * height + 28
    sheet = Image.new('RGB', (columns * cell_width, rows * cell_height), '#171629')
    draw = ImageDraw.Draw(sheet)
    for i, (move, frame) in enumerate(poses):
        x = i % columns * cell_width + (cell_width - width) // 2
        y = i // columns * cell_height
        draw.text((i % columns * cell_width + 5, y + 4),
                  f"{move['group']} / t{frame['tick']}   {frame['phase']}"[:28], fill='white')
        canvas = Image.new('RGBA', manifest['frame'])
        with Image.open(directory / frame['sprite']) as sprite:
            canvas.alpha_composite(sprite.convert('RGBA'), (ax - frame['axis'][0], ay - frame['axis'][1]))
        pose = canvas.resize((width, height), Image.Resampling.NEAREST)
        mask = pose.getchannel('A')
        for j, (bg, fg) in enumerate([('#303555', pose), ('#888888', ImageOps.grayscale(pose)),
                                      ('#e6e6ef', Image.new('RGB', pose.size, '#100d22'))]):
            tile = Image.new('RGB', pose.size, bg)
            tile.paste(fg, mask=mask)
            sheet.paste(tile, (x, y + 22 + j * height))
    sheet.save(directory / 'readability.png')


if __name__ == '__main__':
    build_sheet(Path(sys.argv[1] if len(sys.argv) > 1 else 'out'))
