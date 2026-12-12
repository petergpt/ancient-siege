import {assaultMatch} from './encounters.js'
import {FOUNTAINS} from './map.js'
import {earnMatchXp} from './match-xp.js'
import {aidPaid} from './support-feedback.js'

export const AID=Object.freeze({price:900,heal:30,threshold:70,quiet:4,cooldown:60})
const live=g=>assaultMatch(g.options)&&g.phase==='live'&&!g.result&&!g.paused
const outside=p=>Math.hypot(p.x-FOUNTAINS[p.team].x,p.z-FOUNTAINS[p.team].z)>7
const available=(p,time)=>p.connected && !p._aid && !(p._aidUntil>time)

export function readAid(value){
  if(!value || typeof value.target!=='string'||!/^p[0-9]$/.test(value.target)||
     !Number.isSafeInteger(value.revision)||value.revision<0)return null
  return {target:value.target,revision:value.revision}
}

// A kit belongs to the seat like its equipped gear. Credit a personal rescue
// only if the sponsor is still the same participant when the kit pays out.
export function changeAidOwner(g,p){
  p._aidOwner=(p._aidOwner??0)+1
  p._aidRevision=(p._aidRevision??0)+1
  p._aidFloor=g.events?.at(-1)?.id??0
  delete p._aidReceipt
}

export function seesAidEvent(frame,e,viewer){
  // A new controller inherits gear, never praise for the former controller.
  // Drop a stale name if either seat has changed since this receipt.
  if(e.id<=(frame.players.get(e.actor)?._aidFloor??0)||
     e.id<=(frame.players.get(e.target)?._aidFloor??0))return false
  return e.target===viewer.id || (e.actor===viewer.id && e.sameSponsor!==false)
}

export function requestAid(g,p,order,seq,changeCredits){
  const target=g.players.find(q=>q.id===order.target)
  const receipt=status=>(p._aidReceipt={inputSeq:seq,at:g.time,target:order.target,status})
  if(!live(g)||!p.connected||p.hp<=0||!target||target===p||target.team!==p.team)return receipt('unavailable')
  if(!available(target,g.time)||order.revision!==(target._aidRevision??0))return receipt('changed')
  if(p.credits<AID.price)return receipt('funds')
  changeCredits(g,p,-AID.price,'field aid')
  target._aid={actor:p.id,owner:p._aidOwner??0}
  target._aidRevision=(target._aidRevision??0)+1
  g.emit('field_aid',{actor:p.id,target:target.id,cost:AID.price})
  return receipt('sent')
}

// Read after combat so a hit from a later seat resets the same clock.
// The first safe instant may precede the order. Never heal a fallen seat.
export function tickAid(g){
  if(!live(g))return
  for(const p of g.players){
    if(!p._aid||!p.connected||!(p.hp>0&&p.hp<=AID.threshold)||!outside(p)||
       g.time-Math.max(p.lastDamaged,p.lastFired)<AID.quiet)continue
    const {actor,owner}=p._aid
    const sponsor=g.players.find(q=>q.id===actor)
    const sameSponsor=!!sponsor&&(sponsor._aidOwner??0)===owner
    delete p._aid
    p._aidUntil=g.time+AID.cooldown
    const amount=Math.min(p.maxHp-p.hp,AID.heal)
    p.hp+=amount
    g.emit('field_aid_heal',{actor,target:p.id,amount,sameSponsor})
    if(amount>0&&sameSponsor&&sponsor!==p&&sponsor.team===p.team){
      aidPaid(g,sponsor,p,amount)
      earnMatchXp(g,sponsor,'heal','heal:'+p.id)
    }
  }
}

// Read only friendly health, inventory and position. Once every five seconds
// each side's richest eligible bot funds one injured teammate, keeping enough
// for its own next purchase. Ties follow seat order. No random draws.
export function botAidOrders(g){
  if(g.tick%320 || !live(g))return
  for(const team of [0,1]){
    const allies=g.players.filter(p=>p.team===team&&p.connected&&p.hp>0)
    const donors=allies.filter(p=>p.bot&&p.primary&&p.credits>=AID.price+1800&&!p.input.buy)
      .sort((a,b)=>b.credits-a.credits)
    if(!donors.length)continue
    const hurt=allies.filter(p=>p.hp<=AID.threshold&&available(p,g.time)&&outside(p)).sort((a,b)=>a.hp-b.hp)
    for(const target of hurt){
      const donor=donors.find(p=>p!==target)
      if(!donor)continue
      donor.input.fieldAid={target:target.id,revision:target._aidRevision??0}
      break
    }
  }
}

export function aidView(g,me){
  if(!assaultMatch(g.options))return {}
  const members={}
  for(const p of g.players){
    if(p.team!==me.team)continue
    const row={revision:p._aidRevision??0}
    if(p._aid){
      row.held=true
      const source=g.players.find(q=>q.id===p._aid.actor)
      if((source?._aidOwner??0)===p._aid.owner)row.actor=p._aid.actor
    }else if(p._aidUntil>g.time)row.readyAt=p._aidUntil
    members[p.id]=row
  }
  return {fieldAid:{members,...(me._aidReceipt?{receipt:me._aidReceipt}:{})}}
}
