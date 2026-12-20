# Real-world scale pass for props and the dog (Dec 2026). Run from the repository root:
#   python art-source/rescale-2026-12.py     then   npm run build:hd
#
# The renderer draws 64 sprite pixels per world unit (one wall height). Zombies are 56 px
# tall, so 1 m is about 32 px. Many props were drawn to fill their canvas, which made a
# trash pile 1.9 m wide, oil drums 2 m tall and an IV stand almost 4 m. Each asset below
# gets one factor for all its frames (animations keep their proportions).
#
# For every frame: the hd-map box in the raw stays the same; the frame's rectangle on the
# canvas ("at") shrinks by the factor about the bottom-centre anchor. The new 1x frame is
# the high-res frame reduced by block majority (palette colours kept, small glows kept),
# then outlined. npm run build:hd then re-cuts the 4x frame from the raw at the new size.
from pathlib import Path
from PIL import Image
import json

R = Path(__file__).resolve().parents[1]
SCALE = json.loads((R / 'art-source/rescale-2026-12.json').read_text())
PAL = [tuple(bytes.fromhex(x.lstrip('#'))) for x in (R / 'assets/palette/wallrot.hex').read_text().split()]
GLOW = set(range(35, 40))
OUTLINE = PAL[0]
D = 4
manifest = json.loads((R / 'assets/manifest.json').read_text())
assets = {a['id']: a for a in manifest['assets']}
hdmap_path = R / 'art-source/hd-map.json'
hdmap = json.loads(hdmap_path.read_text())


def majority(src, box, size):
    """Most common opaque colour per block; a block is opaque if half of it is.
    Glowing colours win a block where they cover a quarter of it."""
    x0, y0, x1, y1 = box
    W, H = size
    px = src.load()
    out = Image.new('RGBA', (W, H))
    bw, bh = (x1 - x0) / W, (y1 - y0) / H
    for ty in range(H):
        for tx in range(W):
            votes, total = {}, 0
            for sy in range(int(y0 + ty * bh), max(int(y0 + (ty + 1) * bh), int(y0 + ty * bh) + 1)):
                for sx in range(int(x0 + tx * bw), max(int(x0 + (tx + 1) * bw), int(x0 + tx * bw) + 1)):
                    total += 1
                    p = px[sx, sy]
                    if p[3] >= 128:
                        votes[p[:3]] = votes.get(p[:3], 0) + 1
            solid = sum(votes.values())
            glow = {c: v for c, v in votes.items() if PAL.index(c) in GLOW}
            if glow and sum(glow.values()) * 4 >= total:
                out.putpixel((tx, ty), (*max(glow, key=glow.get), 255))
            elif solid * 2 >= total:
                out.putpixel((tx, ty), (*max(votes, key=votes.get), 255))
    return out


def outline(im):
    w, h = im.size
    src = im.copy()
    for y in range(h):
        for x in range(w):
            p = src.getpixel((x, y))
            if not p[3] or PAL.index(p[:3]) in GLOW or sum(p[:3]) <= 140:
                continue
            if any(not (0 <= x + dx < w and 0 <= y + dy < h) or not src.getpixel((x + dx, y + dy))[3]
                   for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                im.putpixel((x, y), (*OUTLINE, 255))
    return im


report = []
for aid, f in SCALE['factors'].items():
    a = assets[aid]
    W, H = a['canvas']
    for job in a['jobs']:
        for file in job.get('files', []):
            e = hdmap[file]
            if e.get('rescaled'):
                continue  # already done; the factor is relative to the original size
            x, y, w, h = e['at']
            nw, nh = max(1, round(w * f)), max(1, round(h * f))
            cx = W / 2 + (x + w / 2 - W / 2) * f
            nx = round(cx - nw / 2)
            gap = H - (y + h)
            ny = H - round(gap * f) - nh
            hd = Image.open(R / file.replace('assets/', 'assets-hd/', 1)).convert('RGBA')
            small = outline(majority(hd, (x * D, y * D, (x + w) * D, (y + h) * D), (nw, nh)))
            canvas = Image.new('RGBA', (W, H))
            canvas.paste(small, (nx, ny))
            canvas.save(R / file)
            e.update(at=[nx, ny, nw, nh], locked=True, rescaled={'factor': f, 'was': [x, y, w, h]})
            report.append({'file': file, 'factor': f, 'was': [x, y, w, h], 'now': [nx, ny, nw, nh]})
hdmap_path.write_text(json.dumps(hdmap, indent=1) + '\n')
print(f'{len(report)} frames rescaled')
