"""Turn the 512 px machine renders in docs/models/swap/icons/ into the 64 x 64 inventory icons.

Render each item first (model_render: three_quarter, orthographic, no grid or hitbox, background #00000000, size 512,
output docs/models/swap/icons/<ItemId>.png). Each picture is trimmed to the model, its long side fitted to 64 px as
the previous generated icons were, centred, and written to Common/Icons/ItemsGenerated/<ItemId>.png.

  python tools/models/fit_machine_icons.py            fit and write
  python tools/models/fit_machine_icons.py --sheet    also write a before/after sheet to docs/models/swap/icons_before_after.png
"""
from pathlib import Path
import sys
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
RENDERS = ROOT / 'docs/models/swap/icons'
ICONS = ROOT / 'src/main/resources/Common/Icons/ItemsGenerated'
SIZE = 64


def fit(render):
    im = Image.open(render).convert('RGBA')
    box = im.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox()
    if not box:
        raise SystemExit(f'{render.name}: nothing drawn')
    im = im.crop(box)
    scale = SIZE / max(im.size)
    im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.Resampling.LANCZOS)
    out = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    out.alpha_composite(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
    return out


def main():
    renders = sorted(RENDERS.glob('SM_*.png'))
    if not renders:
        raise SystemExit('No renders in ' + str(RENDERS))
    before = {r.stem: Image.open(ICONS / r.name).convert('RGBA') for r in renders if (ICONS / r.name).is_file()}
    after = {}
    for render in renders:
        if not (ROOT / 'src/main/resources/Server/Item/Items/StrangeMatter' / (render.stem + '.json')).is_file():
            raise SystemExit(f'{render.stem}: no such item')
        after[render.stem] = fit(render)
        after[render.stem].save(ICONS / render.name)
        print('wrote', (ICONS / render.name).relative_to(ROOT))
    if '--sheet' in sys.argv:
        cell, scale = 150, 2
        sheet = Image.new('RGBA', (cell * 2 * 4, (cell + 18) * ((len(after) + 3) // 4) + 20), (43, 45, 49, 255))
        draw = ImageDraw.Draw(sheet)
        draw.text((6, 4), 'Inventory icons, before (left) and after (right), shown at 2x', fill=(230, 230, 230))
        for i, name in enumerate(after):
            x, y = (i % 4) * cell * 2, 20 + (i // 4) * (cell + 18)
            for j, im in enumerate((before.get(name), after[name])):
                if im is not None:
                    big = im.resize((SIZE * scale, SIZE * scale), Image.Resampling.NEAREST)
                    sheet.alpha_composite(big, (x + j * cell + (cell - big.width) // 2, y + 4))
            draw.text((x + 6, y + cell), name[3:].replace('_', ' '), fill=(210, 210, 210))
        target = ROOT / 'docs/models/swap/icons_before_after.png'
        sheet.save(target)
        print('wrote', target.relative_to(ROOT))


if __name__ == '__main__':
    main()
