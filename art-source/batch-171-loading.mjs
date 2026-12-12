// Run from repository root: node art-source/batch-171-loading.mjs
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {PNG} from 'pngjs';
import {AssetStore} from '../src/engine/assets.js';
import {Texture} from '../src/engine/texture.js';
const frames=JSON.parse(readFileSync('art-source/batch-171-processing.json','utf8')).frames,manifest=JSON.parse(readFileSync('assets/manifest.json','utf8'));
const store=new AssetStore({manifest,loadImage:async file=>{const p=PNG.sync.read(readFileSync(file));return new Texture(p.width,p.height,new Uint32Array(new Uint8Array(p.data).buffer)).finalize();}});
const ids=[...new Set(frames.map(f=>f.id))];await store.load(ids);assert.equal(store.stats.real,18);assert.equal(store.stats.placeholder,0);
const index=JSON.parse(readFileSync('assets-hd/index.json','utf8')).files,map=JSON.parse(readFileSync('art-source/hd-map.json','utf8'));
for(const p of frames){
 const im=PNG.sync.read(readFileSync(p.file)),[w,h]=p.nativeCanvas;assert.deepEqual([im.width,im.height],[w,h]);
 const asset=store.asset(p.id);assert.equal(asset.tags.role,p.kind==='decal'?'decal':'fx');
 if(p.kind==='decal'){assert.ok(['wall','floor'].includes(asset.tags.surface));assert.notEqual(asset.tags.blocks,true);}
 if(p.kind==='hand'){assert.equal(index[p.file],undefined);continue;}
 const hi=PNG.sync.read(readFileSync(p.file.replace('assets/','assets-hd/')));assert.deepEqual([hi.width,hi.height],[w*4,h*4]);assert.deepEqual(index[p.file],[w*4,h*4]);assert.equal(map[p.file].raw,p.raw);assert.deepEqual(map[p.file].box,p.sourceBox);
 for(const [picture,factor]of [[im,1],[hi,4]]){
  const margin=(w===16?2:p.kind==='decal'?5:1)*factor;
  for(let y=0;y<picture.height;y++)for(let x=0;x<picture.width;x++)if(Math.min(x,y,picture.width-1-x,picture.height-1-y)<margin)assert.equal(picture.data[(y*picture.width+x)*4+3],0,p.file+' edge clearance');
 }
}
const report={parent:'79d07d073515828121b578e33145df67967d8f65',real:18,placeholders:0,ids,hdFrames:13,handFramesAtNative:5,clearMargins:true,manifestSurfaceAndFxTags:true,kind:'Actual AssetStore loading and PNG/HD metadata checks; no browser surface-rendering or gameplay animation test',gameplayCodeChanges:false};
writeFileSync('art-source/batch-171-loading.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));

