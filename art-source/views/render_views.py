"""Render a prop's 3D model (a TRELLIS.2 GLB) into the 5 views the game shows.

    pip install trimesh numpy pillow
    python art-source/views/render_views.py <config.json> <model.glb> <out_dir>

The config is the prop's entry in art-source/views/views.json:
    canvas   [w, h] of the game frame (64 sprite px per world unit)
    height   the prop's height in game px (its front view keeps this height)
    yaw      degrees that turn the model so its front faces the camera at azimuth 0
    elev     camera elevation in degrees (the player's eye is about half a wall up)

Writes view_1.png ... view_5.png at 8x the canvas, on flat magenta: front, front-right
quarter, right side, back-right quarter, back. The game mirrors 2-4 for the left side.
A positive azimuth puts the camera on the prop's right, matching Prop.view() in the game.
Every view uses one scale and keeps the model's pivot (the centre of its footprint) at the
canvas centre and its lowest point on the bottom row, so switching views never shifts it.
Light comes from the viewer's upper left in every view, as the art bible asks.
"""
import json
import sys

import numpy as np
import trimesh
from PIL import Image

SS = 8  # render scale: 8 raw px per game px
AZ = [0, 45, 90, 135, 180]


def load(path):
    s = trimesh.load(path)
    g = s.to_geometry() if hasattr(s, 'to_geometry') else s.dump(concatenate=True)
    tex = np.asarray(g.visual.material.baseColorTexture.convert('RGB')).astype(np.float32) / 255
    return g.vertices.astype(np.float64), g.faces, g.visual.uv, tex


def rot_y(deg):
    a = np.radians(deg)
    return np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])


def rot_x(deg):
    a = np.radians(deg)
    return np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])


def render(V, F, UV, tex, az, cfg):
    W, H = cfg['canvas'][0] * SS, cfg['canvas'][1] * SS
    # Model space: Y up. Turn the model (not the camera) so the camera stays at +Z.
    R = rot_x(cfg.get('elev', 8)) @ rot_y(cfg['yaw'] + az)
    P = V @ R.T
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
    N = fn @ R.T
    s = cfg['_scale']
    x = W / 2 + P[:, 0] * s
    y = H - 1 - (P[:, 1] - cfg['_ymin']) * s
    z = P[:, 2]
    img = np.zeros((H, W, 3), np.float32)
    img[:] = (1.0, 0.0, 1.0)
    zb = np.full((H, W), -1e9)
    L = np.array([-0.5, 0.6, 0.62])
    L /= np.linalg.norm(L)
    shade = 0.7 + 0.3 * np.clip(N @ L, 0, 1)  # soft: faces turned from the light stay readable
    TH, TW = tex.shape[:2]
    order = np.argsort(z[F].mean(1))
    for fi in order:
        i = F[fi]
        if N[fi, 2] < -0.05:
            continue  # facing away
        xs, ys = x[i], y[i]
        x0, x1 = int(max(0, np.floor(xs.min()))), int(min(W - 1, np.ceil(xs.max())))
        y0, y1 = int(max(0, np.floor(ys.min()))), int(min(H - 1, np.ceil(ys.max())))
        if x1 < x0 or y1 < y0:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        d = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2])
        if abs(d) < 1e-9:
            continue
        w0 = ((ys[1] - ys[2]) * (gx - xs[2]) + (xs[2] - xs[1]) * (gy - ys[2])) / d
        w1 = ((ys[2] - ys[0]) * (gx - xs[2]) + (xs[0] - xs[2]) * (gy - ys[2])) / d
        w2 = 1 - w0 - w1
        m = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not m.any():
            continue
        zz = w0 * z[i[0]] + w1 * z[i[1]] + w2 * z[i[2]]
        sub = zb[y0:y1 + 1, x0:x1 + 1]
        m &= zz > sub
        if not m.any():
            continue
        u = w0 * UV[i[0], 0] + w1 * UV[i[1], 0] + w2 * UV[i[2], 0]
        v = w0 * UV[i[0], 1] + w1 * UV[i[1], 1] + w2 * UV[i[2], 1]
        tx = np.clip((u % 1) * TW, 0, TW - 1).astype(int)
        ty = np.clip((1 - v % 1) * TH, 0, TH - 1).astype(int)
        col = tex[ty, tx] * shade[fi]
        sub[m] = zz[m]
        img[y0:y1 + 1, x0:x1 + 1][m] = col[m]
    return Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))


def main():
    cfg = json.load(open(sys.argv[1]))
    V, F, UV, tex = load(sys.argv[2])
    out = sys.argv[3]
    # Pivot: the centre of the footprint (x, z); feet on y = 0.
    V = V - np.array([(V[:, 0].max() + V[:, 0].min()) / 2, V[:, 1].min(), (V[:, 2].max() + V[:, 2].min()) / 2])
    # One scale for every view, from the height in the upright front view.
    P0 = V @ (rot_x(cfg.get('elev', 8)) @ rot_y(cfg['yaw'])).T
    cfg['_scale'] = cfg['height'] * SS / (P0[:, 1].max() - P0[:, 1].min())
    ymins = [(V @ (rot_x(cfg.get('elev', 8)) @ rot_y(cfg['yaw'] + a)).T)[:, 1].min() for a in AZ]
    cfg['_ymin'] = min(ymins)
    for k, a in enumerate(AZ, 1):
        render(V, F, UV, tex, a, cfg).save(f'{out}/view_{k}.png')
        print('view', k, 'az', a)


if __name__ == '__main__':
    main()
