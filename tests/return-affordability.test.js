import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot,stepGame} from '../game/core.js'
import {WEAPONS} from '../game/combat.js'
import {createSavingsTracker} from '../client/armory-savings.js'
import {walletCueCopy} from '../client/sparse-wallet.js'

const mine=state=>state.players.find(p=>p.id==='p0')
const read=(tracker,state)=>tracker.update(state,mine(state))
const clone=state=>structuredClone(state)

function paidReturn() {
  const game=createGame({mode:'private',seed:4358})
  game.phase='live';game.time=50.671875;game.combatPulse=1;game.nextWave=Infinity
  for(const p of game.players)p.bot=false
  const owner=game.players[0],peer=game.players[1]
  const scope=(seat=owner.id)=>({...clone(snapshot(game,seat)),matchId:'paid-return'})
  owner.credits=1070+WEAPONS.rifle.price
  assert(setInput(game,owner.id,{seq:1,buy:'rifle'}));stepGame(game)
  const live=scope()
  assert.equal(mine(live).credits,1070)
  assert.equal(mine(live).armoryReceipt.cost,WEAPONS.rifle.price)
  owner.protectionUntil=-1;game.damage(owner,100,game.players[5],'rifle')
  assert(setInput(game,owner.id,{seq:2}));stepGame(game)
  const down=scope(),peerDown=scope(peer.id)
  assert.equal(down.observerId,peer.id)
  assert.deepEqual(mine(down).lostPrimary,{id:'rifle',death:1})
  assert.equal(mine(peerDown).lostPrimary,undefined)
  while(owner.hp<=0)stepGame(game)
  const returned=scope()
  assert.equal(returned.observerId,owner.id)
  assert.equal(mine(returned).hp,100);assert.equal(mine(returned).credits,1070)
  assert.equal(mine(returned).primary,null)
  while(game.time<60)stepGame(game)
  const paid=scope()
  const grant=paid.events.find(e=>e.type==='credits'&&e.actor===owner.id&&e.reason==='income pulse'&&e.t===60)
  assert(grant);assert.equal(grant.delta,200);assert.equal(grant.balance,1270)
  assert.equal(mine(paid).credits,1270)
  const noOrderCount=game.events.filter(e=>['purchase','queued'].includes(e.type)&&e.actor===owner.id).length
  assert.equal(noOrderCount,1,'the initial rifle is the sole purchase')
  assert(setInput(game,owner.id,{seq:3,buy:'smg'}));stepGame(game)
  const bought=scope()
  assert.equal(mine(bought).primary.id,'smg');assert.equal(mine(bought).credits,20)
  return {live,down,peerDown,returned,paid,grant,bought}
}
const history=paidReturn()
function beforeGrant(down=history.down,returned=history.returned){
  const tracker=createSavingsTracker()
  assert.equal(read(tracker,history.live).cue,null)
  assert.equal(read(tracker,down).cue,null)
  assert.equal(read(tracker,returned).cue,null)
  return tracker
}
function change(state,fields={},self={}){
  const s=clone(state)
  Object.assign(s,fields);Object.assign(mine(s),self)
  return s
}

test('an actual paid loss, pistol reinforcement and personal 1,070→1,270 income grant offer one remapped fountain purchase',()=>{
  const {paid,grant,bought}=history,t=beforeGrant()
  const result=read(t,paid)
  assert.equal(result.target,'');assert.equal(result.status,null);assert.equal(result.lane,undefined)
  assert.deepEqual(result.cue,{kind:'return',id:'smg',name:WEAPONS.smg.name,price:1250,
    at:60,creditId:grant.id,source:'income'})
  for(const [lang,source,action] of [['en','Team income','J opens Armory'],['es','Ingresos del equipo','J abre la armería']]){
    const copy=walletCueCopy(result.cue,null,null,'J',lang)
    assert.equal(copy.lang,lang)
    const price=(1250).toLocaleString(lang==='es'?'es-ES':'en-US',{useGrouping:'always'})+' CR'
    for(const field of [copy.visible,copy.announcement]){
      const text=field.replaceAll('\u00a0',' ')
      for(const token of [source,WEAPONS.smg.name,lang==='es'?'disponible':'affordable',price,action])
        assert(text.includes(token),text)
    }
  }
  // Repainting the same packet or another snapshot retaining this credit row
  // retains the original cue identity and its original expiry deadline.
  assert.equal(read(t,paid).cue,result.cue)
  assert.equal(read(t,change(paid,{tick:paid.tick+1,time:paid.time+1/64})).cue,result.cue)
  assert.equal(read(t,bought).cue,null)
});

test('the return offer expires on the exact four-second edge and a retained or redelivered credit never restarts it',()=>{
  const {paid,grant}=history,t=beforeGrant(),cue=read(t,paid).cue
  assert.equal(read(t,change(paid,{tick:paid.tick+255,time:grant.t+255/64})).cue,cue)
  assert.equal(read(t,change(paid,{tick:paid.tick+256,time:grant.t+4})).cue,null)
  assert.equal(read(t,change(paid,{tick:paid.tick+257,time:grant.t+4+1/64})).cue,null)
  assert.equal(read(t,paid).cue,null,'older packet after expiry')
});

test('only a recent positive crossing receipt addressed to this owner can fund the return offer',()=>{
  const {paid,grant}=history
  for(const patch of [null,{actor:'p1'},{delta:0},{balance:1249},{balance:undefined},{balance:1670},
    {t:paid.time-4},{t:paid.time+1/64}]){
    const events=patch?[{...grant,...patch}]:[]
    const s=change(paid,{events},{engagementReceipts:[{at:paid.time,kind:'lane',delta:30,creditId:grant.id+1}]})
    assert.equal(read(beforeGrant(),s).cue,null,JSON.stringify(patch))
  }
});

test('a new match, unwitnessed loss, wrong life, Aegis reform, queued primary or loan return cannot start the offer',()=>{
  const {down,returned,paid}=history
  const tracker=createSavingsTracker()
  read(tracker,returned);assert.equal(read(tracker,paid).cue,null)
  for(const patch of [{lostPrimary:undefined},{lostPrimary:{id:'rifle',death:0}},
    {lostPrimary:{id:'pistol',death:1}},{reviveAt:down.time+1},{queuedBuy:['smg']},{credits:1250}]){
    assert.equal(read(beforeGrant(change(down,{},patch)),paid).cue,null,JSON.stringify(patch))
  }
  assert.equal(read(beforeGrant(history.peerDown),paid).cue,null,'peer scope lacks p0 private loss')
  const loan=beforeGrant(down,change(returned,{},{primary:{id:'smg',loan:true}}))
  assert.equal(read(loan,paid).cue,null)
  assert.equal(read(beforeGrant(),change(paid,{matchId:'next-match'})).cue,null)
  assert.equal(read(beforeGrant(),change(paid,{},{deaths:2})).cue,null)
});

test('same-tick perspective, legal window and inventory corrections retract a visible return without replay',()=>{
  const {paid}=history
  const cases=[
    [{observerId:'p1'},{}],[{paused:true},{}],[{waitingFor:1},{}],[{phase:'ended'},{}],
    [{lesson:{id:'training'}},{}],[{mode:'range'},{}],[{},{connected:false}],
    [{},{x:0,z:0}],[{},{hp:0}],[{},{credits:1249}],[{},{primary:{id:'smg',loan:true}}]
  ]
  for(const [statePatch,seatPatch] of cases){
    const t=beforeGrant();assert(read(t,paid).cue)
    assert.equal(read(t,change(paid,statePatch,seatPatch)).cue,null,JSON.stringify([statePatch,seatPatch]))
    assert.equal(read(t,change(paid,{tick:paid.tick+1})).cue,null,'no second grant was received')
  }
});

test('saved-weapon crossings retain their normal state and actual paid acquisition clears the automatic return suggestion',()=>{
  const {live,down,returned,paid,bought}=history
  for(const id of ['rifle','smg']){
    const t=createSavingsTracker()
    read(t,live);t.select(id)
    read(t,down);read(t,returned)
    const v=read(t,paid)
    assert.equal(v.target,id)
    if(id==='rifle'){assert.equal(v.cue,null);assert.equal(v.status.remaining,1130)}
    else{
      assert.equal(v.status.status,'affordable');assert.equal(v.cue.kind,undefined)
      assert.equal(v.cue.id,'smg');assert.equal(v.cue.creditId,history.grant.id)
      const owned=read(t,bought)
      assert.equal(owned.status.status,'equipped');assert.equal(owned.cue,null)
    }
  }
});
