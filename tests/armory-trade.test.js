import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,stepGame,snapshot} from '../game/core.js'
import {changeCredits,itemPrice,WEAPONS,UTILITIES} from '../game/combat.js'
import {earnMatchXp} from '../game/match-xp.js'
import {FOUNTAINS} from '../game/map.js'
import {readInput,seatPlayer} from '../server/protocol.js'
import {createSavingsTracker,savingsStatus} from '../client/armory-savings.js'
import {armoryConfirmation} from '../client/armory-confirmation.js'
import {draftCost} from '../client/fountain-shop.js'

function scenario(variant='ancient-assault'){
  const g=createGame({mode:'practice',variant,seed:170})
  for(const player of g.players)player.bot=false
  g.phase='live';g.time=1;g.nextWave=Infinity
  const p=g.players[0],home=FOUNTAINS[p.team]
  const command=fields=>{
    const input=readInput({seq:p.input.seq+1,...fields},variant)
    assert(setInput(g,p.id,input));stepGame(g)
    return input.seq
  }
  const state=(id=p.id)=>({...snapshot(g,id),matchId:'shop',mode:'practice',variant})
  const own=(id=p.id)=>state(id).players.find(a=>a.id===p.id)
  const away=()=>{p.x=home.x+12;p.z=home.z}
  const back=()=>{p.x=home.x;p.z=home.z;command({})}
  const down=()=>{g.damage(p,1000);assert.equal(p.hp,0);command({})}
  const respawn=()=>{p.respawnAt=g.time+1/64;command({});assert.equal(p.hp,100)}
  const reserve=()=>command({buy:['reserve','marksman','rifle']})
  command({buy:['rifle']})
  return {p,g,command,state,own,away,back,down,respawn,reserve}
}

test('Ancient trade-in uses actual paid inventory, caps discounts and refunds only the net basket',()=>{
  const {g,p,own,command}=scenario()
  const original=p.primary
  assert.equal(p.credits,600);assert.equal(own().tradeValue,1920)
  assert.equal(own(g.players[1].id).tradeValue,undefined)
  assert.equal(itemPrice('marksman',own().tradeValue),2030)
  assert.equal(itemPrice('smg',own().tradeValue),250)
  assert.equal(itemPrice('heavy',own().tradeValue),WEAPONS.heavy.price)
  assert.equal(draftCost(['smg','orb'],'marksman',own().tradeValue),2030+UTILITIES.orb.price)
  command({buy:['marksman']});assert.equal(p.armoryReceipt.message,'Insufficient credits')
  changeCredits(g,p,1430+UTILITIES.orb.price,'test')
  command({buy:['orb','marksman']})
  assert.equal(p.credits,0);assert.equal(p.armoryReceipt.trade,1920)
  assert.equal(p.armoryReceipt.cost,2030+UTILITIES.orb.price)
  command({refund:true});assert.equal(p.primary,original)
  assert.equal(p.credits,2030+UTILITIES.orb.price);assert.equal(own().tradeValue,1920)
  command({buy:['smg']});assert.equal(p.armoryReceipt.cost,250)
  command({buy:['rifle']});assert.equal(p.armoryReceipt.cost,1400)
  assert.equal(p.credits,2030+UTILITIES.orb.price-1650)
})

test('loans, fabricated copies and other modes never convey trade value',()=>{
  for(const type of ['loan','copy','tower-race']){
    const {p,own,command}=scenario(type==='tower-race'?type:'ancient-assault')
    if(type!=='tower-race')p.primary={...p.primary,loan:type==='loan'}
    assert.equal(own().tradeValue,undefined)
    p.credits=2030;command({buy:['marksman']})
    assert.equal(p.armoryReceipt.message,'Insufficient credits');assert.equal(p.credits,2030)
  }
})

test('a reservation is private, free to cancel and delivered once at the fountain',()=>{
  const {p,g,command,away,back,reserve,own}=scenario()
  away();reserve();assert.equal(p.armoryReceipt.message,'Insufficient credits')
  p.credits=2030
  command({buy:['reserve','marksman','smg']});assert.equal(own().reservedBuy,undefined)
  reserve();assert.equal(own().reservedBuy,'marksman');assert.equal(own(g.players[1].id).reservedBuy,undefined)
  assert.equal(p.credits,2030);assert.equal(p.primary.id,'rifle')
  command({buy:['unreserve']});assert.equal(own().reservedBuy,undefined);back()
  assert.equal(p.primary.id,'rifle');assert.equal(p.credits,2030)
  away();const revision=p.armoryReceipt.revision,seq=reserve()
  const order={matchId:'shop',ownerId:p.id,seq,revision,items:['reserve','marksman','rifle']}
  assert(armoryConfirmation(order,{matchId:'shop'},own()).accepted)
  back();assert.equal(own().reservedBuy,undefined);assert.equal(p.credits,0)
  assert.equal(p.primary.id,'marksman');assert.equal(p.armoryReceipt.inputSeq,seq)
  assert(armoryConfirmation(order,{matchId:'shop'},own()).accepted)
  command({});assert.equal(g.events.filter(e=>e.actor===p.id&&e.type==='purchase').length,2)
})

test('normal respawn queues a funded reservation, respects cancellation and prioritizes a manual order',()=>{
  for(const action of ['deliver','manual','cancel','disconnect']){
    const {p,g,command,away,reserve,own,down,respawn}=scenario()
    p.credits=2030;away();reserve();down()
    assert.deepEqual(p.queuedBuy,['marksman']);assert.equal(p.credits,2030)
    if(action==='manual')command({buy:['support']})
    if(action==='cancel')command({buy:['unreserve']})
    if(action==='disconnect'){
      const seat={playerId:p.id,ack:p.input.seq}
      seatPlayer(g,seat,false);seatPlayer(g,seat,true)
    }
    respawn()
    assert.equal(own().reservedBuy,undefined)
    assert.equal(p.primary.id,action==='manual'?'support':action==='deliver'?'marksman':'rifle')
    assert.equal(p.credits,action==='manual'?950:action==='deliver'?0:2030)
  }
})

test('a stale or unfunded field order cannot charge a later, different quote',()=>{
  for(const action of ['drop','spend','disconnect']){
    const {p,g,command,away,reserve,own,back}=scenario()
    p.credits=2030;away();reserve()
    if(action==='drop')command({drop:true})
    if(action==='spend')changeCredits(g,p,-1,'test')
    if(action==='disconnect')seatPlayer(g,{playerId:p.id,ack:p.input.seq},false)
    back();assert.equal(own().reservedBuy,undefined);assert.notEqual(p.primary?.id,'marksman')
    assert.equal(p.credits,action==='spend'?2029:2030)
  }
})

test('a single wallet cue marks the actual net-price threshold unless a manual savings goal takes priority',()=>{
  for(const manual of [false,true]){
    const {p,g,state,own,away,command}=scenario()
    away()
    const tracker=createSavingsTracker()
    const view=()=>tracker.update(state(),own())
    view();if(manual)tracker.select('marksman')
    assert.equal(savingsStatus(state(),own(),'marksman').remaining,1430)
    for(let i=0;i<8;i++)earnMatchXp(g,p,'rally')
    command({});view();assert.equal(p.credits,850)
    changeCredits(g,p,790,'Lane bounty');command({});assert.equal(view().cue,null)
    earnMatchXp(g,p,'rally');command({})
    const {cue}=view()
    assert.equal(p.credits,2040);assert.equal(cue.id,'marksman');assert.equal(cue.source,'level')
    assert.equal(cue.kind,manual?undefined:'upgrade')
    g.time+=5;command({});assert.equal(view().cue,null)
    if(!manual){
      changeCredits(g,p,-20,'test');command({});view()
      changeCredits(g,p,20,'Lane bounty');command({});assert.equal(view().cue,null)
    }
  }
})

test('a buyback must leave enough for a reserved upgrade at its actual trade-in price',()=>{
  for(const wallet of [4429,4430]){
    const {p,g,command,away,reserve,own,down}=scenario()
    p.credits=wallet;away();reserve();down()
    assert.deepEqual(own().buybackOffer,wallet<4430?{ready:false,reason:'order'}:{ready:true,reason:null})
    command({buyback:{death:p.deaths}})
    assert.equal(!!p.buyback,wallet===4430)
    while(p.hp<=0)stepGame(g)
    assert.equal(p.primary.id,'marksman');assert.equal(p.credits,wallet===4430?0:2399)
  }
})

test('an Aegis reform never fulfills or charges a reserved return order',()=>{
  const {p,g,away,back,reserve,own,down}=scenario()
  p.credits=2030;away();reserve();p.aegisUntil=g.time+30;down()
  assert(p.reforming);assert.deepEqual(p.queuedBuy,[])
  while(p.hp<=0)stepGame(g)
  assert.equal(p.hp,50);assert.equal(p.credits,2030);assert.equal(p.primary.id,'rifle')
  assert.equal(own().reservedBuy,'marksman')
  back();assert.equal(p.primary.id,'marksman');assert.equal(p.credits,0)
})
