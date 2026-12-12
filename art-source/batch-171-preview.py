from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import json
r=Path(__file__).resolve().parents[1];out=r.parent.parent/'outputs/wallrot-art-batch-171/previews';out.mkdir(exist_ok=True,parents=True)
frames=json.loads((r/'art-source/batch-171-processing.json').read_text())['frames'];font=ImageFont.truetype('C:/Windows/Fonts/consola.ttf',12)
for hd in [False,True]:
 sheet=Image.new('RGB',(1020,3*174),'#1A1820');d=ImageDraw.Draw(sheet)
 for i,f in enumerate(frames):
  x=(i%6)*170;y=(i//6)*174
  label=f['id'].replace('dcl_','').replace('fx_','')+' '+str(f['frame'])
  d.text((x+3,y+3),label,fill='#CFCBD0',font=font)
  for yy in range(0,128,8):
   for xx in range(0,128,8):d.rectangle((x+21+xx,y+26+yy,x+28+xx,y+33+yy),fill='#45434D' if (xx//8+yy//8)%2 else '#2B2A33')
  p=r/f['file'];hp=r/'assets-hd'/Path(f['file']).relative_to('assets')
  if hd and f['kind']!='hand' and hp.exists():p=hp
  im=Image.open(p).convert('RGBA').resize((128,128),Image.Resampling.NEAREST);sheet.paste(im,(x+21,y+26),im)
 sheet.save(out/('hd-grid.png' if hd else 'native-grid.png'))
# Animation loops, always native NN at4x or16x. GIF alpha displayed over charcoal.
for id in ['fx_scream_ring','fx_spawn_dirt','fx_casing','fx_spark']:
 ims=[]
 for f in frames:
  if f['id']!=id:continue
  im=Image.open(r/f['file']).convert('RGBA').resize((256,256),Image.Resampling.NEAREST);bg=Image.new('RGBA',im.size,'#1A1820');bg.alpha_composite(im);ims.append(bg.convert('RGB'))
 ims[0].save(out/(id+'.gif'),save_all=True,append_images=ims[1:],duration=150,loop=0,disposal=2)
print('Preview grids and animation loops written.')

