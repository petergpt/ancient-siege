import assert from 'node:assert/strict'
import test from 'node:test'
import {createGame,setInput,snapshot} from '../game/core.js'
import {KNIFE,WEAPONS,tickCombat} from '../game/combat.js'
import {tickBots} from '../game/bots.js'
import {FOUNTAINS,OBSTACLES,heightAt} from '../game/map.js'
import {measureSmoke} from '../game/smoke.js'

const dt=1/64
const place=(p,x,z)=>Object.assign(p,{x,z,y:heightAt(x,z),yaw:0,pitch:0})
function controls(weapon='pistol'){
  const g=createGame({mode:'practice',seed:8}),p=g.players[0]
  g.phase='live';g.time=4;place(p,0,3)
  const spec=WEAPONS[weapon]
  Object.assign(p,{slot:spec.slot,weapon,[spec.slot]:{id:weapon,mag:1,reserve:6}})
  const step=(n=1)=>{for(let i=0;i<n;i++){g.tick++;g.time+=dt;tickCombat(g,dt)}}
  const send=data=>{assert.ok(setInput(g,p.id,{seq:p.input.seq+1,yaw:p.yaw,pitch:p.pitch,...data}));step()}
  const events=type=>g.events.filter(e=>e.type===type&&e.actor===p.id)
  const creep=(team=1,x=0,z=1.4)=>{
    const c=place({kind:'creep',type:'melee',team,lane:'mid',id:'unit-'+g.creeps.length,hp:80,maxHp:80},x,z)
    g.creeps.push(c);return c
  }
  return {g,p,step,send,events,creep}
}

for(const weapon of ['rifle','pistol'])test(weapon+' final legal shot begins one stock reload on the same tick; move during reload; rounds transfer once',()=>{
  const {g,p,send,step,events}=controls(weapon),gun=p[p.slot]
  send({scope:true});assert.equal(p.scoped,true)
  send({fire:true,crouch:true,scope:true,mx:1});const x=p.x
  assert.equal(gun.mag,0);assert.equal(gun.reserve,6);assert.equal(p.scoped,false)
  const shot=events('shot')[0],reload=events('reload')[0]
  assert.equal(shot.tick,reload.tick);assert.ok(shot.id<reload.id)
  assert.equal(p.reloadUntil,shot.t+WEAPONS[weapon].reload)
  send({reload:true,mx:1,scope:true})
  const due=p.reloadUntil
  while(g.time+dt<due)step()
  assert.equal(gun.mag,0);assert.equal(gun.reserve,6);assert.equal(events('reload').length,1)
  step();assert.ok(g.time>=due&&g.time<due+dt);assert.equal(p.reloadUntil,0)
  assert.equal(gun.mag,6);assert.equal(gun.reserve,0);assert.notEqual(p.x,x)
  send({});step(10);assert.equal(events('reload').length,1);assert.equal(events('shot').length,1)
})

test('manual tactical reload, legal swap cancellation, and empty re-equip use the original action clocks',()=>{
  const {g,p,send,step,events}=controls('rifle')
  p.primary.mag=5;send({reload:true});assert.equal(p.primary.mag,5)
  send({slot:'sidearm',scope:true})
  assert.equal(p.slot,'sidearm');assert.equal(p.scoped,false);assert.equal(p.reloadUntil,0)
  assert.deepEqual([p.primary.mag,p.primary.reserve],[5,6]);step(16)
  send({slot:'primary',scope:true});const draw=p.drawUntil
  assert.equal(draw,g.time+.55);assert.equal(p.scoped,false)
  p.primary.mag=0
  while(g.time+dt<draw)step()
  assert.equal(p.reloadUntil,0)
  step();assert.ok(g.time>=draw);assert.equal(p.reloadUntil,g.time+WEAPONS.rifle.reload)
  assert.equal(events('reload').length,2)
  send({slot:'knife',reload:true})
  assert.equal(p.reloadUntil,0);assert.equal(p.drawUntil,g.time+KNIFE.draw);assert.equal(p.weapon,'knife')
  assert.deepEqual([p.primary.mag,p.primary.reserve],[0,6])
})

test('both counters empty leave reload idle; actual fountain refill enables it on the next combat tick',()=>{
  const {g,p,send,step,events}=controls()
  p.sidearm.reserve=0;send({fire:true});assert.equal(p.sidearm.mag,0);assert.equal(p.reloadUntil,0)
  send({reload:true});step(8);assert.equal(events('reload').length,0)
  Object.assign(p,FOUNTAINS[p.team]);p._nextRegen=g.time
  send({});assert.equal(p.sidearm.reserve,15);assert.equal(p.reloadUntil,0)
  step();assert.equal(p.reloadUntil,g.time+WEAPONS.pistol.reload);assert.equal(events('reload').length,1)
  while(p.reloadUntil)step()
  send({fire:true});assert.equal(events('shot').length,2);assert.equal(p.sidearm.mag,14)
})

test('all firearms authorize aimed stance after draw; crouch remains independent; knife cannot scope',()=>{
  for(const weapon of Object.keys(WEAPONS)){
    const {g,p,send,step}=controls(weapon)
    p.drawUntil=g.time+.15;send({scope:true,crouch:true});assert.equal(p.scoped,false);assert.ok(p.crouched)
    step(12);assert.equal(p.scoped,true);send({});assert.equal(p.scoped,false);assert.equal(p.crouched,false)
    send({slot:3,scope:true});step(20);assert.equal(p.weapon,'knife');assert.equal(p.scoped,false)
  }
})

test('empty shooter draws permanent knife, hits one nearest hostile creep, obeys cooldown and gets scope-safe hit and miss feedback',()=>{
  const {g,p,send,step,events,creep}=controls()
  p.sidearm.mag=0;p.sidearm.reserve=0
  const friendly=creep(0,0,2),near=creep(),far=creep(1,0,.9),wallet=p.credits
  send({slot:'knife',fire:true})
  assert.equal(p.slot,'knife');assert.equal(p.knife,undefined);assert.equal(events('knife_swing').length,0)
  step(15);assert.equal(events('knife_swing').length,0);step()
  const hit=events('knife_swing')[0]
  assert.equal(hit.target,near.id);assert.equal(hit.amount,KNIFE.damage)
  assert.equal(near.hp,45);assert.equal(friendly.hp,80);assert.equal(far.hp,80)
  assert.ok(snapshot(g,p.id).events.some(e=>e.id===hit.id))
  for(const viewer of [g.players[1],g.players[5]])assert.ok(!snapshot(g,viewer.id).events.some(e=>e.id===hit.id))
  step(38);assert.equal(events('knife_swing').length,1)
  send({fire:true,yaw:Math.PI});assert.equal(events('knife_swing').length,2)
  const miss=events('knife_swing')[1];assert.equal(miss.hit,false);assert.equal(miss.target,undefined)
  assert.ok(miss.t-hit.t>=KNIFE.interval)
  assert.deepEqual([p.sidearm.mag,p.sidearm.reserve,p.credits],[0,0,wallet]);assert.equal(events('shot').length,0)
  send({slot:'sidearm'});assert.equal(p.weapon,'pistol')
})

test('knife cannot reach beyond its swing, pierce a solid, or return hidden contact details',()=>{
  for(const kind of ['range','wood','smoke','flash']){
    const {g,p,send,step,events,creep}=controls()
    const c=creep(1,0,kind==='range'?-.5:1.4)
    send({slot:'knife'});step(17)
    if(kind==='wood'){
      const panel=OBSTACLES.find(o=>o.material==='wood')
      // Thin wooden cover that a rifle may penetrate still intercepts the knife.
      const alongZ=panel.halfZ<panel.halfX
      const offset=(alongZ?panel.halfZ:panel.halfX)+.44
      place(p,panel.x+(alongZ?0:offset),panel.z+(alongZ?offset:0))
      place(c,panel.x-(alongZ?0:offset),panel.z-(alongZ?offset:0))
      p.y=panel.y+.15;c.y=panel.y+.15
      p.yaw=alongZ?0:-Math.PI/2
    }
    if(kind==='smoke'){
      const cloud={id:'smoke',kind:'smoke',team:0,x:0,z:2.3,y:p.y+1.25,radius:3.8,burst:true,burstAt:g.time,ends:g.time+5}
      cloud.limits=measureSmoke(cloud,g.structures);g.effects.push(cloud)
    }
    if(kind==='flash')p.flashUntil=g.time+1
    send({fire:true,yaw:p.yaw,pitch:-.16})
    const e=events('knife_swing').at(-1);assert.equal(e.hit,false,kind);assert.equal(e.target,undefined);assert.equal(e.amount,undefined)
    assert.equal(c.hp,kind==='flash'?45:80,kind)
  }
})

test('a held attack and aim from a dead life do not swing or aim on ordinary return; a new press works',()=>{
  const {g,p,send,step,events,creep}=controls();const enemy=g.players[5]
  g.damage(p,100,enemy,'rifle')
  send({fire:true,scope:true})
  while(p.hp<=0)step()
  send({slot:'knife',fire:true,scope:true});step(30)
  assert.equal(events('knife_swing').length,0);assert.equal(events('shot').length,0);assert.equal(p.scoped,false)
  place(p,0,3);creep();send({fire:false,scope:false})
  send({fire:true});assert.equal(events('knife_swing').length,1)
})

test('a bot inheriting a melee slot selects a loaded gun first, then a reloadable gun, and seeks supply when both are dry',()=>{
  for(const [primaryMag,primaryReserve,sideMag,sideReserve,expected] of [
    [12,0,8,0,'primary'],[0,18,8,0,'sidearm'],[0,18,0,4,'primary'],
    [0,0,0,4,'sidearm'],[0,0,0,0,'knife']
  ]){
    const {g,p,step,events}=controls()
    for(const other of g.players)other.bot=other===p
    Object.assign(p,{weapon:'knife',slot:'knife',primary:{id:'rifle',mag:primaryMag,reserve:primaryReserve},
      sidearm:{id:'pistol',mag:sideMag,reserve:sideReserve}})
    const credits=p.credits,initialHP=g.players.map(q=>q.hp)
    if(expected==='knife')place(g.players[5],0,1.6)
    const count=expected==='knife'?100:18
    for(let n=0;n<count;n++){
      tickBots(g,dt);step()
      assert.equal(p.slot,expected)
    }
    assert.equal(events('knife_swing').length,0);assert.equal(p.credits,credits)
    assert.deepEqual(g.players.map(q=>q.hp),initialHP)
  }
})

test('standing firearm ADS held on a dead seat requires release and new scope input after return',()=>{
  const {g,p,send,step}=controls()
  send({scope:true});assert.ok(p.scoped)
  g.damage(p,100,g.players[5],'rifle');send({scope:true})
  while(p.hp<=0)step()
  step(4);assert.equal(p.weapon,'pistol');assert.equal(p.scoped,false)
  send({scope:false});send({scope:true});assert.equal(p.scoped,true)
})

test('a visible neutral can be struck, while an out-of-range target along the same ray is untouched',()=>{
  const {g,p,send,step,events}=controls()
  const target=place({id:'camp-unit',kind:'neutral',type:'small',team:-1,hp:120,maxHp:120},0,1.3)
  const camp=g.field.find(site=>site.type==='camp')
  target.siteId=camp.id;camp._pack=[target];g.field.push(target)
  send({slot:'knife'});step(17)
  send({fire:true,pitch:-.28})
  const hit=events('knife_swing').at(-1)
  assert.deepEqual([hit.target,hit.amount,target.hp],[target.id,35,85])
  place(target,0,-4);step(40)
  assert.equal(events('knife_swing').at(-1).hit,false);assert.equal(target.hp,85)
})

test('the victim sees a knife name and bearing only when the actual finisher was in the victim view',()=>{
  for(const observed of [true,false]){
    const {g,p,send,step}=controls();const foe=g.players[5]
    place(foe,0,1.4);foe.hp=10;foe.yaw=observed?Math.PI:0
    send({slot:'knife'});step(17);send({fire:true,pitch:-.16})
    const me=snapshot(g,foe.id).players.find(row=>row.id===foe.id)
    assert.equal(foe.hp,0);assert.equal(me.deathRecap.kind,'operator');assert.equal(me.deathRecap.name,p.name)
    assert.equal(me.deathRecap.attack,observed?'Knife strike':'Operator attack')
    assert.equal(me.deathRecap.bearing,observed?'ahead':undefined)
  }
})
