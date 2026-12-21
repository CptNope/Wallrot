# After the Dec 2026 scale pass the dog's eyes came out 1 or 2 px wide depending on the frame,
# so they pulsed in the idle and run loops. Make every eye 2 px wide: a 1-px eye grows by one
# pixel away from the other eye, if the head is there. Run from the repository root.
from pathlib import Path
from PIL import Image
import glob

R = Path(__file__).resolve().parents[1]
PAL = [tuple(bytes.fromhex(x.lstrip('#'))) for x in (R / 'assets/palette/wallrot.hex').read_text().split()]
EYES = {PAL[38], PAL[39]}
for f in sorted(glob.glob(str(R / 'assets/sprites/enemies/enm_dog_*.png'))):
    im = Image.open(f).convert('RGBA')
    pts = sorted((x, y) for y in range(im.height) for x in range(im.width)
                 if im.getpixel((x, y))[3] and im.getpixel((x, y))[:3] in EYES)
    if not pts:
        continue
    clusters, cur = [], [pts[0]]
    for p in pts[1:]:
        if p[0] - cur[-1][0] <= 1 and p[1] == cur[-1][1]:
            cur.append(p)
        else:
            clusters.append(cur); cur = [p]
    clusters.append(cur)
    mid = sum(x for x, _ in pts) / len(pts)
    changed = 0
    for c in clusters:
        if len(c) != 1:
            continue
        x, y = c[0]
        nx = x - 1 if x < mid else x + 1
        if 0 <= nx < im.width and im.getpixel((nx, y))[3]:
            im.putpixel((nx, y), im.getpixel((x, y)))
            changed += 1
    if changed:
        im.save(f)
        print(Path(f).name, changed)
