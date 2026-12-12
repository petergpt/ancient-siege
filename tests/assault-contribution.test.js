import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot} from '../game/core.js'
import {heightAt} from '../game/map.js'
import {earnMatchXp,matchXpView} from '../game/match-xp.js'
import {assaultRewards} from '../game/hero-talents.js'
import {seatPlayer} from '../server/protocol.js'
import {assaultMoments} from '../client/assault-moments.js'

function lane(variant='ancient-assault'){
  const g=createGame({mode:'private',variant,seed:2027})
  Object.assign(g,{phase:'live',time:15,tick:960})
  const [p,q,idle]=g.players
  const slot={playerId:p.id,ack:0}
  seatPlayer(g,slot,true)
  for(const [i,player] of [p,q,idle].entries()){
    Object.assign(player,{x:0,z:4+i,y:heightAt(0,4+i),yaw:0,pitch:0})
  }
  const c={id:'lane-target',team:1,kind:'creep',type:'melee',lane:'mid',hp:90,maxHp:90,x:0,y:heightAt(0,0),z:0}
  g.creeps.push(c)
  return {g,p,q,idle,c,slot,hit:(by,n=20)=>g.damage(c,n,by,'pistol'),xp:who=>matchXpView(who,g)}
}

test('only active contributors earn a lane assist, once, without taking the finish or changing gold',()=>{
  const {g,p,q,idle,hit,xp}=lane()
  hit(p);hit(p);hit(q)
  assert.equal(xp(p).xp,0)
  assert(!JSON.stringify(snapshot(g,p.id)).includes('_laneHits'))
  const wallets=[p,q,idle].map(a=>a.credits)
  g.time+=6
  hit(q,90)
  assert.deepEqual(xp(p).last,{reason:'laneAssist',amount:assaultRewards.laneAssist,at:g.time})
  assert.deepEqual([xp(q).xp,xp(idle).xp],[10,0])
  assert.deepEqual([p,q,idle].map((a,i)=>a.credits-wallets[i]),[10,10,10])
  assert.equal(snapshot(g,q.id).players.find(a=>a.id===p.id)?.matchXp,undefined)
  hit(q,90)
  assert.equal(xp(p).xp,assaultRewards.laneAssist)
  g.phase='ended'
  const state={phase:g.phase,variant:g.options.variant},owner={matchXp:xp(p)}
  assert.match(assaultMoments(state,owner,false).rows[0].text,/creep/)
  assert.match(assaultMoments(state,owner,true).rows[0].text,/súbdito/)
})

test('a wave can finish the creep and a second gain does not erase the promotion time',()=>{
  const {g,p,hit,xp,slot}=lane()
  earnMatchXp(g,p,'camp')
  hit(p)
  seatPlayer(g,slot,false)
  seatPlayer(g,{...slot,rejoining:true},true)
  hit({kind:'creep',type:'melee',team:0,x:0,y:heightAt(0,1),z:1},90)
  assert.equal(xp(p).xp,30+assaultRewards.laneAssist)
  earnMatchXp(g,p,'hero')
  const at=g.time
  g.time+=.25
  earnMatchXp(g,p,'finish')
  assert.equal(xp(p).promotedAt,at)
  assert.equal(xp(p).last.at,g.time)
  seatPlayer(g,{...slot,vacated:true},false)
  seatPlayer(g,slot,true)
  assert.equal(xp(p).level,2)
  assert.equal(xp(p).promotedAt,undefined)
})

test('no lane assistance across loss of sight, range, life, ownership, or the six-second window',()=>{
  for(const [why,change] of Object.entries({
    expired:({g})=>g.time+=6.01,
    turned:({p})=>p.yaw=Math.PI,
    blind:({p})=>p.flashUntil=99,
    away:({p})=>p.z=21,
    died:({p})=>p.deaths++,
    disconnected:({p})=>p.connected=false,
    replaced:({g,slot})=>{seatPlayer(g,{...slot,vacated:true},false);seatPlayer(g,slot,true)}
  })){
    const f=lane()
    f.hit(f.p)
    change(f)
    f.hit(f.q,90)
    assert.equal(f.xp(f.p).xp,0,why)
  }
})
test('loadout keeps its own rewards and never tracks lane contributions',()=>{
  const {c,p,q,hit,xp}=lane('loadout')
  hit(p);hit(q,90)
  assert.equal(c._laneHits,undefined)
  assert.equal(xp(p).xp,0)
})
