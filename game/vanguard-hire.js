// One public, five-minute team choice funded by a single living player.
// Full formations get their money back without displacing normal infantry.
import {assaultMatch,MATCH_TIME_LIMIT} from './encounters.js'
import {vanguardLane} from './vanguard.js'
import {bellRoad,bellRoads} from './bell-orders.js'

export const HIRE=Object.freeze({interval:300,lead:45,report:15,price:1500})

export function readHire(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==2||
     !Number.isSafeInteger(value.at)||value.at<=0||value.at>=MATCH_TIME_LIMIT||
     value.at%HIRE.interval||!bellRoads.includes(value.lane))return null
  return {at:value.at,lane:value.lane}
}
function nextWindow(g){
  if(g.phase!=='live'||g.result||!assaultMatch(g.options))return 0
  const at=(Math.floor(g.time/HIRE.interval)+1)*HIRE.interval
  return at>0&&at<MATCH_TIME_LIMIT&&g.time>=at-HIRE.lead?at:0
}

export function orderVanguard(g,p,value,credit){
  const request=readHire(value)
  if(!request||request.at!==nextWindow(g)||g.paused||!p?.connected||p.hp<=0||
     p.credits-(p._fieldOrder?.cost??0)<HIRE.price||!g.players.includes(p))return false
  const {at,lane}=request
  if(g._hires?.at!==at)g._hires={at,teams:[null,null]}
  if(g._hires.teams[p.team])return false
  g._hires.teams[p.team]={lane,buyer:p.id}
  credit(g,p,-HIRE.price,'Vanguard hire')
  return true
}

export function vanguardHireView(g,me){
  if(!assaultMatch(g.options))return {}
  if(g.phase!=='live'||g.result)return {vanguardHire:null}
  const last=g._hires,offer=nextWindow(g)
  const at=offer||(last&&g.time>=last.at&&g.time<last.at+HIRE.report?last.at:0)
  // Explicit null clears the prior top-level value from a delta client.
  if(!at)return {vanguardHire:null}
  const teams=(last?.at===at?last.teams:[null,null]).map(slot=>slot&&{
    lane:slot.lane,...(slot.launched!==undefined?{launched:slot.launched}:{})
  })
  return {vanguardHire:{at,regular:vanguardLane(at),price:HIRE.price,teams,
    ...(offer&&me?._fieldOrder?{reserved:me._fieldOrder.cost}:{})}}
}

// Calling this only from the authoritative horn keeps reservations, team
// caps and the join clock independent of the client and of frame rate.
export function settleVanguard(g,at,team,lane,space,credit){
  if(g._hires?.at!==at)return false
  const slot=g._hires.teams[team]
  if(slot?.lane!==lane||slot.launched!==undefined)return false
  slot.launched=space
  if(!space)credit(g,g.players.find(p=>p.id===slot.buyer),HIRE.price,'Vanguard refund')
  return space
}

export function hireForBotTeams(g,credit){
  // All-bot sides can coordinate using public tower HP. Never spend a human
  // teammate's decision or inspect a hidden camp, player or enemy wave.
  if(g.time<HIRE.interval-12||g.tick%64!==0)return
  const at=nextWindow(g)
  if(!at||g.time<at-12)return
  for(const team of [0,1]){
    if(g._hires?.at===at&&g._hires.teams[team])continue
    const side=g.players.filter(p=>p.team===team)
    if(side.some(p=>!p.bot))continue
    const buyer=side.filter(p=>p.connected&&p.hp>0&&p.credits>=HIRE.price)
      .sort((a,b)=>b.credits-a.credits)[0]
    if(!buyer)continue
    const roads=bellRoads.map(lane=>{
      const {front,exposed,full}=bellRoad(g,team,lane)
      const nearby=front&&side.some(p=>p.hp>0&&Math.hypot(p.x-front.x,p.z-front.z)<30)
      const score=(front?1-front.hp/front.maxHp:1)+(nearby?.7:0)+(exposed?.65:0)+
        (lane===vanguardLane(at)?.4:0)
      return {lane,score,full}
    }).filter(row=>!row.full).sort((a,b)=>b.score-a.score)
    if(roads.length)orderVanguard(g,buyer,{lane:roads[0].lane,at},credit)
  }
}
