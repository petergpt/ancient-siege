// A short mirror match using the same movement, visibility, equipment and
// damage rules as the lane fights. Distances are along the Mid river crossing.
import {LANES,laneAt,canStand,heightAt} from './map.js'
import {initCombat,tickCombat,WEAPONS,visibleEntity} from './combat.js'
import {tickBots} from './bots.js'

export const DUEL_TARGET=3
export const DUEL_SECONDS=90
const rounds=[
  ['rifle',82,22], ['smg',86,12], ['heavy',82,16],
  ['carbine',78,25], ['marksman',80,32]
]

function openingPositions(g,from,span){
  // Both banks use the same seeded lateral displacement. Vary the sightline
  // without dropping anyone behind a pillar, clipping a bank or exposing a
  // hidden rival. The centre line is a tested fallback on every round.
  const offset=(g.rng()<.5?-1:1)*(.8+g.rng()*1.8)
  for(const side of [offset,-offset,0]){
    const at=[laneAt(LANES.mid,from,side),laneAt(LANES.mid,from+span,-side)]
    if(!at.every(({x,z})=>canStand(x,z,.42,g.structures)))continue
    const [a,b]=at.map((point,i)=>({...g.players[i],...point,hp:100,crouched:false,y:heightAt(point.x,point.z)}))
    if(visibleEntity(g,a,b)&&visibleEntity(g,b,a))return at
  }
  return [laneAt(LANES.mid,from),laneAt(LANES.mid,from+span)]
}

function startRound(g) {
  const duel=g.duel
  const [weapon,from,span]=rounds[duel.round++]
  const spec=WEAPONS[weapon]
  const side=(duel.round-1)%2
  const totals=g.players.map(p=>({kills:p.kills,deaths:p.deaths,assists:p.assists,shotSerial:p.shotSerial}))
  g.effects=[]
  g.sightings=[{},{}]
  g.inputs={}
  const at=openingPositions(g,from,span)
  g.players=g.players.map(p=>{
    const {id,kind,team,faction,role,name,callsign,bot,connected}=p
    const seat={id,kind,team,faction,role,name,callsign,bot,connected,input:{seq:p.input?.seq??-1},...at[side^team]}
    // Give the bot fresh perception and a fresh reaction window. The local
    // host holds an owner reference, so keep that seat's identity stable.
    if(bot)return seat
    for(const key of Object.keys(p))delete p[key]
    return Object.assign(p,seat)
  })
  initCombat(g)
  g.combatPulse=Math.floor(g.time/30)
  for (const [i,p] of g.players.entries()) {
    const other=g.players[1-i]
    Object.assign(p,totals[i],{slot:spec.slot,weapon,credits:0,ack:p.input.seq})
    p[spec.slot]={id:weapon,mag:spec.mag,reserve:spec.reserve,groundTime:20}
    // Face the crossing, with a small correction to make before the first hit.
    const direction=laneAt(LANES.mid,(i^side)?from:from+span)
    p.yaw=Math.atan2(direction.x-p.x,p.z-direction.z)
    p.pitch=Math.atan2(other.y-p.y-.38,Math.hypot(other.x-p.x,other.z-p.z))
    Object.assign(p.input,{yaw:p.yaw,pitch:p.pitch,mx:0,mz:0})
    g.inputs[p.id]=p.input
  }
  g._duelHits=[0,0]
  g._duelStart=totals.map(t=>t.shotSerial)
  // The overhead framing uses the map's fixed opening, never a tracked opponent.
  const crossing=Object.freeze({x:(at[0].x+at[1].x)/2,z:(at[0].z+at[1].z)/2,span,
    width:Math.abs(at[1].x-at[0].x),depth:Math.abs(at[1].z-at[0].z)})
  Object.assign(duel,{readyAt:g.time+(duel.round===1?3:2),weapon,transferTick:g.tick,crossing})
  delete duel.nextRoundAt
}

export function seatDuel(g,owner){
  if(g.duel || owner.bot || g.options.mode!=='duel')return
  g.players=g.players.filter(p=>p.role===owner.role)
  g.phase='live'
  g.time=0
  // Don't spend the opening countdown on shader compilation or mouse setup.
  g.soloOpeningPending=true
  g.duel={round:0,target:DUEL_TARGET,endsAt:DUEL_SECONDS,scores:[0,0],lastWinner:null,rounds:[]}
  startRound(g)
}

export function duelView(g){
  // Freeze completed results once. Live hit information stays private until
  // the round is over, even when an unsighted shot connects through cover.
  return {...g.duel,scores:[...g.duel.scores],rounds:[...g.duel.rounds]}
}

function recordRound(g,winner){
  const d=g.duel
  const stats=g.players.map(p=>Object.freeze({shots:p.shotSerial-g._duelStart[p.team],hits:g._duelHits[p.team]}))
  d.rounds.push(Object.freeze({weapon:d.weapon,winner,stats:Object.freeze(stats),
    duration:Math.max(0,Math.round((g.time-d.readyAt)*10)/10)}))
}

export function tickDuel(g,dt) {
  const d=g.duel
  if(!d || g.soloOpeningPending)return
  if(d.nextRoundAt!=null){
    // Keep the point on screen if there is no time left for another exchange.
    if(g.time>=d.nextRoundAt && g.time+2<d.endsAt)startRound(g)
  }else if(g.time<d.readyAt){
    for(const p of g.players){
      const {seq,yaw,pitch,fire}=p.input
      if(Number.isFinite(yaw))p.yaw=yaw
      if(Number.isFinite(pitch))p.pitch=pitch
      p.ack=seq
      p._firstFireTick=g.tick+1
      p._blockedFirePress=seq
      p._waitForFireRelease=!!fire
    }
  }else{
    tickBots(g,dt)
    for(const p of g.players){
      // No spending, orders or trips to the fountain between exchanges.
      const {seq,mx,mz,yaw,pitch,fire,scope,walk,crouch,jump,reload,tool,slot,firePress,firePressTick,viewTime}=p.input
      p.input=g.inputs[p.id]={seq,mx,mz,yaw,pitch,fire,scope,walk,crouch,jump,reload,tool,slot,firePress,firePressTick,viewTime}
    }
    g.combatPulse=Math.floor(g.time/30)
    tickCombat(g,dt,false)
    const fallen=g.players.find(p=>p.hp<=0)
    if(fallen){
      d.lastWinner=1-fallen.team
      d.scores[d.lastWinner]++
      recordRound(g,d.lastWinner)
      // Leave the final hit visible before cutting to the opposite bank.
      if(d.scores[d.lastWinner]<d.target)d.nextRoundAt=g.time+.65
    }
  }
  if(g.time>=d.endsAt || d.scores.some(n=>n>=d.target)){
    if(d.rounds.length<d.round && g.time>d.readyAt)recordRound(g,null)
    const [a,b]=d.scores
    g.end({winner:a===b?null:Number(b>a),reason:'river duel',duel:duelView(g)})
  }
}
