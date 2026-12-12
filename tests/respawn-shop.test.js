import test from 'node:test'
import assert from 'node:assert/strict'
import {FOUNTAINS} from '../game/map.js'
import {WEAPONS} from '../game/combat.js'
import {atRespawnShop,homeReinforcement,sameFountainReturn,replacementOffer,lostReplacement} from '../client/respawn-shop.js'
import {armoryConfirmation} from '../client/armory-confirmation.js'

function returning(team) {
  const id=team?'p7':'p0',home=FOUNTAINS[team]
  const owner={id,team,...home,hp:100,deaths:1,credits:1070,respawnAt:0,primary:null,loanEligible:true,
    sidearm:{id:'pistol',mag:15,reserve:60},weapon:'pistol',slot:'sidearm',
    reinforcement:{requested:'fountain',destination:'fountain',status:'arrived',respawnAt:58.046875}}
  const state={matchId:'match',mode:'practice',phase:'live',tick:5315,time:58.046875,observerId:id,players:[owner]}
  const previous={...state,tick:5314,time:58.03125,observerId:team?'p5':'p1',
    players:[{...owner,hp:0,respawnAt:58.046875,reinforcement:{...owner.reinforcement,status:'selected'}}]}
  return {state,previous,owner}
}
for(const team of [0,1]) test('continuous ordinary home reinforcement, team '+team,()=>{
  const {state,previous,owner}=returning(team)
  assert(homeReinforcement(previous,state,owner))
  for (const mode of ['private','unranked']) assert(homeReinforcement(previous,{...state,mode},owner))
  assert(homeReinforcement(previous,state,{...owner,reinforcement:{...owner.reinforcement,requested:'mid',status:'fallback'}}))
  assert(!homeReinforcement(null,state,owner),'cold transport')
  assert(!homeReinforcement(state,state,owner),'repeated snapshot')
  assert(!homeReinforcement({...previous,matchId:'other'},state,owner))
  assert(!homeReinforcement({...previous,players:[{...previous.players[0],reviveAt:59}]},state,owner),'Aegis')
  assert(!homeReinforcement({...previous,players:[{...previous.players[0],respawnAt:120}]},state,owner))
  assert(!homeReinforcement(previous,{...state,observerId:previous.observerId},owner))
  for(const override of [{x:owner.x+8},{connected:false},{hp:0},{reinforcement:{...owner.reinforcement,destination:'top'}}])
    assert(!atRespawnShop(state,{...owner,...override}))
  for(const override of [{mode:'range'},{mode:'training'},{paused:true},{waitingFor:2},{result:{winner:0}},{phase:'ended'}])
    assert(!atRespawnShop({...state,...override},owner))
})
test('one offered replacement follows current kit, real wallet and legal loan',()=>{
  const {owner}=returning(0)
  assert.equal(replacementOffer(owner,'rifle'),'loan')
  assert.equal(replacementOffer({...owner,credits:WEAPONS.smg.price},'rifle'),'smg')
  assert.equal(replacementOffer({...owner,credits:WEAPONS.rifle.price},'rifle'),'rifle')
  assert.equal(replacementOffer({...owner,credits:WEAPONS.smg.price},'pistol'),'smg')
  assert.equal(replacementOffer({...owner,primary:{id:'smg',loan:true}},'rifle'),null)
  assert.equal(replacementOffer({...owner,primary:{id:'smg'}},'rifle'),null)
})
test('finishing the tactical map keeps only the same living fountain return',()=>{
  const {state,owner}=returning(0)
  const offer={match:state.matchId,owner:owner.id,team:owner.team,deaths:owner.deaths,
    arrival:owner.reinforcement.respawnAt,lost:'rifle'}
  assert(sameFountainReturn(offer,state,{...owner,credits:1270,loanEligible:false}))
  for(const change of [{id:'p1'},{hp:0},{deaths:2},{connected:false},{x:owner.x+12},
    {team:1,...FOUNTAINS[1]},{reinforcement:{...owner.reinforcement,respawnAt:60}},
    {reinforcement:{...owner.reinforcement,destination:'mid'}}])
    assert(!sameFountainReturn(offer,state,{...owner,...change}))
  for(const change of [{matchId:'other'},{observerId:'p2'},{paused:true},{result:{winner:0}}])
    assert(!sameFountainReturn(offer,{...state,...change},owner))
})
test('a paid loss discloses its own price and current shortfall separately from the new offer',()=>{
  const {owner}=returning(0)
  assert.deepEqual(lostReplacement(owner,'rifle','en'),{
    id:'rifle',name:'Lost · Service rifle',cost:'Replacement · 2,400 CR · 1,330 CR short'})
  assert.equal(replacementOffer(owner,'rifle'),'loan')
  const funded={...owner,credits:1270}
  assert.deepEqual(lostReplacement(funded,'rifle','es'),{
    id:'rifle',name:'Arma perdida · Fusil de servicio',cost:'Reposición · 2.400 CR · Faltan 1.130 CR'})
  assert.equal(replacementOffer(funded,'rifle'),'smg')
  assert.equal(lostReplacement({...owner,credits:2400},'rifle','en').cost,'Replacement · 2,400 CR')
  for(const id of [undefined,'pistol','knife','heavy'])assert.equal(lostReplacement(owner,id,'en'),null)
  assert.equal(lostReplacement({...owner,primary:{id:'rifle'}},'rifle','en'),null)
})
test('the returning loan closes only on the requested living owner kit and a subsequent grant',()=>{
  const {state,owner}=returning(0)
  const order={kind:'fountain-loan',matchId:state.matchId,ownerId:owner.id,seq:202,at:58.046875,death:1,revision:3}
  const granted={...owner,ack:202,primary:{id:'smg',loan:true},loanElection:{death:1,source:'fountain',status:'granted',at:58.0625}}
  const next={...state,time:58.0625}
  assert(armoryConfirmation(order,next,granted)?.accepted)
  for (const other of [{ack:201},{id:'p2'},{deaths:2},{hp:0},{primary:{id:'smg'}},
    {loanElection:{...granted.loanElection,source:'reinforcement'}},{loanElection:{...granted.loanElection,at:57}}]){
    assert.equal(armoryConfirmation(order,next,{...granted,...other}),null)
  }
  assert.equal(armoryConfirmation(order,{...next,observerId:'p2'},granted),null)
  const refused={...owner,armoryReceipt:{type:'notice',action:'fountain-loan',reason:'funded',inputSeq:202,revision:4}}
  assert.equal(armoryConfirmation(order,next,refused)?.accepted,false)
  assert.equal(armoryConfirmation(order,next,{...refused,armoryReceipt:{...refused.armoryReceipt,inputSeq:201}}),null)
})
