import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot,snapshotFrame} from '../game/core.js'
import {earnMatchXp} from '../game/match-xp.js'
import {tickSiege} from '../game/siege.js'
import {CORE_CENTERS} from '../game/map.js'
import {seatPlayer} from '../server/protocol.js'
import {delayedObserverView} from './observer-harness.js'
import {playWindow} from '../client/replay-player.js'
import {assaultMoments} from '../client/assault-moments.js'
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js'

function fixture(variant='ancient-assault'){
  const g=createGame({variant,mode:'private',seed:18713})
  const p=g.players[0],slot={playerId:p.id,ack:0}
  seatPlayer(g,slot,true)
  Object.assign(g,{phase:'live',time:10,tick:640})
  const read=()=>snapshot(g,p.id).players[0].matchXp
  const end=()=>g.end({winner:0,reason:'Ancient destroyed'})
  const copy=es=>assaultMoments({...snapshot(g,p.id),variant},{matchXp:read()},es)
  return {g,p,slot,read,end,copy}
}

test('only the owner receives up to three dated plays, on the terminal frame and after event expiry',()=>{
  const {g,p,read,end,copy}=fixture()
  const wire=createWireEncoder()
  const before=encodeState(wire,snapshot(g,p.id)).state
  const tower=g.structures.find(b=>b.team===1&&b.lane==='top'&&b.tier===1&&b.type==='tower')
  earnMatchXp(g,p,'finish')
  g.time=25;earnMatchXp(g,p,'assist')
  g.time=38;earnMatchXp(g,p,'escort',tower.id)
  for(let i=0;i<800;i++)g.emit('wave',{wave:i})
  assert.equal(read().moments,undefined)
  assert.equal(copy(false),null)
  g.time=650;end()
  const rows=read().moments
  assert(rows.every(row=>row.tick===640))
  assert.deepEqual(rows.map(({tick,...rest})=>rest),[{kind:'finish',at:10},{kind:'assist',at:25},{kind:'escort',at:38,lane:'top',tier:1,level:2}])
  const packet=encodeState(wire,snapshot(g,p.id))
  const final=packet.state??applyStateDelta(before,packet.delta)
  assert.deepEqual(final.players[0].matchXp.moments,rows)
  const frame=snapshotFrame(g)
  snapshot(g,p.id,frame)
  for(const other of ['p1','p5'])assert(!snapshot(g,other,frame).players[0].matchXp)
  assert(!JSON.stringify(delayedObserverView(g,frame)).includes('"moments"'))
  assert.match(copy(false).rows.at(-1).text,/Top tower T1 · Level 2/)
  assert.match(copy(true).rows.at(-1).text,/torre superior T1 · Nivel 2/)
})

test('support records use the strongest actual grant, exclude self treatment, recipient copies and old sponsorship',()=>{
  const {g,p,read,end}=fixture()
  g.emit('dressing',{actor:p.id,target:p.id,amount:30})
  g.emit('signature',{actor:p.id,target:'p2',amount:20,role:p.role})
  g.emit('signature',{actor:p.id,target:p.id,amount:0,role:p.role})
  g.emit('field_aid_heal',{actor:p.id,target:'p1',amount:30,sameSponsor:false})
  assert.equal(p._assaultMoments,undefined)
  g.emit('dressing',{actor:p.id,target:'p1',amount:7})
  g.time=30
  g.emit('signature',{actor:p.id,target:p.id,amount:3,role:p.role,x:15,z:0})
  g.time=40
  g.emit('signature',{actor:p.id,target:p.id,amount:2,role:p.role,x:50,z:0})
  g.emit('field_aid_heal',{actor:p.id,target:'p1',amount:30,sameSponsor:true})
  end()
  assert.deepEqual(read().moments.map(({tick,...rest})=>rest),[{kind:'dressing',at:10,amount:7},
    {kind:'signature',role:'scout',at:30,amount:3},{kind:'aid',at:40,amount:30}])
})

test('same-person reconnect survives, a new occupant retains seat XP without inheriting the story',()=>{
  const {g,p,slot,read,end,copy}=fixture()
  earnMatchXp(g,p,'watcher','a')
  seatPlayer(g,slot,false)
  seatPlayer(g,{...slot,rejoining:true},true)
  assert.equal(p._assaultMoments.watcher.at,10)
  seatPlayer(g,{...slot,vacated:true},false)
  earnMatchXp(g,p,'camp')
  seatPlayer(g,{...slot,name:'Guest'},true)
  end()
  assert.equal(read().xp,55)
  assert.deepEqual(read().moments.map(({tick,...rest})=>rest),[])
  assert.match(copy(true).tip,/oleada/)
  assert.match(copy(true).tip,/Carga o Guardia/)
  assert.match(copy(false).tip,/Rush or Guard.*level 2/)
  assert.equal(fixture().p._assaultMoments,undefined)
})

test('the XP cap does not suppress a later escort, and the record stays bounded through long matches',()=>{
  const {g,p,read,end}=fixture()
  for(let i=0;i<1000;i++){
    g.time+=.5
    earnMatchXp(g,p,'finish')
  }
  assert.equal(Object.keys(p._assaultMoments).length,2)
  const tower=g.structures.find(b=>b.type==='tower'&&b.team===1&&b.tier===4)
  earnMatchXp(g,p,'escort',tower.id)
  end()
  assert.equal(read().xp,350)
  assert.deepEqual(read().moments.map(r=>r.kind),['finish','level','escort'])
  assert.equal(read().moments[1].level,5)
})

test('only lethal damage earns the tower finish, and a shielded hit earns nothing',()=>{
  const {g,p,read,end}=fixture()
  tickSiege(g,0)
  const b=g.siegeLanes[1].mid.towers[0]
  Object.assign(p,{x:b.x+7,z:b.z})
  assert.equal(g.damage(b,5000,p,'rifle'),0)
  assert.equal(p._assaultMoments,undefined)
  const c=g.creeps.find(c=>c.team===0&&c.lane==='mid')
  Object.assign(c,{x:b.x+6,z:b.z})
  assert(g.damage(b,20,p,'rifle')>0)
  assert.equal(p._assaultMoments,undefined)
  g.time=55
  assert(g.damage(b,50000,p,'rifle')>0)
  end()
  assert.deepEqual(read().moments.map(({tick,...rest})=>rest),[{kind:'tower',at:55,lane:'mid',tier:1}])
})

test('an actual Ancient finish and fracture are separate confirmed milestones',()=>{
  const {g,p,read,copy}=fixture()
  tickSiege(g,0)
  for(const b of g.structures)if(b.team===1&&(b.tier===4||b.type==='barracks'&&b.lane==='mid'))b.hp=0
  const site=g.sockets[1],c=g.creeps.find(c=>c.team===0&&c.lane==='mid')
  Object.assign(c,{x:site.x,z:site.z,wave:7})
  Object.assign(p,{x:CORE_CENTERS[1].x+5,z:CORE_CENTERS[1].z})
  assert.equal(g.hitAncient('core-1',p,2000).amount,165)
  assert.equal(g.hitAncient('core-1',p,2000),null)
  c.wave=8;g.time=40
  assert.equal(g.hitAncient('core-1',p,2000).amount,165)
  tickSiege(g,0)
  assert.deepEqual(read().moments.map(({tick,...rest})=>rest),[{kind:'fracture',at:10},{kind:'ancient',at:40}])
  assert.match(copy(true).rows.at(-1).text,/golpe final/)
})

test('other formats keep their own results and do not record Assault moments',()=>{
  for(const variant of ['regular','loadout','tower-race']){
    const {g,p,read,end,copy}=fixture(variant)
    earnMatchXp(g,p,'finish')
    g.emit('dressing',{actor:p.id,target:'p1',amount:15})
    end()
    assert.equal(p._assaultMoments,undefined)
    assert.equal(read()?.moments,undefined)
    assert.equal(copy(false),null)
  }
})

test('the replay uses recorded ticks through startup holds and clamps both ends of a short play',()=>{
  const m={matchId:'one',step:1/64,finalTick:10000,roster:[{id:'p0'}]}
  const play={matchId:'one',owner:'p0',tick:4321,at:12}
  assert.deepEqual(playWindow(m,play),{start:4129,stop:4449})
  assert.deepEqual(playWindow(m,{...play,tick:24}),{start:0,stop:152})
  assert.deepEqual(playWindow(m,{...play,tick:10000}),{start:9808,stop:10000})
  for(const bad of [{owner:'p5'},{matchId:'other'},{tick:-1},{tick:10001},{tick:NaN}]){
    assert.equal(playWindow(m,{...play,...bad}),null)
  }
})

test('a confirmed elimination names the public role and omits the player name and position',()=>{
  const {g,p,end,read,copy}=fixture(),rival=g.players[6]
  rival.name='Name after opening'
  g.damage(rival,500,p,'pistol')
  end()
  assert.deepEqual(read().moments,[{kind:'hero',at:10,tick:640,rival:'warden'}])
  assert.match(copy(false).rows[0].text,/Warden/)
  assert.match(copy(true).rows[0].text,/Guardián/)
})

test('every signature has text in both languages and recipient copies never become caster credit',()=>{
  for(const role of ['scout','warden','medic','quartermaster','trickster']){
    const {g,p,end,read,copy}=fixture()
    p.role=role
    g.emit('signature',{actor:p.id,role,target:'p1',amount:28,others:0})
    g.emit('signature',{actor:p.id,role,target:p.id,amount:2,others:0})
    end()
    assert.deepEqual(read().moments,[{kind:'signature',at:10,tick:640,role,amount:2}])
    const en=copy(false).rows[0],es=copy(true).rows[0]
    assert.equal(en.tick,640)
    assert.equal(es.tick,640)
    assert.notEqual(en.text,es.text)
    assert(![en.text,es.text].some(t=>t.includes('undefined')))
  }
})

test('a standalone milestone credits the correct unlock in both languages',()=>{
  for(const [awards,en,es] of [[2,/Unlocked talents/,/Desbloqueaste talentos/],[5,/cooldown reduced by 10%/,/10 % más corta/]]){
    const {g,p,end,copy}=fixture()
    for(let i=0;i<awards;i++)earnMatchXp(g,p,'wave')
    end()
    assert.match(copy(false).rows[0].text,en)
    assert.match(copy(true).rows[0].text,es)
  }
})
