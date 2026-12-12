// Cosmetic only. The public tower is already gone, so no fragment writes
// depth, receives input, moves an actor or restores any part of the old cover.
import * as T from 'three';
import {BUILDINGS,heightAt} from '../game/map.js';
import {midTowerFaces} from './mid-tower.js';
import {innerFaces,innerTurn} from './inner-structures.js';
import {outerTurn} from './side-roads.js';

const sites=new Map(BUILDINGS.filter(b=>b.type==='tower').map(b=>[b.id,{...b,y:heightAt(b.x,b.z)}]));
const duration=1.05,range=38,limit=2,tau=2*Math.PI;
const clamp=x=>Math.min(1,Math.max(0,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
const light=new T.Vector3(-.49,.74,-.46);
const vertex=(x,y,z)=>new T.Vector3(x,y,z);
const size=new T.Vector3();
const designs=new Map();

// Split the actual upper carving along eight vertical seams. The dense lower
// courses give way immediately, leaving a few chunks along the outer rim.
// Cache local shapes only. No snapshot, camera or actor data enters a shape.
function fracture(site){
  const {team,tier,lane}=site,outer=tier===1,key=team+'-'+tier+'-'+(outer&&lane==='mid');
  if(designs.has(key))return designs.get(key);
  const pieces=[],stone=team?['#756369','#544852','#947774']:['#c8c4a3','#9d9880','#ebe1ba'];
  const glow=team?'#ff702a':'#29dac0',hot=team?'#ffe292':'#d1fff6';
  function piece(kind,i,a,centre){
    const axis=vertex(Math.sin(a),.19*Math.cos(i*2),-Math.cos(a)).normalize();
    const p={kind,i,a,axis,centre,points:[],colors:[]};pieces.push(p);return p;
  }
  function tri(p,a,b,c,tone,k=1){
    const col=new T.Color(tone).multiplyScalar(k);
    p.points.push(a,b,c);p.colors.push(col,col,col);
  }
  // Soft contact shade under the break and low, outward puffs of grit.
  // Feather the outer vertices directly in the same draw as the stones.
  function fan(p,rx,rz,ry,color){
    p.soft=true;
    const edge=a=>p.centre.clone().add(vertex(rx*Math.cos(a),ry*Math.sin(a),rz*Math.sin(a)));
    for(let j=0;j<12;j++)tri(p,p.centre.clone(),edge(j*tau/12),edge((j+1)*tau/12),color);
  }
  fan(piece('shade',0,0,vertex(0,.145,0)),1.62,1.62,0,'#191617');
  for(let i=0;i<18;i++){
    const a=i*2.39996,r=.94+.43*Math.cos(i*3.42);
    const p=piece('dust',i,a,vertex(r*Math.cos(a),.28,r*Math.sin(a)));
    fan(p,.75,0,.38,team?'#d19d74':'#e2c584');
    fan(p,.73,.68,0,team?'#cf9570':'#e4d3a1');
  }
  const crown=Array.from({length:8},(_,i)=>{
    const a=(i+.5)*tau/8;
    return piece('crown',i,a,vertex(.58*Math.cos(a),4.56,.58*Math.sin(a)));
  });
  const faces=outer?midTowerFaces(team,lane!=='mid'):innerFaces(site);
  for(const [a,b,c,col] of faces){
    if((a[1]+b[1]+c[1])/3<3.28)continue;
    const angle=Math.atan2(a[2]+b[2]+c[2],a[0]+b[0]+c[0]);
    const p=crown[Math.floor((angle+tau)%tau*8/tau)];
    const u=vertex(...a),v=vertex(...b),w=vertex(...c);
    const normal=v.clone().sub(u).cross(w.clone().sub(u)).normalize();
    tri(p,u,v,w,col,.40+.68*Math.max(0,normal.dot(light)));
  }
  for(let i=0;i<16;i++){
    const a=i*tau/8+(i>7?.32:0),h=i<8?2.64:1.19,r=i<8?.94:1.11;
    const polar=(q,d,y)=>vertex(d*Math.cos(a+q),y,d*Math.sin(a+q));
    const p=piece('slab',i,a,polar(0,r,h)),w=.18+.048*Math.sin(i*4),v=.22+.07*Math.sin(i*9);
    const a0=polar(-w,r+.12,h-v),a1=polar(w,r+.12,h-v*.8);
    const b0=polar(-w,r+.14,h+v*.85),b1=polar(w,r+.14,h+v);
    const c0=polar(-w*.6,r-.23,h+v*.8),c1=polar(w*.7,r-.23,h+v*.98);
    const base=polar(0,r-.18,h-v),tone=stone[i%3];
    tri(p,a0,a1,b1,tone);tri(p,a0,b1,b0,tone);
    tri(p,b0,b1,c1,stone[2]);tri(p,b0,c1,c0,stone[2]);
    tri(p,a0,b0,c0,tone,.59);tri(p,a0,c0,base,tone,.52);
    tri(p,a1,b1,c1,tone,.71);tri(p,a1,c1,base,tone,.67);
    tri(p,c0,c1,base,stone[1]);tri(p,a0,a1,base,stone[1],.57);
    if(i<8)tri(p,polar(-w,r+.148,h),polar(w,r+.148,h+.065),polar(w,r+.148,h-.05),glow,1.9);

    // Forked light in the broken plinth doubles as the still cue. Keep its
    // outline irregular so it cannot read as an active circular objective.
    if(i<8&&i!==5){
      const rim=piece('rim',i,a,vertex(0,.16,0)),y=.16,s=1.24+.26*Math.cos(i*1.83);
      const bend=.24*Math.cos(2.8*i),end=.15*Math.sin(3.6*i);
      const start=vertex(.09,y,-.08),elbow=polar(bend,.46*s,y),fork=polar(-bend,.71*s,y);
      const line=(u,v,w,h,col)=>{
        const dx=v.x-u.x,dz=v.z-u.z,d=Math.hypot(dx,dz);
        const edge=(p,k)=>vertex(p.x+k*dz/d,y,p.z-k*dx/d);
        const a=edge(u,w),b=edge(u,-w),c=edge(v,h),f=edge(v,-h);
        tri(rim,a,b,c,col);tri(rim,b,c,f,col);
      };
      line(start,elbow,.093,.044,glow);line(elbow,fork,.048,.029,glow);
      line(fork,polar(end,s,y),.034,.002,glow);
      line(start,elbow,.034,.009,hot);
      if(i%2===0)line(elbow,polar(bend+.23,.85*s,y),.023,.001,hot);
    }
  }
  for(let i=0;i<48;i++){
    const a=i*2.39996,r=.65+.28*Math.cos(4*i),h=2.25+2.05*(.5+.5*Math.sin(i*1.83));
    const p=piece('chip',i,a,vertex(r*Math.cos(a),h,r*Math.sin(a)));
    const v=.047+.058*(.5+.5*Math.sin(i*4.17)),glint=i%3===0;
    const point=(x,y,z)=>p.centre.clone().add(vertex(x*v,y*v,z*v));
    const a0=point(-1,0,0),b=point(.8,0,.6),c=point(.2,glint?2.8:1.1,0),d=point(.05,-.6,-.72);
    const col=glint?glow:stone[i%3],k=glint?2.4:1;
    tri(p,a0,b,c,col,k);tri(p,a0,c,d,glint?hot:col,k*.8);
    tri(p,b,c,d,col,k*.66);tri(p,a0,b,d,col,k*.46);
  }
  for(const p of pieces)for(const v of new Set(p.points))v.sub(p.centre);
  designs.set(key,pieces);
  return pieces;
}

// Simulated gravity is deliberately brisk. Stagger the courses and give each
// stone one small, damped rebound before its colour clears from the plinth.
function pose(piece,t,matrix,still){
  const {kind,i,a,centre}=piece;
  if(kind==='shade'){
    matrix.makeTranslation(centre.x,centre.y,centre.z);
    return still?.60:.72*(1-ease((t-.51)/.51));
  }
  if(kind==='rim'){
    matrix.makeTranslation(centre.x,centre.y,centre.z);
    return still?.82:.80*(1-ease((t-.47)/.57));
  }
  if(still)return 0;
  if(kind==='dust'){
    const age=t-.27-.19*(i%2)-.015*(i%4);
    if(age<0||age>.48)return 0;
    const spread=age*2,scale=.6+spread;
    matrix.makeRotationY(-a).scale(size.setScalar(scale))
      .setPosition(centre.x+spread*Math.cos(a),centre.y+.33*age,centre.z+spread*Math.sin(a));
    return .48*ease(age/.065)*(1-ease(age/.48));
  }
  const crown=kind==='crown',chip=kind==='chip';
  const age=Math.max(0,t-(crown?.025*(i%3):.011*(i%5)));
  const lift=crown?.23:chip?1.4+.73*Math.sin(i*3):.53;
  const gravity=crown?18.7:11.6,floor=chip?.22:.32;
  const impact=(lift+Math.sqrt(lift*lift+4*gravity*(centre.y-floor)))/(2*gravity);
  const bounce=Math.max(0,age-impact);
  const y=bounce?floor+Math.max(0,bounce*(1.6-gravity*bounce)):centre.y+age*(lift-gravity*age);
  const outward=(crown?1.46:chip?2.5+.79*Math.cos(i*4):1.39)*(Math.min(age,impact)+Math.min(bounce,.18)*.27);
  const x=centre.x+Math.cos(a)*outward,z=centre.z+Math.sin(a)*outward;
  const spin=(crown?1.13:chip?6.7:3.6)*(Math.min(age,impact)+Math.min(bounce,.19)*.42);
  const scale=crown?1-.47*ease(age/.49):1-.25*ease(age/.8);
  matrix.makeRotationAxis(piece.axis,spin).scale(size.setScalar(scale)).setPosition(x,y,z);
  if(crown)return .68*(1-ease((age-.19)/.48));
  return (chip?.91:.68)*(1-ease((age-impact-.035)/.27));
}

function makeSlot(scene,material){
  // One transparent draw, including hot edges. Reuse the same storage on the
  // next fall. Depth testing and fog still belong to the normal world pass.
  const capacity=1792*3,g=new T.BufferGeometry();
  const xyz=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  const rgba=new T.BufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  g.setAttribute('position',xyz);g.setAttribute('color',rgba);g.setDrawRange(0,0);
  g.boundingSphere=new T.Sphere(vertex(0,3,0),6);
  const mesh=new T.Mesh(g,material),matrix=new T.Matrix4(),point=new T.Vector3();
  mesh.name='Falling tower stone';mesh.visible=false;mesh.renderOrder=-1;scene.add(mesh);
  mesh.raycast=()=>{};
  return {mesh,until:0,draw(site,t,still,near){
    mesh.position.set(site.x,site.y,site.z);
    mesh.rotation.y=site.tier===1?outerTurn(site):innerTurn(site);
    let n=0;
    for(const p of fracture(site)){
      const alpha=pose(p,t,matrix,still)*(p.kind==='rim'||p.kind==='shade'?1:near);
      if(alpha<.015||n+p.points.length>capacity)continue;
      for(let i=0;i<p.points.length;i++){
        const v=point.copy(p.points[i]).applyMatrix4(matrix),c=p.colors[i];
        xyz.setXYZ(n,v.x,v.y,v.z);rgba.setXYZW(n++,c.r,c.g,c.b,p.soft&&i%3?0:alpha);
      }
    }
    for(const attr of [xyz,rgba]){
      attr.clearUpdateRanges();if(n)attr.addUpdateRange(0,n*attr.itemSize);attr.needsUpdate=true;
    }
    g.setDrawRange(0,n);mesh.visible=n>0;
  }};
}

export function createTowerFalls(scene,play){
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false});
  material.forceSinglePass=true;
  const slots=[makeSlot(scene,material)],standing=new Set();
  let match,epoch,owner,life,tick,time,stamp,lastEvent;
  function clear(){
    tick=undefined;lastEvent=-1;standing.clear();
    for(const s of slots){s.until=0;s.mesh.visible=false;}
  }
  function update(state,me,generation,now,reduced=false){
    if(!Number.isSafeInteger(generation)||!me||!(me.hp>0)||!state.matchId||state.observerId!==me.id||
      state.phase!=='live'||state.paused||state.result||me.flashUntil>state.time){clear();return;}
    if(match!==state.matchId||epoch!==generation||owner!==me.id||life!==me.deaths||
      state.tick<tick||state.time<time||state.time-time>.38||now-stamp>480)clear();
    match=state.matchId;epoch=generation;owner=me.id;life=me.deaths;stamp=now;
    if(state.tick!==tick){
      for(const e of state.events??[]){
        if(!Number.isSafeInteger(e.id)||e.id<=lastEvent)continue;
        lastEvent=e.id;
        if(e.type!=='structure_destroyed'||e.building!=='tower'||!(e.tick>tick&&e.tick<=state.tick)||
          !(e.t<=state.time&&state.time-e.t<=.30)||!standing.has(e.entity))continue;
        const site=sites.get(e.entity);
        if(!site||site.team!==e.defender||1-site.team!==e.team||site.tier!==e.tier||site.lane!==e.lane||
          !state.structures.some(b=>b.id===site.id&&b.hp===0)||Math.hypot(me.x-site.x,me.z-site.z)>=range)continue;
        let slot=slots.find(s=>s.until<=now);
        if(!slot&&slots.length<limit){slot=makeSlot(scene,material);slots.push(slot);}
        if(!slot)continue;
        const age=state.time-e.t;
        slot.site=site;slot.start=now-age*1000;slot.until=slot.start+duration*1000;slot.still=!!reduced;
        play?.(site,age,slot.still);
      }
      standing.clear();
      for(const b of state.structures)if(b.hp>0&&sites.has(b.id))standing.add(b.id);
      tick=state.tick;time=state.time;
    }
    for(const s of slots){
      if(s.until<=now){s.mesh.visible=false;continue;}
      s.still||=!!reduced;
      const d=Math.hypot(me.x-s.site.x,me.z-s.site.z);
      s.draw(s.site,(now-s.start)/1000,s.still,ease((d-1.9)/2.7));
    }
  }
  // Build each shared carving while the other scene surfaces are warming.
  async function prepare(tasks){
    for(const site of sites.values()){
      const before=designs.size;
      fracture(site);
      if(designs.size!==before)await tasks.checkpoint();
    }
  }
  return {update,clear,prepare,dispose(){
    clear();for(const {mesh} of slots){scene.remove(mesh);mesh.geometry.dispose();}
    material.dispose();
  }};
}
