import {WEAPONS,itemPrice} from '../game/combat.js'
import {FOUNTAINS} from '../game/map.js'

const targetWeapon=id=>Object.hasOwn(WEAPONS,id)&&WEAPONS[id].price>0?WEAPONS[id]:null
const sourceOf=reason=>({'Lane bounty':'lane','Level bonus':'level','income pulse':'income',elimination:'elimination',assist:'assist',refund:'refund'})[reason]??'other'

export const FOUNTAIN_BUY_RADIUS = 7

export function buyWindow(state,me) {
  if(state.phase==='ended'||state.result||state.paused||state.waitingFor>0)return 'closed'
  if(me.hp<=0)return me.reviveAt>state.time?'reforming':'reinforcement'
  if(state.mode==='range')return 'range'
  const home=FOUNTAINS[me.team]
  return Math.hypot(home.x-me.x,home.z-me.z)<=FOUNTAIN_BUY_RADIUS?'fountain':'field'
}

export function savingsStatus(state,me,id) {
  const weapon=targetWeapon(id)
  if(!weapon||state.mode==='range'||state.result||state.phase==='ended')return null
  const window=buyWindow(state,me), remaining=Math.max(0,itemPrice(id,me.tradeValue)-me.credits)
  let status=remaining?'saving':'affordable'
  if(me.queuedBuy?.includes(id)&&me.hp<=0)status='queued'
  if(me.reservedBuy===id&&me.hp>0)status='reserved'
  if(me[weapon.slot]?.id===id&&(me.hp>0||me.tradeValue)&&!me[weapon.slot]?.loan)status='equipped'
  const reserve=window==='field'&&me.tradeValue&&weapon.slot==='primary'&&status==='affordable'
  return {id,name:weapon.name,remaining,status,window,...(reserve?{reserve:true}:{})}
}

export function savingsText(status,armoryKey,inPanel=false,language='en') {
  const name=status.name
  if (language==='es') {
    if (status.status==='reserved') return name+' reservado'
    if (status.status==='equipped') return name+' equipado'
    if (status.status==='queued') return name+' en cola para el refuerzo'
    if (status.remaining) return name+' · Faltan '+status.remaining.toLocaleString('es-ES',{useGrouping:'always'})+' CR'
    if (status.reserve) return name+' disponible · '+(inPanel?'Selecciona para reservar':armoryKey+' para reservar')
    const action={closed:'Armería cerrada',reforming:'Tras la reforma de la Égida',field:'Compra en tu fuente o pide en el próximo refuerzo',
      fountain:'Selecciona el arma para comprarla',reinforcement:'Selecciona el arma para pedirla'}[status.window]
    return name+' disponible'+(action?' · '+action:'')
  }
  if(status.status==='reserved')return name+' reserved'
  if(status.status==='equipped')return name+' equipped'
  if(status.status==='queued')return name+' queued for reinforcement'
  if(status.remaining)return name+' · '+status.remaining.toLocaleString('en-US')+' CR to go'
  if(status.reserve)return name+' affordable · '+(inPanel?'Select to reserve':armoryKey+' to reserve')
  const action={closed:'Armory closed',reforming:'After Aegis reform',field:inPanel?'Buy at fountain or next reinforcement':armoryKey+' at fountain or next reinforcement',
    fountain:inPanel?'Select it to purchase':armoryKey+' to buy at fountain',
    reinforcement:inPanel?'Select it to queue':armoryKey+' to queue for reinforcement'}[status.window]
  return name+' affordable'+(action?' · '+action:'')
}

function creditRows(state,me) {
  const byId=new Map()
  for(const e of state.events??[])if(e.type==='credits'&&e.actor===me.id)byId.set(e.id,e)
  // Private lane receipts survive a busy snapshot's general event cap.
  // Without the credit row's balance they prove income, not which grant crossed the price.
  for(const r of me.engagementReceipts??[])
    if(r.creditId&&!byId.has(r.creditId)&&['creep','lane'].includes(r.kind))
      byId.set(r.creditId,{id:r.creditId,t:r.at,delta:r.delta,reason:'Lane bounty'})
  return [...byId.values()].sort((a,b)=>a.id-b.id)
}

// The death card owns the loan. On that same return, a real grant can make
// the first paid primary available while the owner is still at the counter.
function fountainReturn(state,me,previous,balance,rows) {
  if(state.phase!=='live'||state.result||state.paused||state.waitingFor>0||state.lesson||
     state.mode==='range'||me.connected===false||me.primary)return null
  const gun=WEAPONS.smg
  if(me.hp<=0){
    const lost=me.lostPrimary
    if(lost&&lost.death===me.deaths&&WEAPONS[lost.id]?.slot==='primary'&&
       !(me.reviveAt>state.time)&&me.credits<gun.price&&
       !me.queuedBuy?.some(id=>WEAPONS[id]?.slot==='primary'))return {death:me.deaths}
    return null
  }
  if(!previous||previous.death!==me.deaths||state.observerId!==me.id||
     buyWindow(state,me)!=='fountain')return null
  if(previous.cue){
    const age=state.time-previous.cue.at
    return me.credits>=gun.price&&age>=0&&age<4?previous:null
  }
  if(me.credits<gun.price)return previous
  if(balance==null||balance>=gun.price)return null
  const grant=rows.findLast(e=>e.delta>0&&e.balance>=gun.price&&e.balance-e.delta<gun.price&&
    e.t<=state.time&&state.time-e.t<4)
  return grant?{death:me.deaths,cue:{kind:'return',id:gun.id,name:gun.name,price:gun.price,
    at:grant.t,source:sourceOf(grant.reason),creditId:grant.id}}:null
}

export function createSavingsTracker(store) {
  let identity='',target='',priorBalance=null,lastId=-1,lastTick=-1,cue=null,groups=[]
  let returnVisit=null,upgradeShown=false
  const storageKey='siege.weaponSavings'
  function select(id) {
    target=targetWeapon(id)?.id??''
    cue=null
    returnVisit=null
    try{store?.()?.setItem(storageKey,JSON.stringify({identity,target}))}catch{}
  }
  function update(state,me) {
    const seat=JSON.stringify([state.matchId,me.id]),newSeat=identity!==seat
    if(newSeat){
      identity=seat;target='';cue=null;returnVisit=null;upgradeShown=false;groups=[];priorBalance=null;lastId=-1;lastTick=-1
      try{
        const record=JSON.parse(store?.()?.getItem(storageKey)??'null')
        if(record?.identity===identity)target=targetWeapon(record.target)?.id??''
      }catch{}
    }
    const status=savingsStatus(state,me,target)
    const freshTick=lastTick!==state.tick
    const rows=freshTick?creditRows(state,me).filter(row=>row.id>lastId):[]
    if(state.tick<lastTick)returnVisit=null
    returnVisit=target?null:fountainReturn(state,me,returnVisit,priorBalance,rows)
    if(freshTick){
      lastTick=state.tick
      if(rows.length)lastId=rows.at(-1).id
      for(const row of rows){
        if(row.delta>0&&row.reason==='Lane bounty'&&row.t>=state.time-4){
          const previous=groups.at(-1)
          if(previous&&row.t-previous.last<=1.5&&row.t-previous.first<=4){
            previous.last=row.t;previous.delta+=row.delta;previous.count++;previous.id=row.id
          }else groups.push({first:row.t,last:row.t,delta:row.delta,count:1,id:row.id})
        }
      }
      groups=groups.filter(g=>g.last>=state.time-3.5)
      const price=target?itemPrice(target,me.tradeValue):itemPrice('marksman',me.tradeValue)
      const upgrade=!target && me.tradeValue && me.primary?.id!=='marksman' && !me.reservedBuy &&
        !me.queuedBuy?.length && state.phase==='live' && !state.paused && !state.result &&
        me.hp>0 && me.credits>=price && me.connected!==false
      if(upgrade && !upgradeShown && priorBalance!==null && priorBalance<price){
        const grant=rows.findLast(e=>e.delta>0&&e.reason!=='refund'&&e.balance>=price&&e.balance-e.delta<price&&
          e.t<=state.time&&state.time-e.t<4)
        if(grant){
          upgradeShown=true
          cue={kind:'upgrade',at:grant.t,id:'marksman',name:WEAPONS.marksman.name,price,source:sourceOf(grant.reason),creditId:grant.id}
        }
      }else if(status?.status==='affordable'&&priorBalance!==null&&priorBalance<price){
        const crossing=rows.findLast(e=>e.delta>0&&Number.isFinite(e.balance)&&e.balance>=price&&e.balance-e.delta<price)
        cue={at:state.time,id:target,source:crossing?sourceOf(crossing.reason):'other',creditId:crossing?.id}
      }else if(status?.status!=='affordable'&&!(upgrade&&cue?.kind==='upgrade'&&cue.price===price))cue=null
      priorBalance=me.credits
    }
    const live=state.phase!=='ended'&&!state.result&&state.mode!=='range'
    const activeCue=cue&&state.time-cue.at<=4?cue:returnVisit?.cue
    return {target,status,lane:live?groups.at(-1):null,cue:live?activeCue??null:null}
  }
  return {select,update}
}
