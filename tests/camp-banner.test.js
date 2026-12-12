import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot} from '../game/core.js'
import {tickField} from '../game/field.js'
import {LANDMARKS,heightAt} from '../game/map.js'
import {tickSiege,SIEGE_RULES} from '../game/siege.js'
import {VETERAN_RULES} from '../game/lane-units.js'
import {campLane,CAMP_BANNER_HP} from '../game/camp-banner.js'
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js'
import {delayedObserverView} from './observer-harness.js'
import {receiptText} from '../client/engagement-feedback.js'
import {queuedBanners,campPreview} from '../client/camp-banner.js'
import {campOption,createRecoveryNavigation,resupplyChoice} from '../client/recovery-choice.js'
import {mapTarget} from '../client/map-orders.js'

const setup=(variant='ancient-assault')=>{
  const g=createGame({mode:'practice',variant,seed:70142})
  Object.assign(g,{phase:'live',time:60,tick:60*64,waveNumber:3,nextWave:90})
  for(const p of g.players)p.bot=false
  tickField(g,1/64)
  return g
}
const site=(g,id)=>g.field.find(f=>f.id==='site-camp-'+id)
function clear(g,id,owner=g.players[0],offset=3){
  const camp=site(g,id)
  Object.assign(owner,{x:camp.x+offset,z:camp.z,y:heightAt(camp.x+offset,camp.z)})
  assert(camp._pack.length)
  for(const mob of [...camp._pack])g.damage(mob,mob.hp,owner,'fixture')
}
function launch(g){
  g.time=g.nextWave;g.tick=g.time*64
  tickSiege(g,0)
  return g.creeps.filter(c=>c.wave===g.waveNumber)
}
test('each tier banks one team reward for the nearest road, with a private receipt per eligible contributor',()=>{
  for(const [id,lane,waves] of [['small-top','bottom',1],['medium-top','top',2],['hard-3-top','mid',3],['ancient-top','bottom',4]]){
    const g=setup(),camp=site(g,id),[p,helper,ally,,,rival]=g.players
    Object.assign(helper,{x:camp.x+2,z:camp.z})
    g.damage(camp._pack[0],1,helper,'fixture')
    clear(g,id,p)
    for(const member of [p,helper,ally]){
      const read=snapshot(g,member.id)
      assert.deepEqual(read.campBanners,{[lane]:waves})
      const row=read.players.find(v=>v.id===member.id)
      if(member===ally){assert.equal(row.engagementReceipts,undefined);continue}
      const receipt=row.engagementReceipts.at(-1)
      assert.deepEqual(receipt.banner,{lane,waves})
      for(const es of [false,true]){
        const text=receiptText(read,member,receipt,es?'es':'en')
        assert.equal(text.headline,campPreview(camp,es))
        assert.equal(text.headline,queuedBanners(read.campBanners,es))
      }
    }
    assert.equal(snapshot(g,rival.id).campBanners,undefined)
    assert.equal(delayedObserverView(g).campBanners,undefined)
  }
})

test('ordinary infantry benefit once per launch, with no stacking on the same wave or boost to a Vanguard',()=>{
  const g=setup(),lane='top'
  clear(g,'medium-top')
  clear(g,'small-2-top')
  assert.deepEqual(g._campBanners[0],{top:3})
  const wire=createWireEncoder(),read=()=>encodeState(wire,snapshot(g,g.players[0].id))
  let state=read().state,leaders=0
  const first=state.campBanners
  for(let i=0;i<4;i++){
    g.creeps=[]
    const units=launch(g)
    for(const u of units.filter(u=>u.team===0)){
      const other=units.find(v=>v.team===1&&v.id.slice(4)===u.id.slice(4))
      const buff=i<3&&u.lane===lane&&u.type==='melee'&&!u.vanguard
      if(u.vanguard&&u.lane===lane)leaders++
      assert.equal(u.maxHp,other.maxHp+(buff?CAMP_BANNER_HP:0))
      assert.equal(u.amplified,buff)
    }
    state=applyStateDelta(state,read().delta)
    assert.deepEqual(state.campBanners,i<2?{top:2-i}:{})
  }
  assert.equal(leaders,1)
  assert.deepEqual(first,{top:3})
})

test('lane cap preserves a banner, and the independent Horn multiplier applies only to base infantry HP',()=>{
  const g=setup(),lane='bottom'
  clear(g,'small-top',g.players[5])
  const origin=g.players[5]
  g.creeps=Array.from({length:SIEGE_RULES.cap},(_,i)=>({
    id:'fixture-'+i,kind:'creep',team:1,lane,type:'melee',wave:1,hp:10,maxHp:10,
    x:origin.x,y:origin.y,z:origin.z,progress:0,offset:0,watchTime:g.time,nextShot:1e4
  }))
  assert(!launch(g).some(u=>u.team===1&&u.lane===lane))
  assert.deepEqual(g._campBanners[1],{bottom:1})
  g.creeps=[];g.hornWaves[1][lane]=true
  const boosted=launch(g).filter(u=>u.type==='melee'&&u.team===1&&u.lane===lane)
  assert.equal(boosted.length,3)
  for(const u of boosted)assert.equal(u.maxHp,VETERAN_RULES.melee.hp*1.25+CAMP_BANNER_HP)
  assert.deepEqual(g._campBanners[1],{})
})

test('a camp can be cleared again after its respawn, but no reward goes to a distant hero or another ruleset',()=>{
  const g=setup()
  clear(g,'small-top',g.players[0],16)
  assert.equal(g._campBanners,undefined)
  g.time=120;tickField(g,1/64)
  clear(g,'small-top')
  assert.deepEqual(g._campBanners[0],{bottom:1})
  for(const variant of ['tower-race','regular']){
    const other=setup(variant)
    clear(other,'small-top')
    assert.equal(other._campBanners,undefined)
    assert.equal(other.players[0]._engagementReceipts.at(-1).banner,undefined)
  }
})

test('each public camp can be pinned without inspecting fogged stock or broadcasting a lane order',()=>{
  const g=setup(),me=g.players[0],state={...snapshot(g,me.id),...g.options}
  const lanes=new Set()
  for(const camp of LANDMARKS.filter(l=>l.kind==='camp')){
    const target=mapTarget(camp.x,camp.z)
    assert.equal(target.camp,camp)
    assert.equal(target.lane,undefined)
    assert.equal(campOption(state,me,camp.tier,camp.id).id,camp.id)
    const read=field=>resupplyChoice({...state,field},me,()=>'',createRecoveryNavigation(),camp.id)
    const pin=read([])
    assert.equal(pin.mapOnly,true)
    assert.equal(pin.text,read(g.field).text)
    assert(pin.text.includes(campPreview(camp,false)))
    lanes.add(campLane(camp))
  }
  assert.deepEqual([...lanes].sort(),['bottom','mid','top'])
})
