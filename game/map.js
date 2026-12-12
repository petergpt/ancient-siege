// Registered patch 7.42 battlefield. An isotropic 83 reference units per metre preserves
// the operator-to-lane scale. World north (+Y in the reference) maps to -Z.
import {ROUTES} from './routes.js';
import {BASE_BLOCKERS,FENCE_NODES,FORT_SOURCE} from './fortifications.js';
import {META,ENTITIES as ref,NAV,GROUND} from './registration.js';
export const MAP_REVISION='dota-7.42-'+META.sha1.slice(0,12);
export const REFERENCE=META;
if(FORT_SOURCE.map_sha1!==META.sha1||FORT_SOURCE.manifest!==META.manifest)throw Error('Fortification and terrain map revisions disagree');
export const UNITS_PER_METRE=83;
export const LIMIT=113;
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const pos=([x,y])=>({x:x/UNITS_PER_METRE,z:-y/UNITS_PER_METRE});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const sortedBases=rows=>rows.map(pos).sort((a,b)=>a.x-b.x);
function decode(grid){
  const raw=atob(grid.rle),out=new Uint16Array(grid.w*grid.h);let n=0;
  for(let j=0;j<raw.length;j+=4){const count=raw.charCodeAt(j)+256*raw.charCodeAt(j+1),value=raw.charCodeAt(j+2)+256*raw.charCodeAt(j+3);out.fill(value,n,n+count);n+=count;}
  if(n!==out.length)throw Error('Incomplete map grid');return out;
}
const ground=decode(GROUND),nav=decode(NAV);
const scale=UNITS_PER_METRE,groundW=GROUND.w,groundH=GROUND.h;
export function heightAt(x,z){
  const col=clamp((x*scale-GROUND.x0)/32-.5,0,groundW-1.001),row=clamp(groundH-.5-(-z*scale-GROUND.y0)/32,0,groundH-1.001);
  const i=col|0,j=row|0,k=j*groundW+i,fx=col-i,fz=row-j;
  const a=ground[k]||1152,b=ground[k+1]||a,c=ground[k+groundW]||a,d=ground[k+groundW+1]||a;
  return ((a*(1-fx)+b*fx)*(1-fz)+(c*(1-fx)+d*fx)*fz-1024)/scale;
}
function navCell(x,z){return {i:Math.floor((x*scale-NAV.x0)/64),j:Math.floor((-z*scale-NAV.y0)/64)};}
function gridGround(i,j){return {x:(NAV.x0+(i+.5)*64)/scale,z:-(NAV.y0+(j+.5)*64)/scale};}
function gridWalk(x,z,grid=nav){
  const i=Math.floor((x*scale-NAV.x0)/64),j=Math.floor((-z*scale-NAV.y0)/64);
  return i>=0&&j>=0&&i<NAV.w&&j<NAV.h&&!!(grid[j*NAV.w+i]&1);
}
export function riverDistance(x,z){return (z-x*.73+1.5+1.4*Math.sin(x*.073))*.81;}
export const FOUNTAIN_EMITTERS=sortedBases(ref.fountains);
export const CORE_CENTERS=sortedBases(ref.ancients);
export const PLAYER_STARTS=[0,1].map(team=>ref.spawns.filter(s=>(s[2]==='bad')===Boolean(team)).map(pos));
export const FOUNTAINS=PLAYER_STARTS.map(s=>({...s[2]}));
export const ENEMY_FOUNTAIN_RADIUS=7;
// Interactive sockets lie on the forward lip of the registered core footprint.
export const SOCKETS=CORE_CENTERS.map((p,t)=>({x:p.x+(t?-1:1)*1.92,z:p.z-(t?-1:1)*1.92}));
export const REGISTERED_LANE_ANCHORS=ref.lanePaths.map(side=>Object.fromEntries(Object.entries(side).map(([lane,rows])=>[lane,rows.map(pos)])));
export const LANE_PATHS=ROUTES?.waves??REGISTERED_LANE_ANCHORS;
export const LANES=ROUTES?.lanes??Object.fromEntries(Object.entries(LANE_PATHS[0]).map(([name,list])=>[name,[SOCKETS[0],...list,SOCKETS[1]]]));
function segDist(x,z,a,b){const dx=b.x-a.x,dz=b.z-a.z,t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);return Math.hypot(x-a.x-t*dx,z-a.z-t*dz);}
// Foot routes across short breaks in the registered navigation grid. Keep the
// original grid for reconstructing rock, tree and fortification geometry.
const footNav=nav.slice();
const footCrossings=[
  {from:{x:86,z:55.8},to:{x:89,z:53.2},width:2.8},    // South Lotus west approach
  {from:{x:89.3,z:58.3},to:{x:89.9,z:54.9},width:2.8}, // South Lotus south approach
  {from:{x:85.3,z:49.8},to:{x:88.8,z:52.4},width:3.2}, // South Lotus northwest bank
  {from:{x:-94.4,z:-64.1},to:{x:-95.8,z:-66.1},width:2.4}, // North chasm lip
  {from:{x:-81.5,z:-66.5},to:{x:-82.8,z:-70.8},width:3.0}, // North Watcher bank
  {from:{x:-72.9,z:36.8},to:{x:-74.9,z:33.1},width:3.0},   // Radiant downhill approach
];
for(const {from,to,width} of footCrossings){
  const radius=width/2;
  const low=navCell(Math.min(from.x,to.x)-radius,Math.max(from.z,to.z)+radius);
  const high=navCell(Math.max(from.x,to.x)+radius,Math.min(from.z,to.z)-radius);
  for(let j=low.j;j<=high.j;j++)for(let i=low.i;i<=high.i;i++){
    const p=gridGround(i,j);
    if(segDist(p.x,p.z,from,to)<=radius)footNav[j*NAV.w+i]|=1;
  }
}
export function laneAt(path,s,offset=0){
  for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i],len=distance(a,b);if(!len)continue;
    if(s<=len||i===path.length-1){const t=clamp(s/len,0,1);return {x:a.x+(b.x-a.x)*t+(b.z-a.z)*offset/len,z:a.z+(b.z-a.z)*t-(b.x-a.x)*offset/len};}s-=len;
  }
}
export const BUILDINGS=[];
for(const [family,rows] of [['tower',ref.towers],['barracks',ref.racks]])for(const row of rows){
  const [x,y,type]=row,p=pos(row),team=+(x+y>0),tier=family==='tower'?type:0;
  const across=x-y,lane=tier===4?'mid':across<-1050?'top':across>1050?'bottom':'mid',racks=type==='range'?'ranged':type;
  const serial=BUILDINGS.filter(b=>b.team===team&&b.tier===4).length;
  const id=tier===4?'tower-'+team+'-inner-'+serial:family+'-'+team+'-'+lane+'-'+(family==='tower'?tier:racks);
  BUILDINGS.push({id,type:family,team,tier,lane,...p,radius:family==='tower'?1.18:1.32,...family==='barracks'?{barracks:racks}:{}});
}
export const LANDMARKS=[];
const siteName={gate:'rim gate',pit:'river pit',chasm:'Tormentor chasm',rune:'river rune',bounty:'supply rune',lotus:'lotus pool',shrine:'wisdom shrine',shop:'shop',watcher:'Watcher',outpost:'outpost'};
for(const kind of Object.keys(siteName)){
  let rows=ref[kind].map(pos).sort((a,b)=>a.z-b.z);
  if(kind==='shop')rows.sort((a,b)=>(Math.abs(a.x)+Math.abs(a.z))-(Math.abs(b.x)+Math.abs(b.z)));
  const groups=[[],[]];for(const [i,p] of rows.entries()){
    const side=kind==='outpost'?+(p.x>0):+(p.z>0),arr=groups[side],direction=side?'bottom':'top';arr.push(p);
    LANDMARKS.push({id:kind+(arr.length===1?'':'-'+arr.length)+'-'+direction,kind,...p,side:direction,name:(side?'South ':'North ')+siteName[kind]+(arr.length===1?'':' '+arr.length)});
  }
}
const campCount={};
for(const [x,y,index,source] of ref.camps){
  const tier=['small','medium','hard','ancient'][index],side=source.includes('evil')?'top':'bottom',key=tier+'-'+side;
  campCount[key]=(campCount[key]||0)+1;
  LANDMARKS.push({id:'camp-'+tier+(campCount[key]===1?'':'-'+campCount[key])+'-'+side,kind:'camp',name:(side==='top'?'Northern ':'Southern ')+tier+' camp '+campCount[key],side,tier,source,...pos([x,y])});
}
export const PATHS=Object.values(LANES).map(points=>({points,width:5.4,kind:'lane'}));
if(ROUTES)PATHS.push(...ROUTES.trails.map(points=>({points,width:2.6,kind:'trail'})));
export function roadDistance(x,z,laneOnly=false){
  let best=Infinity;
  for(const path of PATHS){if(laneOnly&&path.kind!=='lane')continue;for(let i=1;i<path.points.length;i++)best=Math.min(best,segDist(x,z,path.points[i-1],path.points[i]));}
  return best;
}
export function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
export const OBSTACLES=[];
function obstacle(id,type,p,r,h,extra={}){
  const o={id,type,...p,r,h,y:heightAt(p.x,p.z),material:type==='tree'?'trunk':type==='panel'?'wood':'stone',...extra};
  OBSTACLES.push(o);return o;
}
for(const b of BUILDINGS)obstacle(b.id,'building',b,b.radius,b.type==='tower'?6.9:3.35,{type:'building',buildingId:b.id});
for(const [team,p] of CORE_CENTERS.entries())obstacle('core-'+team,'core',p,2.08,8,{team});
for(let i=0;i<ref.trees.length;i++){
  const p=pos(ref.trees[i]),random=rng(74218+i*919),r=.19+random()*.12,h=4.6+random()*3.7;
  obstacle('tree-'+i,'tree',p,r,h,{variant:random(),seed:i,registered:true});
}
for(const s of LANDMARKS){
  if(s.kind==='gate')for(const sign of [-1,1])obstacle(s.id+'-pillar-'+sign,'gate-post',{x:s.x+sign*3.15,z:s.z},.88,5.5);
}
// The retail walk grid includes the footprint of the rock shells. Their
// first-person mesh is reconstructed inside blocked cells, retaining the
// registered entrance and apron. The same rocks also intercept view rays.
for(const site of LANDMARKS.filter(s=>s.kind==='pit'||s.kind==='chasm')){
  const c=navCell(site.x,site.z),radius=site.kind==='pit'?8.8:10.2;
  const places=[];
  for(let j=c.j-15;j<=c.j+15;j++)for(let i=c.i-15;i<=c.i+15;i++){
    const p=gridGround(i,j),d=distance(site,p);
    if(d>radius||d<2.4||gridWalk(p.x,p.z))continue;
    let clearance=2.2;
    for(let k=0;k<16;k++){
      const a=k*Math.PI/8;
      for(let r=.34;r<clearance;r+=.28)if(gridWalk(p.x+r*Math.cos(a),p.z+r*Math.sin(a))){clearance=r-.2;break;}
    }
    const r=Math.max(.22,Math.min(clearance-.13,1.72));places.push({p,r,i,j,d});
  }
  const built=[];
  for(const {p,r,i,j,d} of places.sort((a,b)=>b.r-a.r)){
    if(built.some(b=>distance(p,b)<(r+b.r)*.80))continue;
    const n=Math.abs(Math.sin(i*4.23+j*7.15)),peak=site.kind==='pit'?2.2:1.55;
    const h=(peak+r*1.18)*(.74+n*.38)*(1-.25*d/radius);
    const o=obstacle(site.id+'-cliff-'+i+'-'+j,'cliff',p,r,h,{index:i+j,yaw:n*6.2,site:site.kind,registered:true});
    built.push(o);
  }
}
// One solid, splintering timber beside the centre crossing, with navigable sides.
obstacle('mid-planks','panel',{x:-12.1,z:4.1},.22,2.1,{halfX:1.45,halfZ:.16});
// An owned force field restricts enemy movement in the surveyed back passage.
export const DEFENDER_GATES=BASE_BLOCKERS.map(({team,yaw,origin})=>{
  const anchor=pos(origin),alongX=yaw%180===0,dx=alongX?1:0,dz=alongX?0:1;
  const at=n=>({x:anchor.x+dx*n,z:anchor.z+dz*n});
  function edge(sign){
    let n=0;
    while(n<7){const p=at(n*sign);if(!gridWalk(p.x,p.z))break;n+=.05;}
    return sign*(n+.12);
  }
  const lo=edge(-1),hi=edge(1),middle=at((lo+hi)/2),width=hi-lo;
  const lane=alongX?(team?'bottom':'top'):(team?'top':'bottom'),id='defender-gate-'+team+'-'+lane;
  const gate={id,team,lane,...anchor,sourceYaw:yaw,alongX,lo,hi,middle,width};
  obstacle(id,'defender-field',middle,.24,2.72,{team,halfX:alongX?width/2:.14,halfZ:alongX?.14:width/2});
  for(const [side,n] of [[0,lo-.25],[1,hi+.25]])
    obstacle(id+'-post-'+side,'defender-post',at(n),.27,2.82,{team});
  return gate;
});
export const BASE_FENCES=[];
for(const [name,nodes] of Object.entries(FENCE_NODES)){
  const team=+name.startsWith('dire'),alongX=(team===0)===name.endsWith('top');
  const used=new Set();
  for(const [i,point] of nodes.entries()){
    const p=pos(point),cell=navCell(p.x,p.z),key=cell.i+','+cell.j;
    if(used.has(key)||gridWalk(p.x,p.z))continue;used.add(key);
    const halfX=alongX?.40:.18,halfZ=alongX?.18:.40;
    BASE_FENCES.push(obstacle('fence-'+name+'-'+i,'fence',p,.41,1.92,{team,halfX,halfZ,alongX,sourceNode:i}));
  }
}
// The original grid includes impassable scenery that isn't present here.
// At both healing pools it leaves a broken ring of invisible walls on level
// ground. Restore the apron only at the basin's elevation. Actual trunks and
// other solid objects are still tested by canStand after this ground check.
for(const site of LANDMARKS)if(site.kind==='lotus'){
  const {i,j}=navCell(site.x,site.z),level=heightAt(site.x,site.z);
  for(let row=j-8;row<=j+8;row++)for(let col=i-8;col<=i+8;col++){
    const p=gridGround(col,row);
    if(distance(site,p)<5.8&&Math.abs(heightAt(p.x,p.z)-level)<.15)footNav[row*NAV.w+col]|=1;
  }
}

// A coarse grid can cut a square notch right across a continuous ramp.
// Bridge only short, walkable grades joining two existing paths. Check both
// sides of the step to avoid travelling along a knife-edge above a cliff.
// Read the original mask for both passes so repairs cannot extend each other.
function bridgeRampGaps(){
  const width=NAV.step/scale,half=width/2;
  const keepOut=[...DEFENDER_GATES.map(g=>({...g.middle,r:g.width/2+2})),
    ...LANDMARKS.filter(s=>s.kind==='pit'||s.kind==='chasm').map(s=>({...s,r:11}))];
  const base=footNav.slice();
  for(const [di,dj] of [[1,0],[0,1]]){
    const stride=di+dj*NAV.w;
    for(let j=1;j<NAV.h-4;j++)for(let i=1;i<NAV.w-4;i++){
      const k=j*NAV.w+i;
      if((base[k]&1)||!(base[k-stride]&1))continue;
      let n=1;
      while(n<4&&!(base[k+n*stride]&1))n++;
      if(n===4)continue;
      const start=gridGround(i-di,j-dj);
      if(keepOut.some(p=>(p.x-start.x)**2+(p.z-start.z)**2<=(p.r+width*(n+1))**2))continue;
      let valid=true,y=heightAt(start.x,start.z);
      for(let t=1;t<=(n+1)*2;t++){
        const x=start.x+di*t*half,z=start.z-dj*t*half,h=heightAt(x,z);
        const cross=heightAt(x+dj*half,z+di*half)-heightAt(x-dj*half,z-di*half);
        // Preserve narrow gaps between adjoining fortification segments.
        if(t%2===0&&t<=n*2&&BASE_FENCES.some(p=>(x-p.x)**2+(z-p.z)**2<width*width*1.01)){
          valid=false;break;
        }
        // A rise greater than the ground covered is too steep for this repair.
        if(Math.hypot((h-y)/half,cross/width)>1){valid=false;break;}
        y=h;
      }
      if(valid)for(let a=0;a<n;a++)footNav[k+a*stride]|=1;
    }
  }
}
bridgeRampGaps();
// Small spatial bins keep sight tests proportional to ray length.
const CELL=8,bins=new Map(),key=(x,z)=>x*128+z;
for(const o of OBSTACLES){
  const w=o.halfX??o.r,d=o.halfZ??o.r;
  for(let i=Math.floor((o.x-w)/CELL);i<=Math.floor((o.x+w)/CELL);i++)
    for(let j=Math.floor((o.z-d)/CELL);j<=Math.floor((o.z+d)/CELL);j++){
      const k=key(i,j);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(o);
    }
}
function standing(o,structures){return !o.buildingId||!structures||(structures.find(s=>s.id===o.buildingId)?.hp??1)>0;}
// The placed volume uses the same horizontal shapes, vertical bounds and live
// structure mask as bullet cover. Equal bottom/top denotes a sphere center.
export function overlapsSolidCover(x,z,bottom,top,radius,structures){
  for(let i=Math.floor((x-radius)/CELL);i<=Math.floor((x+radius)/CELL);i++){
    for(let j=Math.floor((z-radius)/CELL);j<=Math.floor((z+radius)/CELL);j++){
      for(const o of bins.get(key(i,j))??[]){
        if(o.type==='defender-field'||!standing(o,structures))continue;
        const dy=Math.max(o.y-.25-top,bottom-(o.y+o.h),0);
        if(dy>(bottom===top?radius:0))continue;
        const dx=Math.abs(x-o.x),dz=Math.abs(z-o.z);
        const gap=o.halfX===undefined?Math.max(0,Math.hypot(dx,dz)-o.r):
          Math.hypot(Math.max(0,dx-o.halfX),Math.max(0,dz-o.halfZ));
        if(gap*gap+dy*dy<=radius*radius)return true;
      }
    }
  }
  return false;
}
export function walkableGround(x,z,structures){
  return Math.abs(x)<=LIMIT&&Math.abs(z)<=LIMIT&&(gridWalk(x,z,footNav)||accessiblePad(x,z,structures));
}
const terrainEdge={type:'terrain'};
function blockingBody(x,z,r,structures,team){
  if(Math.abs(x)>LIMIT-r||Math.abs(z)>LIMIT-r||!walkableGround(x,z,structures))return terrainEdge;
  for(let i=Math.floor((x-r)/CELL);i<=Math.floor((x+r)/CELL);i++)
    for(let j=Math.floor((z-r)/CELL);j<=Math.floor((z+r)/CELL);j++)
      for(const o of bins.get(key(i,j))||[]){
        if(!standing(o,structures)||o.type==='defender-field'&&(team===undefined||team===o.team))continue;
        if(o.halfX!==undefined){if(Math.abs(x-o.x)<r+o.halfX&&Math.abs(z-o.z)<r+o.halfZ)return o;}
        else if((x-o.x)**2+(z-o.z)**2<(r+o.r)**2)return o;
      }
  return null;
}
export function canStand(x,z,r=.36,structures,team){
  return !blockingBody(x,z,r,structures,team);
}
// An axis-aligned approach used to stop dead even on the very edge of a
// trunk. Project the requested step onto the tangent plane of a round body.
// Keep the inward travel up to contact, then glide for the rest of the step.
// The plane lies wholly outside the circle, including between the endpoints.
export function glideCapsule(x,z,dx,dz,r,structures,team){
  const end=moveCapsule(x,z,dx,dz,r,structures,team);
  if((end.x===x+dx&&end.z===z+dz)||Math.hypot(dx,dz)>.2)return end;
  const body=blockingBody(x+dx,z+dz,r,structures,team);
  if(!body||body===terrainEdge||body.halfX!==undefined)return end;
  const ox=x-body.x,oz=z-body.z,dist=Math.hypot(ox,oz),gap=dist-r-body.r;
  if(gap<0)return end;
  const nx=ox/dist,nz=oz/dist,inward=-(dx*nx+dz*nz);
  if(inward<=gap)return end;
  const correction=inward-Math.max(0,gap-1e-8);
  const u=x+dx+nx*correction,v=z+dz+nz*correction;
  return canStand(u,v,r,structures,team)?{x:u,z:v}:end;
}
export function moveCapsule(x,z,dx,dz,r=.36,structures,team){
  // Slide each blocked axis, with substeps for larger client prediction deltas.
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/.48));
  for(let i=0;i<steps;i++){
    const u=clamp(x+dx/steps,-LIMIT+r,LIMIT-r),v=clamp(z+dz/steps,-LIMIT+r,LIMIT-r);
    if(canStand(u,z,r,structures,team))x=u;
    if(canStand(x,v,r,structures,team))z=v;
  }
  return {x,z};
}
function solidInterval(o,p,d){
  let lo=0,hi=Infinity;
  for(const [start,dir,min,max] of [[p.y,d.y,o.y-.25,o.y+o.h],...(o.halfX!==undefined?[[p.x,d.x,o.x-o.halfX,o.x+o.halfX],[p.z,d.z,o.z-o.halfZ,o.z+o.halfZ]]:[])]){
    if(Math.abs(dir)<1e-8){if(start<min||start>max)return Infinity;continue;}
    const t=(min-start)/dir,u=(max-start)/dir;lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
  }
  if(o.halfX===undefined){
    const x=p.x-o.x,z=p.z-o.z,a=d.x*d.x+d.z*d.z,b=x*d.x+z*d.z,c=x*x+z*z-o.r*o.r;
    if(a<1e-8){if(c>0)return Infinity;}else{
      const delta=b*b-a*c;if(delta<0)return Infinity;
      const h=Math.sqrt(delta);lo=Math.max(lo,(-b-h)/a);hi=Math.min(hi,(-b+h)/a);
    }
  }
  return hi>=lo?lo:Infinity;
}
export function rayCover(origin,dir,maxDist=300,structures,ignoredId){
  let best=null,limit=Math.min(maxDist,385),cx=Math.floor(origin.x/CELL),cz=Math.floor(origin.z/CELL);
  const sx=Math.sign(dir.x),sz=Math.sign(dir.z);
  const ddx=Math.abs(dir.x)>1e-9?CELL/Math.abs(dir.x):Infinity,ddz=Math.abs(dir.z)>1e-9?CELL/Math.abs(dir.z):Infinity;
  let tx=sx?((cx+(sx>0?1:0))*CELL-origin.x)/dir.x:Infinity;
  let tz=sz?((cz+(sz>0?1:0))*CELL-origin.z)/dir.z:Infinity;
  for(let t=0;t<=limit;){
    for(const o of bins.get(key(cx,cz))||[]){
      if(o.type==='defender-field'||o.id===ignoredId||!standing(o,structures))continue;
      const d=solidInterval(o,origin,dir);if(d<=limit){limit=d;best={distance:d,material:o.material,id:o.id,buildingId:o.buildingId};}
    }
    if(tx<tz){t=tx;tx+=ddx;cx+=sx;}else{t=tz;tz+=ddz;cz+=sz;}
  }
  // Terrain is a continuous height field; refine the first segment that crosses it.
  let prev=0;
  for(let t=0;prev<limit;){
    t=Math.min(limit,t+2.3);
    if(origin.y+dir.y*t<heightAt(origin.x+dir.x*t,origin.z+dir.z*t)){
      let a=prev,b=t;
      for(let n=0;n<6;n++){const m=(a+b)/2;if(origin.y+dir.y*m<heightAt(origin.x+dir.x*m,origin.z+dir.z*m))b=m;else a=m;}
      return {distance:b,material:'ground',id:'terrain'};
    }prev=t;
  }return best;
}
const pads=[...FOUNTAINS,...SOCKETS];
function accessiblePad(x,z,structures){
  for(const p of pads)if((x-p.x)**2+(z-p.z)**2<10)return true;
  for(const s of LANDMARKS)if((x-s.x)**2+(z-s.z)**2<(s.kind==='shop'?17:2.75))return true;
  if(structures)for(const b of structures)if(b.hp<=0&&(x-b.x)**2+(z-b.z)**2<6.25)return true;
  return false;
}
export function locationName(x,z){
  const p={x,z};
  for(const [t,s] of SOCKETS.entries())if(distance(s,p)<22)return t?'Dire citadel':'Radiant citadel';
  const nearest=LANDMARKS.reduce((a,b)=>distance(a,p)<distance(b,p)?a:b);if(distance(nearest,p)<8)return nearest.name;
  if(Math.abs(riverDistance(x,z))<8)return 'River crossing';
  for(const [lane,points] of Object.entries(LANES))if(points.some((q,i)=>i&&segDist(x,z,points[i-1],q)<5))return lane[0].toUpperCase()+lane.slice(1)+' lane';
  return z>x?'Radiant jungle':'Dire jungle';
}
export const WATER_HEIGHT=16/83;
export const WATER_REGION=ref.currents.slice(0,5).map(p=>p.nodes.map(q=>pos([q.x,q.y])));

export const TRAINING_ROUTES=ROUTES?.training;
export const TOUR_ROUTES=ROUTES?.tour;
