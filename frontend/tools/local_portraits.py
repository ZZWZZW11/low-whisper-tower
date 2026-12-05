"""Create local DEV-ONLY portraits, never place team prototype art under public/ or src/."""
from pathlib import Path
import sys
from PIL import Image
source = Path(sys.argv[1])  # team repository's 对话立绘 directory
dest = Path(__file__).resolve().parent.parent / '.echo-art'
dest.mkdir(exist_ok=True)
for number, name in [('N02', 'he'), ('N03', 'bai'), ('N05', 'liu')]:
    path, = source.glob(f'*-{number}-*.png')
    with Image.open(path) as image:
        w,h=image.size
        image.crop((int(w*.05),0,int(w*.87),int(h*.82))).resize((232,232),Image.Resampling.LANCZOS).save(dest / (name+'.webp'),quality=88)
