import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,stepGame} from '../game/core.js';
import {tickBots,BOT_DIFFICULTIES} from '../game/bots.js';
import {tickCombat,WEAPONS,primaryTradeValue,visibleEntity} from '../game/combat.js';
import {heightAt} from '../game/map.js';
import {walkable} from '../game/bot-routes.js';
import {burstBreak,duelFootwork,planDuelMove,quickDraw,waitForFieldAid} from '../game/bot-gunfight.js';
import {tickField} from '../game/field.js';
import {AID} from '../game/field-aid.js';

const dt=1/64,skill=BOT_DIFFICULTIES.regular;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function place(p,x,z,yaw){
  Object.assign(p,{x,z,y:heightAt(x,z),yaw,hp:100,grounded:true,protectionUntil:0,toolReadyAt:999,
    slot:'primary',weapon:'rifle',primary:{id:'rifle',mag:24,reserve:96},utility:[]});
}
function match(variant='ancient-assault',seat=2){
  const g=createGame({mode:'practice',variant,difficulty:'regular',seed:5});
  stepGame(g,dt);
  Object.assign(g,{phase:'live',time:40,tick:2560,nextWave:999,combatPulse:1});
  for(const a of g.players)Object.assign(a,{hp:0,bot:false,respawnAt:1000});
  const p=g.players[seat],q=g.players[5];
  place(p,-4,4,Math.PI/4);place(q,7,-7,-Math.PI*.75);
  p.bot=true;
  function advance(ticks=1){
    for(let i=0;i<ticks;i++){
      g.tick++;g.time+=dt;
      tickBots(g,dt);tickCombat(g,dt,false);
    }
  }
  return {g,p,q,advance};
}

test('an exposed empty rifle gives way to an ordinary pistol draw, then a full rifle reload',()=>{
  for(const mode of ['ancient-assault','tower-race']){
    const {g,p,q,advance}=match(mode);
    assert(visibleEntity(g,p,q));
    p.primary.mag=0;
    advance(19);
    assert.equal(p.slot,'primary');
    assert(p.reloadUntil>g.time);
    advance(4);
    assert.equal(p.slot,'sidearm');
    assert.equal(p.sidearm.mag,WEAPONS.pistol.mag);
    assert(p.drawUntil>g.time);
    advance(25);
    assert(p.sidearm.mag<WEAPONS.pistol.mag);
    assert(!p.primary.mag);
    assert.equal(p.reloadUntil,0);
    q.hp=0;
    advance(64*5);
    assert.equal(p.slot,'primary');
    assert.equal(p.primary.mag,WEAPONS.rifle.mag);
    assert.equal(p.primary.reserve,96-WEAPONS.rifle.mag);
  }
});

test('an Assault Scout follows one close marksman shot with a pistol, preserving cooldown and breaking off in smoke',()=>{
  const {g,p,q,advance}=match('ancient-assault',0);
  p.primary={id:'marksman',mag:5,reserve:25};p.weapon='marksman';
  const events=[],emit=g.emit.bind(g);
  g.emit=(kind,data,...rest)=>{
    if(data?.actor===p.id && (kind==='shot'||kind==='equip'))events.push([kind,data.weapon,g.time]);
    return emit(kind,data,...rest);
  };
  advance(26);
  assert.equal(p.primary.mag,4);
  assert.equal(p.slot,'sidearm');
  assert(p.drawUntil>g.time);
  assert.deepEqual(events.map(e=>e.slice(0,2)),[['shot','marksman'],['equip','pistol']]);
  advance(44);
  assert.equal(events[2][1],'pistol');
  assert(events[2][2]-events[0][2]>=60/WEAPONS.marksman.rpm);
  const fired=p.shotSerial;
  g.effects.push({id:'cloud',kind:'smoke',x:(p.x+q.x)/2,z:(p.z+q.z)/2,y:(p.y+q.y)/2+1.3,
    radius:4,burst:true,resting:true,starts:g.time-2,burstAt:g.time-1,ends:g.time+5});
  assert(!visibleEntity(g,p,q));
  advance(18);
  assert.equal(p.slot,'sidearm');
  advance(70);
  assert.equal(p.slot,'primary');
  assert.equal(p.shotSerial,fired);
  assert.deepEqual(events.filter(e=>e[0]==='equip').map(e=>e[1]),['pistol','marksman']);
});

test('the marksman follow-up requires a recent shot at close range and leaves other modes and reloads alone',()=>{
  const {g,p,q}=match();
  p.primary={id:'marksman',mag:4,reserve:25};p.weapon='marksman';
  p.lastFired=g.time-.1;p.nextFire=g.time+.6;
  const m={targetSince:g.time-1};
  const tryDraw=(changes={},options=g.options,range=20)=>
    quickDraw({...g,options},{...p,...changes},{...m},{...q,x:p.x+range,z:p.z},skill,{});
  assert(!tryDraw({lastFired:g.time-1}));
  assert(!tryDraw({nextFire:g.time+.2}));
  assert(!tryDraw({reloadUntil:g.time+1}));
  assert(!tryDraw({drawUntil:g.time+.1}));
  assert(!tryDraw({sidearm:{mag:2}}));
  assert(!tryDraw({},{mode:'practice',variant:'tower-race'}));
  assert(!tryDraw({},{mode:'duel',variant:'regular'}));
  assert(!tryDraw({},g.options,25));
  assert(tryDraw({},g.options,24));
  const input={};
  assert(quickDraw(g,p,m,q,skill,input));
  assert.equal(input.slot,'sidearm');
  p.slot='sidearm';p.weapon='pistol';
  const view=range=>quickDraw(g,p,m,{...q,x:p.x+range,z:p.z},skill,{});
  for(let i=0;i<4;i++){g.time+=.5;assert(view(26));}
  g.time+=.5;assert(view(32));
  g.time+=.25;assert(!view(32));
});

test('a real smoke cloud revokes a cached shot between decisions and reacquisition costs another reaction',()=>{
  const {g,p,q,advance}=match();
  advance(20);
  assert.equal(p.primary.mag,24);
  g.effects.push({id:'cloud',kind:'smoke',x:(p.x+q.x)/2,z:(p.z+q.z)/2,y:(p.y+q.y)/2+1.3,
    radius:4,burst:true,resting:true,starts:g.time-2,burstAt:g.time-1,ends:g.time+5});
  assert(!visibleEntity(g,p,q));
  advance(4);
  assert.equal(p.primary.mag,24);
  assert(!p.input.fire);
  g.effects=[];
  assert(visibleEntity(g,p,q));
  advance(18);
  assert.equal(p.primary.mag,24);
  advance(25);
  assert(p.primary.mag<24);
});

test('rifle bursts reset between volleys and long range movement happens during the break',()=>{
  const p={weapon:'rifle',slot:'primary',role:'warden',burst:3,lastFired:10,drawUntil:0,reloadUntil:0};
  const m={phase:0,targetSince:9};
  assert(burstBreak(p,25,10.2,skill));
  assert(!burstBreak(p,9,10.2,skill));
  assert(!burstBreak(p,25,10.5,skill));
  const rest={},plant={};
  duelFootwork(p,m,25,10.2,true,rest);
  duelFootwork(p,m,25,10.5,false,plant);
  assert(rest.mx&&!rest.scope);
  assert(!plant.mx&&plant.scope&&plant.crouch);
  assert(!burstBreak({...p,weapon:'marksman'},25,10.2,skill));
});

test('a wounded operator selects reachable hard cover, with no new movement during a channel or flash',()=>{
  const {g,p,q}=match();
  place(p,-17,-13,0);place(q,0,0,0);
  p.hp=25;p.lastOperatorDamage=g.time-.2;
  const decide=()=>planDuelMove(g,p,{activity:'escort',seat:2,targetSince:g.time-1},q,skill);
  assert(visibleEntity(g,q,p));
  const move=decide();
  assert(move?.hidden);
  assert(walkable(p,move.goal,g.structures,p.team));
  assert(!visibleEntity(g,q,{...p,...move.goal,y:heightAt(move.goal.x,move.goal.z)}));
  p.flashUntil=g.time+1;
  assert.equal(decide(),null);
  p.flashUntil=0;p.siegeChannel={until:g.time+1};
  assert.equal(decide(),null);
});

test('a healthy escort can press a visible reload but respects a call, a lost target and a fresh sighting',()=>{
  const {g,p,q}=match();
  q.reloadUntil=g.time+2;
  const decide=(extra={})=>planDuelMove(g,p,{activity:'escort',seat:2,targetSince:g.time-1,...extra},q,skill);
  assert.equal(decide(),null,'never cross the hostile Mid tower perimeter to chase a reload');
  place(p,-9,9,Math.PI/4);place(q,0,0,-Math.PI*.75);
  const move=decide();
  assert(move?.press);
  assert(distance(q,move.goal)<distance(q,p));
  assert.equal(decide({squad:{caller:g.players[1]}}),null);
  assert.equal(decide({targetSince:g.time}),null);
  assert.equal(planDuelMove(g,p,{activity:'escort',seat:2,duelMove:move},null,skill),null);
  q.reloadUntil=0;
  assert.equal(decide(),null);
});

function returnToShop(funds){
  const {g,p,q,advance}=match();
  p.hp=q.hp=0;
  const scout=g.players[0];
  Object.assign(scout,{deaths:1,credits:funds,utility:[],bot:true,hp:100});
  return {g,scout,advance};
}

test('the first well-funded Assault return pays the real armory trade and never churns at the fountain',()=>{
  const {g,scout,advance}=returnToShop(5000);
  assert.equal(primaryTradeValue(g,scout),1920);
  advance();
  const bill=g.events.at(-1);
  assert.equal(bill.type,'purchase');
  assert.deepEqual(bill.items,['marksman','orb']);
  assert.equal(bill.trade,1920);
  assert.equal(bill.cost,2380);
  assert.equal(scout.credits,2620);
  assert.equal(scout.primary.id,'marksman');
  scout.utility=[];
  advance(24);
  assert.equal(scout.credits,2620);
  assert(!scout.input.buy);
});

test('a small wallet, an upcoming hire, an exposed base or a vacated seat preserve team funds',()=>{
  for(const [credits,set] of [
    [1200,()=>{}],
    [1700,({g})=>{g.time=260;g.combatPulse=8;}],
    [2600,({g,scout})=>{g.structures.find(s=>s.team===scout.team&&s.tier===4).hp=0;}],
    [5000,({scout})=>{scout._vacatedPrivateSeat=true;}]
  ]){
    const scene=returnToShop(credits);
    set(scene);scene.advance();
    assert(!scene.scout.input.buy);
    assert.equal(scene.scout.primary.id,'rifle');
    assert.equal(scene.scout.credits,credits);
  }
});

test('a sponsored bot waits in cover for the real quiet interval, but never ignores a hero or a new hit',()=>{
  const {g,p,q}=match();
  const donor=g.players[1];
  Object.assign(donor,{hp:100,credits:2000,input:{seq:5,fieldAid:{target:p.id,revision:0}}});
  Object.assign(p,{hp:30,lastDamaged:g.time-1,lastFired:g.time-1});
  const m={activity:'escort',duelMove:{hidden:true,goal:{x:p.x,z:p.z},until:g.time+.6}};
  tickCombat(g,dt,false);
  assert(p._aid);
  assert.equal(donor.credits,2000-AID.price);
  const troop={kind:'creep',x:p.x+14,z:p.z};
  assert(waitForFieldAid(g,p,m,troop));
  assert(m.duelMove.until>g.time+3);
  assert(!waitForFieldAid(g,p,m,q));
  assert(!waitForFieldAid(g,p,m,{...troop,vanguard:true}));
  assert(!waitForFieldAid(g,p,m,{...troop,x:p.x+6}));
  assert(!waitForFieldAid(g,p,{...m,squad:{caller:donor}},troop));
  const hold=m.duelMove.until;
  g.time+=1;
  const interrupted={...p,lastDamaged:g.time-.9};
  assert(!waitForFieldAid(g,interrupted,m,troop));
  assert.equal(hold,m.duelMove.until);
  g.time+=2;
  tickCombat(g,dt,false);
  assert.equal(p.hp,30+AID.heal);
  assert(!waitForFieldAid(g,p,m,troop));
});

test('the Medic clears a live small camp blocking a defensive rotation with a legal jump',()=>{
  const g=createGame({mode:'practice',variant:'ancient-assault',difficulty:'regular',seed:4427});
  Object.assign(g,{phase:'live',time:200,tick:12800});
  for(const a of g.players)Object.assign(a,{hp:0,bot:false,respawnAt:1000});
  tickField(g,dt);
  // Approach the camp from the road as in seed 4427 at 199.38 seconds.
  const p=g.players[3],start={x:47.28,z:59.67};
  place(p,start.x,start.z,-1.5);
  p.bot=true;
  g.structures.find(s=>s.team===0&&s.tier===3&&s.lane==='mid').shieldOpen=true;
  const pack=g.field.find(c=>c.kind==='neutral'&&c.type==='small'&&distance(p,c)<.94);
  assert(pack);
  let jumps=0;
  for(let i=0;i<64*6;i++){
    g.tick++;g.time+=dt;
    tickBots(g,dt);
    if(p.input.jump)jumps++;
    tickCombat(g,dt,false);
  }
  assert(jumps>0);
  assert(distance(start,p)>6);
  assert.equal(pack.hp,pack.maxHp);
});
