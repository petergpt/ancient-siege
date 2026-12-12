// Private lesson fixtures. Match modes never execute these arrangements.
import * as world from './map.js';
import {LANES,LANDMARKS,SOCKETS,FOUNTAINS,heightAt,laneAt} from './map.js';
import {WEAPONS} from './combat.js';
import {walkable,roadRoute} from './bot-routes.js';
import {SIEGE_RULES} from './siege.js';

const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function place(p,at,face){
  p.x=at.x;p.z=at.z;p.y=heightAt(p.x,p.z);p.lift=p.vx=p.vz=p.vy=0;
  if(face){p.yaw=Math.atan2(face.x-p.x,p.z-face.z);p.pitch=0;}
}
function equipRifle(p){
  p.primary={id:'rifle',mag:24,reserve:96,groundTime:20};p.weapon='rifle';p.slot='primary';p.drawUntil=-1;
}
function arrange(p,position,face){place(p,position,face);p.hp=100;p.protectionUntil=-999;}
function transferToSocket(g,f,p,socket,title,text,step){
  // Both registered sockets have walkable ground here, inside the 1.5m interaction radius.
  arrange(p,{x:socket.x+.25,z:socket.z},socket);
  setLesson(g,step,6,title,text,socketPoint(socket));
  confirmTransfer(g,f,p);
}
function confirmTransfer(g,f,p){
  g.lesson.transferTick=g.tick;
  f.transferSeq=p.input.seq;
  neutralizeTransfer(g,f,p);
}
function neutralizeTransfer(g,f,p){
  if(f.transferSeq===undefined)return;
  const input=p.input;
  // Commands already in flight can contain the previous stage's held W. A fresh neutral
  // command acknowledges arrival; subsequent movement uses the normal competitive physics.
  if(input.seq!==f.transferSeq && !input.mx && !input.mz && !input.jump){delete f.transferSeq;return;}
  f.transferSeq=input.seq;
  p.input=g.inputs[p.id]={...input,mx:0,mz:0,jump:false,yaw:p.yaw,pitch:p.pitch};
}
function setLesson(g,step,total,title,text,goal=null){
  g.lesson={step,total,title,text,goal};g.emit('lesson',{step,title});
}
function guideRoute(f,path){
  f.guidance=path?.slice(1)??[];
  return f.guidance[0];
}
function advanceGuide(g,f,p){
  // Accept a normal walking line around bends when the next leg is clear.
  // The final landmark keeps its own completion radius.
  while(f.guidance?.length>1){
    const [turn,next]=f.guidance,d=dist(p,turn);
    if(d>.35 && (d>2.6 || !walkable(p,next,g.structures) || !walkable(p,turn,g.structures)))break;
    f.guidance.shift();
  }
  if(!f.guidance?.length)return;
  const goal=f.guidance[0];
  if(f.mode==='tour' && g.time>=(f.guideProbe?.at??-Infinity)){
    const prior=f.guideProbe;
    f.guideProbe={x:p.x,z:p.z,at:g.time+.7,goal};
    // A player can approach a legal route corner from the other side of a tower.
    // Offer a reachable turn when forward input has stopped making progress.
    if(prior?.goal===goal && dist(p,prior)<.12 && Math.hypot(p.input?.mx||0,p.input?.mz||0)>.4 && !walkable(p,goal,g.structures)){
      const detour=roadRoute(p,goal,g.structures);
      if(detour.length>1 && detour.every((v,i)=>walkable(i?detour[i-1]:p,v,g.structures)))
        f.guidance.unshift(...detour.slice(0,-1).map(socketPoint));
    }
  }
  g.lesson.goal=socketPoint(f.guidance[0]);
}
function routeFor(p){return p.team?[...LANES.mid].reverse():LANES.mid;}
function beginRotation(g,f,p,line){
  const pit=LANDMARKS.find(v=>v.kind==='pit');
  const tower=g.structures.find(b=>b.team===p.team&&b.lane==='mid'&&b.tier===1);
  const goal=guideRoute(f,world.TRAINING_ROUTES?.[p.team])??pit;
  arrange(p,laneAt(line,100),goal);
  // Present both exits from the junction before handing the view back.
  const turn=Math.atan2(tower.x-p.x,p.z-tower.z)-p.yaw;
  p.yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))/2;
  p.input=g.inputs[p.id]={...p.input,yaw:p.yaw,pitch:0};
  f.pit=pit;f.tower=tower;f.readingAt=socketPoint(p);
  setLesson(g,6,6,'Call the rotation','Follow the route to the upper pit to join Roshan, or return to your mid outer tower to defend the lane.',socketPoint(goal));
  g.lesson.transferTick=g.tick;
}
function retryLesson(g,f,p,line){
  equipRifle(p);
  if(f.stage===0)arrange(p,laneAt(line,69,1.25),g.lesson.goal);
  if(f.stage===1){
    arrange(p,laneAt(line,81),g.lesson.goal);
    arrange(g.players.find(q=>q.id===f.target),g.lesson.goal,p);
  }
  if(f.stage===2)escortDrill(g,f,p);
  if(f.stage===3||f.stage===4){
    const socket=g.sockets[f.stage===3?1-p.team:p.team];
    transferToSocket(g,f,p,socket,g.lesson.title,g.lesson.text,g.lesson.step);return;
  }
  if(f.stage===5)beginRotation(g,f,p,line);
  confirmTransfer(g,f,p);
}
function setup(g,p,mode){
  const line=routeFor(p);
  g.phase='live';g.time=0;
  const fixture=g._practice={stage:0,serial:0,clock:0,mode};
  if(mode==='range'){
    const at=laneAt(line,75),t=laneAt(line,92);
    arrange(p,at,t);equipRifle(p);
    const targets=g.players.filter(q=>q.team!==p.team).slice(0,3);
    targets.forEach((q,i)=>{arrange(q,laneAt(line,89+i*3,(i-1)*2),at);q.name=['Near target','Center target','Far target'][i];});
    fixture.targets=targets.map(q=>q.id);g.range={hits:0,kills:0,shots:0};
    setLesson(g,1,1,'Mid-ramp firing range','Fire controlled bursts at the three operators. Reload between drills. Open Buy to change weapons.',t);
  }else if(mode==='tour'){
    // The first tour marker must be visible to a real client before it is reached.
    // Place it a few legal footsteps into the courtyard from this particular seat.
    const exitYaw=Math.atan2(line[0].x-p.x,p.z-line[0].z);
    let courtyard={x:p.x,z:p.z};
    for(const offset of [0,.7,-.7,1.4,-1.4,2.1,-2.1,Math.PI]){
      const yaw=exitYaw+offset;
      const trial=world.moveCapsule(p.x,p.z,3*Math.sin(yaw),-3*Math.cos(yaw),.34,g.structures,p.team);
      if(dist(p,trial)>dist(p,courtyard))courtyard=trial;
      if(dist(p,courtyard)>2.8)break;
    }
    fixture.route=[courtyard,laneAt(line,65),LANDMARKS.find(s=>s.id==='rune-top'),LANDMARKS.find(s=>s.id==='pit-top'),LANDMARKS.find(s=>s.id==='gate-top'),SOCKETS[1-p.team]];
    fixture.labels=['Fountain courtyard','Mid outer tower','Upper rune','Upper river pit','North rim gate','Opposing Ancient'];
    setLesson(g,1,6,fixture.labels[0],'Walk to the courtyard marker to begin your tour. Open the tactical map to see the route.',fixture.route[0]);
  }else{
    const start=laneAt(line,69,1.25),goal=laneAt(line,81);
    arrange(p,start,goal);equipRifle(p);
    setLesson(g,1,6,'Cross the mid ramp','Move down the lane to the marked firing position.',goal);
  }
}
function escortDrill(g,f,p){
  const line=world.LANE_PATHS?.[p.team]?.mid??routeFor(p);
  const tower=g.structures.find(b=>b.team!==p.team&&b.lane==='mid'&&b.tier===1);
  if(tower.hp<=0)tower.hp=tower.maxHp;
  const route=g.siegeRoutes[p.team].mid;
  let nearest=Infinity,progress=0;
  for(let i=0;i<route.length;i+=.5){
    const error=dist(laneAt(line,i),tower);
    if(error<nearest){nearest=error;progress=i;}
  }
  // The exercise teaches waiting behind the wave. Mark the last safe
  // stretch of road, outside bolt range even with a little stopping drift.
  const start=Math.max(0,progress-29),goal=laneAt(line,Math.max(start+2,progress-SIEGE_RULES.towerRange-2.5));
  arrange(p,laneAt(line,start,-1.4),tower);
  const target=g.players.find(q=>q.id===f.target);
  if(target?.hp>0)place(target,FOUNTAINS[target.team],tower);
  f.escortStart=start;
  stageWave(g,f,p,line);
  const walker=g.players.find(q=>q.team!==p.team&&q.id!==f.target);
  const mark=laneAt(line,start+8,2),end=laneAt(line,start+14,2);
  arrange(walker,mark,end);f.walker=walker;f.walkEnd=g.time+1.6;f.footsteps=0;f.threat=tower;
  setLesson(g,3,6,'Escort the wave','Follow the creeps to the tower. Listen for the operator moving behind them. The tower shield opens when the wave arrives.',goal);
}
function stageWave(g,f,p,line){
  const wave=g.creeps.filter(c=>c.team===p.team&&c.lane==='mid'&&c.hp>0).sort((a,b)=>b.wave-a.wave).slice(0,4);
  // A slow first shot can arrive after the original mid wave has fallen.
  // Advance a real practice horn in that case, as in the final exercise.
  if(wave.length<3){
    g.nextWave=Math.min(g.nextWave,g.time);f.nextEscort=g.time+.1;return;
  }
  f.nextEscort=g.time+9;
  for(const [i,c] of wave.entries()){
    c.progress=f.escortStart+3+i*.6;
    const spot=laneAt(line,c.progress,-c.offset);
    Object.assign(c,spot,{y:heightAt(spot.x,spot.z),targetId:null,watchX:spot.x,watchZ:spot.z,watchTime:g.time});
  }
}
function escortArrived(g,f,p,events){
  if(g.time>=f.nextEscort&&!f.threat.shieldOpen)stageWave(g,f,p,world.LANE_PATHS?.[p.team]?.mid??routeFor(p));
  const walker=f.walker;
  walker.input={seq:(walker.input.seq??0)+1,yaw:walker.yaw,pitch:0,mz:g.time<f.walkEnd ? .7 : 0};
  f.footsteps+=events.filter(e=>e.type==='step'&&e.actor===walker.id).length;
  if(g.time>=f.walkEnd&&dist(walker,FOUNTAINS[walker.team])>12)arrange(walker,FOUNTAINS[walker.team],f.threat);
  if(!f.threat.shieldOpen || (dist(p,g.lesson.goal)>2.7 && dist(p,f.threat)>SIEGE_RULES.towerRange))return false;
  const escorts=g.creeps.filter(c=>c.team===p.team&&c.lane==='mid'&&c.hp>0&&dist(c,f.threat)<=16);
  if(!escorts.length)return false;
  g.emit('training_escort',{actor:p.id,tower:f.threat.id,creeps:escorts.length,operator:walker.id,footsteps:f.footsteps});
  return true;
}
// Stage the last choice with existing operators, living lane creeps and the real
// tower and Roshan. After placement their attacks, projectiles and rewards all
// use the shared damage rules. No competitive mode reaches this fixture.
function nearby(g,target,radius,bearing){
  for(let n=0;n<32;n++){
    const a=bearing+(n%2?1:-1)*Math.ceil(n/2)*Math.PI/16;
    const x=target.x+Math.sin(a)*radius,z=target.z+Math.cos(a)*radius;
    if(!world.canStand(x,z,.4,g.structures))continue;
    const dx=target.x-x,dy=(target.y??heightAt(target.x,target.z))+1-heightAt(x,z)-1.4,dz=target.z-z;
    const length=Math.hypot(dx,dy,dz);
    const hit=world.rayCover({x,y:heightAt(x,z)+1.4,z},{x:dx/length,y:dy/length,z:dz/length},length,g.structures);
    if(!hit||hit.buildingId===target.id)return {x,z};
  }
  return {x:target.x,z:target.z+radius};
}
function prepareConclusion(g,f,p,boss){
  if(f.pendingChoice!==undefined)boss=f.pendingChoice;
  const attackers=g.creeps.filter(c=>c.lane==='mid'&&c.team!==p.team&&c.hp>0).sort((a,b)=>b.wave-a.wave).slice(0,4);
  if(attackers.length<3){
    // A nearly cleared wave cannot demonstrate the cost of leaving a tower.
    // Advance the private drill's next horn and use a real incoming wave.
    f.pendingChoice=boss;g.nextWave=Math.min(g.nextWave,g.time);return;
  }
  f.stage=6;f.choice=boss?'pit':'tower';f.choseAt=g.time;
  const tower=f.tower,ray=Math.atan2(p.x-tower.x,p.z-tower.z);
  f.attackers=attackers;
  tower.hp=boss?8:120;
  for(const [i,c] of attackers.entries()){
    const at=nearby(g,tower,(tower.radius??1.4)+.7+i*.11,ray+i*.62);
    Object.assign(c,at,{y:heightAt(at.x,at.z),watchTime:g.time,nextShot:g.time+1.5,targetId:tower.id});
    if(!boss)c.hp=Math.min(c.hp,24);
  }
  f.support=g.players.find(q=>q.team===p.team&&q.id!==p.id);
  const site=boss?g.field.find(e=>e.type==='roshan'&&e.kind==='boss'):tower;
  if(boss&&site)site.hp=Math.min(site.hp,90);
  const subject=site??f.pit;
  arrange(f.support,nearby(g,subject,5.5,ray+2.5),subject);equipRifle(f.support);
  f.boss=site;
  g.emit('training_choice',{actor:p.id,choice:f.choice,tower:tower.id});
  setLesson(g,6,6,boss?'Finish Roshan':'Clear the mid wave',boss?'Your squad has wounded Roshan. Fire into him before the wave takes your outer tower.':'The outer tower is under fire. Shoot the creeps alongside your teammate.',socketPoint(boss?subject:attackers[0]??tower));
}
function finishConclusion(g,f,p){
  const pit=f.choice==='pit',tower=f.tower,support=f.support;
  const target=pit?f.boss:f.attackers.find(c=>c.hp>0);
  const fire=!!target&&target.hp>0&&g.time>f.choseAt+2.5;
  if(fire){
    const yaw=Math.atan2(target.x-support.x,support.z-target.z);
    const pitch=Math.atan2(target.y+(pit?1.8:.7)-support.y-1.62,dist(target,support));
    support.input={seq:(support.input.seq??0)+1,yaw,pitch,fire:true,reload:support.primary.mag===0};
  }else support.input={seq:support.input.seq,yaw:support.yaw,pitch:support.pitch};
  const bossAlive=g.field.some(e=>e.id==='roshan'&&e.hp>0);
  const resolved=pit ? !bossAlive&&tower.hp<=0 : f.attackers.every(c=>c.hp<=0)||tower.hp<=0;
  // A trainee may clear the attackers early, kill Roshan before reaching the
  // marker, or choose to keep watching. End on the actual state of both sites.
  if(!resolved&&g.time<f.choseAt+18)return;
  if(!f.observedAt){
    f.observedAt=g.time;
    const marker=tower.hp>0?'Mid tower held':'Mid tower lost';
    const aegisHeld=g.players.some(q=>q.aegisUntil>g.time),aegisOnGround=g.field.some(e=>e.type==='aegis');
    const pitResult=bossAlive?'Roshan remains contested':aegisHeld?'A teammate holds the Aegis':aegisOnGround?'Roshan fell and dropped the Aegis':'Roshan fell';
    const laneResult=tower.hp>0?'Your mid outer tower survived with '+Math.ceil(tower.hp)+' health.':'The attacking wave destroyed your mid outer tower.';
    const detail=pitResult+'. '+laneResult;
    f.resultReason='Training complete · '+marker+'. '+pitResult+'.';
    const at=nearby(g,tower,8,Math.atan2(p.x-tower.x,p.z-tower.z));
    arrange(p,at,tower);
    p.input={...p.input,yaw:p.yaw,pitch:0,mx:0,mz:0,fire:false};
    g.emit('training_consequence',{actor:p.id,choice:f.choice,tower:tower.id,towerHp:tower.hp,bossAlive,aegis:aegisHeld||aegisOnGround});
    setLesson(g,6,6,marker,detail,socketPoint(tower));
  }else if(g.time>=f.observedAt+4){
    g.end({winner:null,reason:f.resultReason});
  }
}
export function isDrill(g){return ['range','training','tour'].includes(g.options.mode);}
export function tickPractice(g){
  if(!isDrill(g))return;
  const p=g.players.find(q=>!q.bot);if(!p)return;
  if(!g._practice)setup(g,p,g.options.mode);
  const f=g._practice,line=routeFor(p);
  const events=g.events.filter(e=>e.id>f.serial);
  f.serial=g.events.at(-1)?.id??0;
  if(f.mode==='range'){
    const gun=p[p.slot];if(gun)gun.reserve=WEAPONS[gun.id].reserve;
    if(p.hp<=0){arrange(p,laneAt(line,75),laneAt(line,92));equipRifle(p);}
    for(const [i,id] of f.targets.entries()){
      const q=g.players.find(q=>q.id===id);
      if(q.hp<=0 && q.respawnAt>g.time+1.5)q.respawnAt=g.time+1.5;
      if(dist(q,FOUNTAINS[q.team])<9)arrange(q,laneAt(line,89+i*3,(i-1)*2),p);
    }
    for(const e of events){
      if(e.actor!==p.id)continue;
      if(e.type==='shot')g.range.shots++;
      if(e.type==='hit')g.range.hits++;
      if(e.type==='elimination')g.range.kills++;
    }
    return;
  }
  if(f.mode==='tour'){
    if(dist(p,f.route[f.stage])<(f.stage===0?.8:5)){
      if(++f.stage===f.route.length){g.end({winner:null,reason:'Map tour complete'});return;}
      const goal=guideRoute(f,world.TOUR_ROUTES?.[p.team]?.[f.stage])??f.route[f.stage];
      setLesson(g,f.stage+1,6,f.labels[f.stage],'Follow the route markers. Open the tactical map to trace the route.',goal);
    }
    advanceGuide(g,f,p);return;
  }
  neutralizeTransfer(g,f,p);
  if(f.stage===4){
    // No fuse is displayed in this exercise. Leave time for a full attempt
    // while reading, without shortening the real five-second disarm.
    const site=g.sockets[p.team];
    if(site.armedAt!==null&&!site.channel&&site.fuseEnd-g.time<SIEGE_RULES.defuse+1){
      site.armedAt=g.time;site.fuseEnd=g.time+SIEGE_RULES.fuse;
    }
  }
  if(f.stage<6){
    // Preserve the actual death and respawn, then resume the current step
    // with the training rifle instead of a long trip from the fountain.
    if(p.hp<=0){f.retry=true;return;}
    if(f.retry){delete f.retry;retryLesson(g,f,p,line);return;}
  }
  if(f.stage===5&&f.readingAt){
    // At the fork the two directions need time to read. Let the mid waves
    // keep fighting each other until the trainee steps off or opens fire.
    if(dist(p,f.readingAt)>2||p.input.fire)delete f.readingAt;
    else for(const c of g.creeps)if(c.lane==='mid'&&c.team!==p.team&&dist(p,c)<12){
      if(c.targetId===p.id)c.targetId=null;
      c.ignoreOperatorUntil=Math.max(c.ignoreOperatorUntil??0,g.time+.25);
    }
  }
  if(f.stage===3){
    // The trainee can leave the socket and return for another four-second attempt.
    const enemy=g.sockets[1-p.team];enemy.graceEnd=Math.max(enemy.graceEnd,g.time+1);
  }
  if(f.stage===0 && dist(p,g.lesson.goal)<3){
    f.stage++;const target=g.players.find(q=>q.team!==p.team);
    arrange(target,laneAt(line,99),p);f.target=target.id;
    setLesson(g,2,6,'Stop and fire','Release movement. Fire a controlled burst into the opposing operator.',{x:target.x,z:target.z});
  }else if(f.stage===1 && events.some(e=>e.actor===p.id&&(e.type==='hit'||e.type==='elimination'))){
    f.stage++;escortDrill(g,f,p);
  }else if(f.stage===2 && escortArrived(g,f,p,events)){
    const socket=g.sockets[1-p.team];
    for(const b of g.structures)if(b.team===socket.team&&(b.lane==='mid'||b.tier===4))b.hp=0;
    socket.graceEnd=g.time+120;
    f.stage++;
    transferToSocket(g,f,p,socket,'Plant at the Ancient','The practice breach is open. Hold Interact at the socket until the four-second plant completes.',4);
  }else if(f.stage===3 && g.sockets[1-p.team].armedAt!==null){
    const enemy=g.sockets[1-p.team];enemy.armedAt=enemy.fuseEnd=null;
    const socket=g.sockets[p.team];socket.armedAt=g.time;socket.fuseEnd=g.time+SIEGE_RULES.fuse;
    f.stage++;
    transferToSocket(g,f,p,socket,'Disarm the charge','Your Ancient is armed. Hold Interact for five uninterrupted seconds.',5);
  }else if(f.stage===4 && events.some(e=>e.type==='defused')){
    f.stage++;
    g._field.roshanAt=g.time;
    beginRotation(g,f,p,line);
  }else if(f.stage===5 && (f.pendingChoice!==undefined||dist(p,f.pit)<7||dist(p,f.tower)<7)){
    prepareConclusion(g,f,p,dist(p,f.pit)<7);
  }else if(f.stage===5)advanceGuide(g,f,p);
  else if(f.stage===6)finishConclusion(g,f,p);
}
const socketPoint=s=>({x:s.x,z:s.z});
