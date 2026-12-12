// One sample per distinct world submission. Retain discontinuities across
// camera switches and the first observation after a gap in the end-to-end run.
const round=n=>Number(n.toFixed(2));
export function distribution(values){
 const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
 const q=p=>sorted.length?round(sorted[Math.ceil(sorted.length*p)-1]):null;
 return {n:sorted.length,p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)};
}
export function intervals(rows,field){
 const ms=rows.slice(1).map((r,i)=>r[field]-rows[i][field]);
 return {...distribution(ms),fps:ms.length&&rows.at(-1)[field]>rows[0][field]?round(1000*ms.length/(rows.at(-1)[field]-rows[0][field])):null,
  over22:ms.filter(n=>n>22).length,over50:ms.filter(n=>n>50).length,over100:ms.filter(n=>n>100).length,over250:ms.filter(n=>n>250).length};
}
export function responses(keys,frames,rafs){
 const results=[];
 for(const key of keys){
  if(!['KeyW','KeyO'].includes(key.code)||!key.trusted)continue;
  const prior=frames.findLast(f=>f.at<key.at);
  if(!prior)continue;
  const switching=key.code==='KeyO';
  const hit=frames.find(f=>f.at>=key.at&&f.at<key.at+(switching?5000:1000)&&(switching?
   f.view!==prior.view:f.view===prior.view&&Math.hypot(f.x-prior.x,f.z-prior.z)>=.01));
  const opportunity=hit&&rafs.find(r=>r.at>hit.at);
  results.push({code:key.code,at:key.at,from:prior.view,to:hit?.view??null,eventDelay:round(key.at-key.timestamp),
   submit:hit?round(hit.at-key.at):null,nextRaf:opportunity?round(opportunity.at-key.at):null,
   timestampToSubmit:hit?round(hit.at-key.timestamp):null,timestampToNextRaf:opportunity?round(opportunity.at-key.timestamp):null});
 }
 return results;
}
export function frameWindow(data,start,end){
 const frames=data.frames.filter(f=>f.at>=start&&f.at<end);
 const raf=data.rafs.filter(r=>r.at>=start&&r.at<end);
 return {start:round(start),end:round(end),presentation:intervals(frames,'at'),refresh:intervals(raf,'stamp'),
  renderMs:distribution(frames.map(f=>f.render)),calls:distribution(frames.map(f=>f.calls)),triangles:distribution(frames.map(f=>f.triangles)),
  longTasks:data.longTasks.filter(t=>t.at>=start&&t.at<end).length};
}
