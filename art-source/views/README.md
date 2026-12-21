# Props with views

Boxy props (cars, dumpsters...) get five extra frames, `<id>_views_f1..f5`, seen from the front,
front-right, right, back-right and back. The engine mirrors them for the left side (see
`docs/ENGINE.md`, "Props with views").

How a set is made:

1. **Model.** The prop's raw (`art-source/<id>/raw.png`) with its magenta keyed to light grey goes
   through TRELLIS.2 image-to-3D in ComfyUI (structure seed 42). The model file is noted in
   `views.json`; GLBs are about 30 MB and are not kept in the repo.
2. **Render.** `python3 art-source/views/render_views.py <config.json> <model.glb> art-source/<id>_views`
   renders `view_1..5.png` at 8× the canvas on magenta, with one scale for all five (set from the
   front view's height), soft light from the upper left.
3. **Frames.** `python3 art-source/views/process_views.py [id]` matches the renders' tones halfway
   to the original sprite (`view_k-toned.png`), cuts them to palette frames with an outline, and
   writes locked `hd-map.json` entries so `npm run build:hd` makes the 4× frames from the renders.

`views.json` holds each prop's canvas, height in pixels, yaw (to turn the model's front toward the
camera), camera elevation and the model's source.
