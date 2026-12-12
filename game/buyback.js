import {assaultMatch,MATCH_TIME_LIMIT} from './encounters.js'

export const buybackRules=Object.freeze({cost:2400,delay:2,minSaved:3})

// Only playable time counts if the ordinary return falls beyond the horn.
export function buybackSavings(now,respawnAt){
  return Number.isFinite(respawnAt)?Math.max(0,Math.min(respawnAt,MATCH_TIME_LIMIT)-now-buybackRules.delay):0
}

export function readBuyback(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==1||
      !Object.hasOwn(value,'death')||!Number.isSafeInteger(value.death)||value.death<1)return null
  return {death:value.death}
}

// Check at admission and again at execution. A buffered press sent before
// the death, on another life or during an Aegis reform cannot purchase time.
export function currentBuybackDeath(g,p,request){
  return assaultMatch(g.options)&&g.phase==='live'&&!g.paused&&!g.result&&p?.connected===true&&
    p.hp<=0&&p.deaths>0&&p.deaths===request?.death&&!p.reforming&&!(p.reviveAt>g.time)&&
    !(p.aegisUntil>g.time)&&Number.isFinite(p.respawnAt)&&p.respawnAt>g.time
}

export function buybackOffer(g,p,validateBasket){
  if(!assaultMatch(g.options)||g.phase!=='live'||g.result||!(p.hp<=0))return null
  const {cost,minSaved}=buybackRules
  let reason=null
  if(p.buyback)reason='used'
  else if(p.reforming||p.reviveAt>g.time||p.aegisUntil>g.time)reason='aegis'
  else if(!currentBuybackDeath(g,p,{death:p.deaths})||buybackSavings(g.time,p.respawnAt)<minSaved)reason='late'
  else if(!Number.isFinite(p.credits)||p.credits<cost)reason='funds'
  else if(p.queuedBuy?.length&&validateBasket(g,{...p,credits:p.credits-cost},p.queuedBuy).error)reason='order'
  return {ready:reason===null,reason}
}

// Spend only when the team can see a credible breach and needs another
// defender. A shared wave report can warn of the approaching push before
// the shield opens. The last inner tower gives one earlier chance to help.
export function botBuybackEmergency(g,p){
  if(!p.bot||p._vacatedPrivateSeat||p.buyback||p.credits<buybackRules.cost||
     !currentBuybackDeath(g,p,{death:p.deaths})||
     buybackSavings(g.time,p.respawnAt)<buybackRules.minSaved)return false
  const home=g.sockets.find(s=>s.team===p.team)
  if(!home?.ancientPhase)return false
  const near=(a,meters)=>Math.hypot(a.x-home.x,a.z-home.z)<=meters
  if(home.exposed){
    if(!home.shieldOpen&&!Object.values(g.waveFronts?.[p.team]??{}).some(front=>
      front.team===1-p.team&&front.ends>g.time&&near(front,25)))return false
  }else{
    const inner=g.structures.filter(s=>s.team===p.team&&s.tier===4&&s.hp>0)
    if(inner.length!==1||!inner[0].shieldOpen||inner[0].hp>inner[0].maxHp*.4)return false
  }
  // Public allied positions and return clocks suffice. Do not inspect
  // anyone's private pad choice or the positions of unseen attackers.
  let defenders=0
  for(const ally of g.players){
    if(ally.team!==p.team||ally===p)continue
    if(ally.buyback?.at>g.time-15)return false
    if(ally.connected&&(ally.hp>0?near(ally,27):ally.respawnAt>g.time&&ally.respawnAt<=g.time+3))
      defenders++
  }
  return defenders<2
}

export function requestBuyback(g,p,request,validateBasket,spend){
  if(!currentBuybackDeath(g,p,request)||!buybackOffer(g,p,validateBasket)?.ready||
     (p.bot&&!botBuybackEmergency(g,p)))return false
  // The normal reinforcement step remains the only spawn path. It settles
  // the intact order, loan election and retained equipment at the fountain.
  spend(g,p,-buybackRules.cost,'buyback')
  const respawnAt=g.time+buybackRules.delay
  p.buyback={at:g.time,death:p.deaths,respawnAt}
  p.respawnAt=respawnAt
  p.respawnPad='fountain'
  p._forwardReservation=null
  p.reinforcement={requested:'fountain',destination:'fountain',status:'selected',respawnAt}
  g.emit('buyback',{actor:p.id,team:p.team,respawnAt})
  return true
}
