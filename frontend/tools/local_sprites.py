"""Create DEV-ONLY map sprites for the six residents from the team's trial-play art pack.

Source: 项目资料/美术设计/试玩修订版/地图精灵/N0x.png (64x96 RGBA, AI-generated, licence not yet confirmed).
Output: frontend/.echo-art/sprite-N0x.png (24x30), served only by the dev server under /local-art/sprite/.
Never place the output under public/ or src/. Usage: python tools/local_sprites.py [pack-dir]
"""
from pathlib import Path
import sys
from PIL import Image, ImageEnhance, ImageFilter

HERE = Path(__file__).resolve().parent.parent
PACK = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / '项目资料' / '美术设计' / '试玩修订版' / '地图精灵'
DEST = HERE / '.echo-art'
DEST.mkdir(exist_ok=True)
W, H = 24, 30          # canvas; the foot anchor is the bottom centre, like actors.ts
BODY_W, BODY_H = 22, 26  # figure box inside the canvas (1px outline on every side)
OUTLINE = (38, 51, 52, 255)  # matches `ink` in actors.ts
SHADOW = (53, 72, 60, 102)


def build(number: str) -> Image.Image:
    src = Image.open(PACK / f'{number}.png').convert('RGBA')
    src = src.crop(src.getchannel('A').getbbox())
    scale = min(BODY_W / src.width, BODY_H / src.height)
    size = (max(1, round(src.width * scale)), max(1, round(src.height * scale)))
    # Premultiply so transparent fringes never bleed into the small sprite.
    rgb = Image.new('RGB', src.size, (0, 0, 0))
    rgb.paste(src, mask=src.getchannel('A'))
    small = ImageEnhance.Color(rgb.resize(size, Image.Resampling.LANCZOS)).enhance(1.25)
    small = ImageEnhance.Contrast(small).enhance(1.15).filter(ImageFilter.UnsharpMask(radius=0.6, percent=120, threshold=0))
    alpha = src.getchannel('A').resize(size, Image.Resampling.LANCZOS).point(lambda v: 255 if v >= 128 else 0)
    # Few flat colours read as pixel art at this size.
    small = small.quantize(colors=24, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')
    figure = small.convert('RGBA')
    figure.putalpha(alpha)
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    left, top = (W - size[0]) // 2, H - 2 - size[1]
    canvas.alpha_composite(figure, (left, top))
    px = canvas.load()
    solid = {(x, y) for y in range(H) for x in range(W) if px[x, y][3]}
    edge = {
        (x + dx, y + dy)
        for x, y in solid
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
        if 0 <= x + dx < W and 0 <= y + dy < H and (x + dx, y + dy) not in solid
    }
    for x, y in edge:
        px[x, y] = OUTLINE
    # Soft contact shadow under the feet.
    for x in range(left + 1, left + size[0] - 1):
        for y in (H - 2, H - 1):
            if px[x, y][3] == 0:
                px[x, y] = SHADOW
    return canvas


if __name__ == '__main__':
    for n in ('N01', 'N02', 'N03', 'N04', 'N05', 'N06'):
        build(n).save(DEST / f'sprite-{n}.png')
        print('wrote', DEST / f'sprite-{n}.png')
