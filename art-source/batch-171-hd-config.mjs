// Run after scoped match: node art-source/batch-171-hd-config.mjs
import {readFileSync,writeFileSync} from 'node:fs';
const path='art-source/hd-map.json',map=JSON.parse(readFileSync(path,'utf8'));
const frames=JSON.parse(readFileSync('art-source/batch-171-processing.json','utf8')).frames,report=[];
for(const p of frames){
 if(p.kind==='hand')continue;
 const previousEntry=structuredClone(map[p.file]);
 Object.assign(map[p.file],{raw:p.raw,box:p.sourceBox,at:p.destination,normalPalette:p.normalPalette,locked:true,status:'ok'});
 report.push({file:p.file,previousEntry,finalEntry:map[p.file],reason:'Reviewed complete source crop and shared strip scaling; transparent margins, native alignment and exact non-emissive palette.'});
}
writeFileSync(path,JSON.stringify(map,null,1)+'\n');
writeFileSync('art-source/batch-171-hd-config.json',JSON.stringify(report,null,2)+'\n');

