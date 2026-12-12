# Run from repository root: python art-source/batch-171-process.py
from pathlib import Path
from PIL import Image,ImageDraw
import json,hashlib
r=Path(__file__).resolve().parents[1];out=r.parent.parent/'outputs/wallrot-art-batch-171';out.mkdir(exist_ok=True)
pal=[tuple(bytes.fromhex(x)) for x in (r/'assets/palette/wallrot.hex').read_text().split()]
doc=json.loads((r/'art-source/batch-171-prompts.json').read_text())
before=out/'hd-before.json'
if not before.exists():
 hashes={str(p.relative_to(r)).replace(chr(92),'/'):hashlib.sha256(p.read_bytes()).hexdigest() for p in (r/'assets-hd').rglob('*.png')}
 for p in ['art-source/hd-map.json','assets-hd/index.json']:hashes[p]=hashlib.sha256((r/p).read_bytes()).hexdigest()
 before.write_text(json.dumps(hashes,indent=2))
allowed={'dcl_blood_wall_a':[0,23,24,25,26],'dcl_blood_wall_b':[0,23,24,25,26],'dcl_scorch':[0,1,2,3,8],'dcl_bullethole':[0,1,2,3,4,5],'dcl_puddle':[0,31,32,33],'fx_scream_ring':[4,5,6,7],'fx_spawn_dirt':[8,9,10,11,12,14,15,16]}
reports=[]
for a in doc['jobs']:
 id=a['id'];j=a['jobs'][0]
 if j['type']!='generate' or id=='fx_firebomb_fly':continue
 rawpath='art-source/'+id+('/raw-v2.png' if id=='fx_scream_ring' else '/raw-v1.png');raw=Image.open(r/rawpath).convert('RGBA');n=j['frames'];cw=raw.width//n;boxes=[]
 for k in range(n):
  cell=raw.crop((k*cw,0,(k+1)*cw,raw.height));box=cell.getchannel('A').point(lambda a:255 if a>=128 else 0).getbbox();assert box
  boxes.append((box[0]+k*cw,box[1],box[2]+k*cw,box[3]))
 W,H=a['canvas'];limit=12 if W==16 else (52 if n==1 else 56)
 common=min(limit/max(b[2]-b[0] for b in boxes),limit/max(b[3]-b[1] for b in boxes))
 indices=allowed[id];cache={}
 def near(rgb):
  if rgb not in cache:cache[rgb]=min(indices,key=lambda k:sum((v-p)**2 for v,p in zip(rgb,pal[k])))
  return cache[rgb]
 for k,box in enumerate(boxes):
  w,h=round((box[2]-box[0])*common),round((box[3]-box[1])*common)
  at=((W-w)//2,60-h if id=='fx_spawn_dirt' else (H-h)//2)
  small=raw.crop(box).resize((w,h),Image.Resampling.NEAREST)
  small.putdata([(*pal[near(p[:3])],255) if p[3]>=128 else (0,0,0,0) for p in small.getdata()])
  im=Image.new('RGBA',(W,H));im.paste(small,at)
  if id=='dcl_bullethole':
   # Reconnect narrow source cracks lost during NN sampling at16x16.
   d=ImageDraw.Draw(im)
   for pts in [[(5,5),(5,4),(4,4),(4,3),(3,3),(3,2)],[(10,6),(11,6),(12,6)],[(5,10),(4,11),(3,12)],[(9,10),(10,11),(10,12),(11,13)]]:d.line(pts,fill=(*pal[2],255))
  file=j['files'][k];im.save(r/file)
  reports.append({'id':id,'file':file,'raw':rawpath,'rawCanvas':list(raw.size),'sourceBox':list(box),'destination':[at[0],at[1],w,h],'normalPalette':indices,'nativeCanvas':[W,H],'kind':'decal' if n==1 else 'fx','frame':k+1})
# Direct pixel drawings for manifest hand jobs; no generated source substitutions.
for id,count in [('fx_casing',2),('fx_spark',3)]:
 source=r/'art-source'/id;source.mkdir(exist_ok=True)
 for k in range(count):
  im=Image.new('RGBA',(16,16));d=ImageDraw.Draw(im)
  if id=='fx_casing':
   if k==0:
    d.polygon([(3,4),(13,8),(11,12),(1,8)],fill=(*pal[8],255))
    d.polygon([(4,5),(12,8),(10,10),(3,7)],fill=(*pal[11],255));d.line([(4,5),(11,8)],fill=(*pal[13],255))
    d.line([(2,6),(1,8),(3,9)],fill=(*pal[12],255));d.point((2,7),fill=(*pal[13],255))
   else:
    d.polygon([(8,1),(12,3),(8,14),(4,12)],fill=(*pal[8],255))
    d.polygon([(8,3),(10,4),(7,12),(5,11)],fill=(*pal[11],255));d.line([(8,3),(5,10)],fill=(*pal[13],255))
    d.line([(5,11),(8,12),(8,14),(4,12)],fill=(*pal[12],255))
  else:
   paths=[ [[(8,3),(7,7),(4,8),(8,8),(9,12)],[(8,7),(12,5)]],
    [[(2,3),(6,6),(5,8),(9,8),(8,11),(13,13)],[(8,8),(12,3)],[(6,7),(2,11)]],
    [[(2,3),(4,4),(3,6)],[(10,2),(9,5)],[(11,10),(13,12)],[(5,11),(3,13)]] ][k]
   for pts in paths:d.line(pts,fill=(*pal[35],255),width=1)
   if k<2:
    d.line([(6,7),(9,8),(8,10)],fill=(*pal[36],255));d.point((8,8),fill=(*pal[37],255))
   else:
    for p in [(3,4),(10,3),(12,11),(4,12)]:d.point(p,fill=(*pal[36],255))
  file='assets/sprites/fx/'+id+'_f'+str(k+1)+'.png';im.save(r/file);im.save(source/('source-f'+str(k+1)+'.png'))
  reports.append({'id':id,'file':file,'source':'art-source/'+id+'/source-f'+str(k+1)+'.png','nativeCanvas':[16,16],'kind':'hand','frame':k+1,'hd':'retained at native resolution per official pipeline'})
(out/'previews').mkdir(exist_ok=True)
(r/'art-source/batch-171-processing.json').write_text(json.dumps({'pipeline':'preserved raw alpha; alpha128; NN fit, common scale for strips, exact restricted palette, no dithering; direct pixels for hand jobs','frames':reports},indent=2)+'\n')
print(json.dumps({'frames':len(reports),'generatedFrames':sum(v['kind']!='hand' for v in reports),'handFrames':sum(v['kind']=='hand' for v in reports)}))

