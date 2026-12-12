import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot,snapshotFrame} from '../game/core.js'
import {heightAt} from '../game/map.js'
import {tickSiege} from '../game/siege.js'
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js'
import {vanguardLane,nextVanguard} from '../game/vanguard.js'
import {laneContact} from '../client/lane-contact.js'
import {overheadFieldState} from '../client/overhead-visibility.js'
import {receiptText} from '../client/engagement-feedback.js'
import {createAwardFeedback} from '../client/award-feedback.js'
import {createAwardBatch,awardBatchText} from '../client/award-batch.js'
import {personalBounty} from '../client/bounty.js'

const at=(body,x,z)=>Object.assign(body,{x,y:heightAt(x,z),z,yaw:0,pitch:0})
function game(time=60,variant='ancient-assault',mode='private'){
  const g=createGame({mode,variant,seed:989})
  return Object.assign(g,{phase:'live',tick:time*64,time,nextWave:time,waveNumber:time/30})
}
const roster=(g,team=0,lane='mid')=>g.creeps.filter(c=>c.team===team&&c.lane===lane)
const leaders=g=>g.creeps.filter(c=>c.vanguard)

test('the public Vanguard schedule matches the horn, rotates, and stops before either result',()=>{
  for(const variant of ['ancient-assault','tower-race']){
    for(const [at,lane] of [[60,'mid'],[120,'top'],[180,'bottom'],[240,'mid']]){
      assert.equal(vanguardLane(at),lane)
      assert.deepEqual(nextVanguard(at-.001,variant),{lane,at,wave:at/30+1})
      const g=game(at,variant)
      tickSiege(g,0)
      assert.equal(g.creeps.length,24)
      assert.deepEqual(leaders(g).map(c=>[c.team,c.lane,c.type,c.wave,c.hp]),[0,1].map(team=>[team,lane,'melee',at/30+1,360]))
      assert.equal(new Set(g.creeps.map(c=>c.id)).size,24)
      for(const c of leaders(g))assert.equal(c.id,'c:'+c.team+':'+lane+':'+c.wave+':0')
    }
  }
  for(const time of [0,30,59.999,90,121])assert.equal(vanguardLane(time),null)
  assert.equal(nextVanguard(240,'tower-race'),null)
  assert.equal(nextVanguard(2340,'ancient-assault'),null)
  assert.equal(nextVanguard(0,'classic'),null)
  assert.deepEqual(nextVanguard(0,'tower-race'),{at:60,lane:'mid',wave:3})
  const g=game(1920)
  tickSiege(g,0)
  assert.deepEqual(leaders(g).map(c=>c.id),['c:0:top:65:1','c:1:top:65:1'])
  assert.equal(g.creeps.filter(c=>c.type==='siege').length,6)
})

test('the opening waves, lessons and other variants retain their previous infantry',()=>{
  for(const g of [game(0),game(30),game(60,'classic'),game(60,'ancient-assault','lesson')]){
    tickSiege(g,0)
    assert.equal(leaders(g).length,0)
    assert.deepEqual(roster(g).map(c=>c.hp),[80,80,80,55])
  }
  const g=game(90)
  tickSiege(g,0)
  assert.equal(leaders(g).length,0)
  assert.deepEqual(roster(g).map(c=>c.hp),[180,96,96,96,64])
})

test('promotions and camp banners respect saturation and preserve the Horn multiplier',()=>{
  const g=game()
  g.hornWaves=[{mid:true},{}]
  g._campBanners=[{mid:1},{mid:1}]
  for(let i=0;i<23;i++)g.creeps.push(at({id:'occupied'+i,hp:20,team:1,kind:'creep',type:'melee',
    lane:'mid',wave:1,nextShot:1e5,progress:0,offset:0,watchTime:60},50+i,20))
  tickSiege(g,0)
  assert.deepEqual(roster(g).map(c=>c.hp),[450,168,168,64])
  assert.deepEqual(roster(g).map(c=>c.amplified),[true,true,true,false])
  assert.equal(roster(g,1).length,24)
  assert.equal(roster(g,1).at(-1).vanguard,true)
  assert.equal(roster(g,1).at(-1).hp,360)
  assert.deepEqual(g._campBanners,[{},{mid:1}])
})

test('the larger fighter hits harder and the accompanying veteran still trades damage',()=>{
  const g=game()
  tickSiege(g,0)
  const leader=leaders(g)[0],regular=roster(g,1)[1]
  at(leader,-46,-82);at(regular,-46,-80.8)
  g.creeps=[leader,regular]
  g.nextTargetScan=0
  tickSiege(g,0)
  assert.equal(leader.maxHp-leader.hp,14)
  assert.equal(regular.maxHp-regular.hp,24)
  assert.equal(regular.hp,72)
})

test('a promoted unit strikes an open tower, leaves locked posts alone, and has a distinct counterplay reward',()=>{
  const g=game()
  tickSiege(g,0)
  const leader=leaders(g)[0],tower=g.siegeLanes[1].mid.towers[0]
  const dir=Math.hypot(tower.x,tower.z)
  at(leader,tower.x-2.8*tower.x/dir,tower.z-2.8*tower.z/dir)
  g.creeps=[leader]
  g.nextTargetScan=0
  tickSiege(g,0)
  assert.equal(tower.shieldOpen,true)
  assert.equal(tower.maxHp-tower.hp,36)
  const inner=g.siegeLanes[1].mid.towers[1]
  at(leader,inner.x-2.8,inner.z)
  g.damage(inner,36,leader)
  assert.equal(inner.hp,inner.maxHp)
  const [p,q]=g.players
  at(p,0,3);at(q,0,4);at(leader,0,0)
  p.team=q.team=1
  q.yaw=Math.PI
  g.damage(leader,360,p)
  const receipt=person=>snapshot(g,person.id).players.find(x=>x.id===person.id).engagementReceipts.at(-1)
  const ours=receipt(p),hidden=receipt(q)
  assert.deepEqual([ours.vanguard,ours.delta,ours.teamAward,ours.finisher],[true,150,300,p.id])
  assert.deepEqual([hidden.kind,hidden.delta,hidden.vanguard,hidden.unitId],['lane',150,undefined,undefined])
  assert.equal(receiptText(g,p,ours).headline,'Vanguard defeated')
  assert.match(receiptText(g,p,ours,'es').award,/150 CR.*300 CR/)
  const feed=createAwardFeedback(),batch=createAwardBatch()
  const frame=(tick,receipts)=>({matchId:'award',phase:'live',tick,time:tick/64,observerId:p.id,
    players:[{...p,engagementReceipts:receipts}]})
  feed.sample(frame(g.tick-1,[]),p.id,true)
  batch.add(feed.sample(frame(g.tick,[ours]),p.id,true))
  assert.equal(batch.creepFinishFor(ours,p.id).unit,'melee')
  const payment=batch.present()
  assert.deepEqual(personalBounty(payment.groups),{value:150,label:'Vanguard'})
  assert.match(awardBatchText(payment,g,'es').headline,/Vanguardia/)
  const balance=p.credits
  g.damage(leader,360,p)
  assert.equal(p.credits,balance)
})

test('the wire preserves the friendly crown without publishing an unseen enemy or the private combat state',()=>{
  const g=game(),p=g.players[0],encoder=createWireEncoder()
  const start=encodeState(encoder,snapshot(g,p.id)).state
  tickSiege(g,0);g.tick++
  const frame=snapshotFrame(g),s=snapshot(g,p.id,frame)
  assert.equal(leaders(frame).length,2)
  const visible=applyStateDelta(start,encodeState(encoder,s).delta)
  assert.deepEqual(leaders(visible).map(c=>c.team),[p.team])
  for(const c of visible.creeps)assert(!('_veteran' in c))
})

test('hover and overhead distinguish witnessed leaders, respecting the normal sight filter',()=>{
  const p=at({id:'p0',kind:'player',team:0,hp:100},-46,-82)
  const c=at({id:'c:1:mid:3:0',kind:'creep',type:'melee',team:1,hp:360,maxHp:360,vanguard:true},-38,-76)
  p.yaw=Math.atan2(8,-6)
  p.pitch=Math.atan2(c.y+1.1-p.y-1.62,10)
  const s={matchId:'field',phase:'live',tick:3840,time:60,observerId:p.id,players:[p],
    structures:[],creeps:[c],effects:[],field:[]}
  const view=obscured=>overheadFieldState(s,p.id,{eye:{...p,y:p.y+1.62,fov:75,aspect:16/9},
    receivedAt:0,now:5,ownView:true,opaqueAt:()=>obscured})
  assert.equal(view(false).creeps[0].vanguard,true)
  assert.equal(view(true).creeps.length,0)
  assert.match(laneContact(s,p).text,/Vanguard.*300 CR shared/)
  c.team=0
  assert.match(laneContact(s,p).text,/Vanguard.*Escort/)
})
