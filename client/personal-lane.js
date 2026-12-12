// A private choice of road. Only use the participant's public structures,
// friendly units in this picture and the actual route for the compass.
import {projectLane} from '../game/bot-routes.js'
import {FOUNTAIN_RUN} from '../game/fountain-run.js'
import {cryRules} from '../game/battle-cry.js'
import {LANES} from '../game/map.js'
import {laneLabel,orderLanes} from './lane-map.js'
import {routeHeading} from './overhead-look.js'

// Follow the same public gate sequence the escort must clear. The two
// inner towers belong to the whole base, even though their lane tag is Mid.
export function baseGoal(state,team,lane){
  if(state.variant!=='ancient-assault')return
  const foes=state.structures.filter(b=>b.team!==team)
  const racks=foes.filter(b=>b.lane===lane&&b.type==='barracks')
  if(racks.length!==2)return
  const standing=racks.filter(b=>b.hp>0)
  if(standing.length)return {point:weakest(standing),kind:'racks',left:standing.length}
  const inner=foes.filter(b=>b.type==='tower'&&b.tier===4&&b.hp>0)
  if(inner.length)return {point:weakest(inner),kind:'inner',left:inner.length}
  const site=state.sockets?.find(b=>b.team!==team&&b.ancientHp>0)
  if(site)return {point:site,kind:'ancient'}
}
function weakest(rows){
  return rows.sort((a,b)=>Number(!!b.shieldOpen)-Number(!!a.shieldOpen)||a.hp-b.hp)[0]
}
function baseHint(goal,es){
  const b=goal.point
  if(goal.kind==='ancient'){
    const health=Math.ceil(100*b.ancientHp/b.ancientMaxHp)+'%'
    const need=b.ancientAwaitingWave?(es?'Trae otra oleada':'Bring a newer wave'):
      b.shieldOpen?(es?'Abierto':'Open'):(es?'Escolta la oleada':'Escort the wave')
    return (es?'Ancestro ':'Ancient ')+health+' · '+need
  }
  const label=goal.kind==='inner'?(es?'Torres interiores':'Inner towers'):(es?'Cuarteles':'Barracks')
  return label+' · '+goal.left+(es?' en pie':' left')+' · '+(b.shieldOpen?(es?'Abierto':'Open'):(es?'Escolta':'Escort'))
}

export function personalOrder(state,owner,lane){
  if(!orderLanes(state).includes(lane)||!state?.structures||owner?.id!==state.observerId||
    !owner?.connected||owner.hp<=0||state.phase!=='live'||state.result||state.paused)return null
  const standing=state.structures.filter(t=>t.type==='tower'&&t.lane===lane&&t.hp>0&&t.tier<=3)
  const home=standing.filter(t=>t.team===owner.team&&t.shieldOpen).sort((a,b)=>b.tier-a.tier)[0]
  const away=standing.filter(t=>t.team!==owner.team).sort((a,b)=>a.tier-b.tier)[0]
  const base=!home&&!away&&baseGoal(state,owner.team,lane)
  const target=home||away||base?.point||LANES[lane].at(owner.team?0:-1)
  return {lane,kind:home?'defend':'push',personal:true,x:target.x,z:target.z,tower:home||away,...(base?{base}:{})}
}

export function privateLane(){
  let pin
  function read(state,owner){
    return pin&&state?.matchId===pin.match&&owner?.id===pin.id&&owner.team===pin.team?pin.lane:null
  }
  function choose(state,owner,lane){
    if(lane===null){pin=null;return true}
    if(!personalOrder(state,owner,lane))return false
    pin={match:state.matchId,id:owner.id,team:owner.team,lane}
    return true
  }
  return {read,choose}
}

export function roadCard(state,owner,travel,overhead,es,mapKey){
  const pinned=travel?.pinned(state,owner)
  const lane=travel?.lane||pinned
  if(!lane||travel.bell||owner.flashUntil>state.time)return null
  const call=personalOrder(state,owner,lane)
  if(!call)return null
  const heading=routeHeading(owner,travel.route)
  if(travel.engine){
    const c=state.creeps?.find(c=>c.id===travel.engine&&c.team===owner.team&&c.hp>0&&c.bellEngine)
    if(!c)return null
    return {title:(es?'Máquina · ':'Engine · ')+laneLabel(lane,es),kind:'push',members:[],
      hint:Math.ceil(Math.hypot(c.x-owner.x,c.z-owner.z))+' m · '+Math.ceil(c.hp)+(es?' PV':' HP'),
      angle:heading===null?null:heading-(overhead?0:owner.yaw)}
  }
  const title=(pinned===lane?(es?'Mi carril':'My lane'):(es?'En ruta':'Running'))+' · '+laneLabel(lane,es)
  const t=call.tower
  const wave=state.creeps?.filter(c=>c.team===owner.team&&c.hp>0&&c.lane===lane)||[]
  const gaps=wave.map(c=>Math.hypot(c.x-owner.x,c.z-owner.z))
  const close=gaps.filter(d=>d<=10).length
  const post=t&&'T'+t.tier+' · '+Math.ceil(100*t.hp/t.maxHp)+'%'
  let hint=post?(call.kind==='defend'?(es?'Protege ':'Protect '):t.shieldOpen?(es?'Abierta ':'Open '):(es?'Escolta a ':'Escort to '))+post:
    (es?'Entra en la base':'Enter their base')
  if(call.base)hint=baseHint(call.base,es)
  else if(call.kind==='push'&&!t?.shieldOpen&&wave.length){
    const gap=Math.ceil(Math.min(...gaps))
    if(close)hint=es?close+(close===1?' tropa':' tropas')+' · Avanza':close+(close===1?' troop':' troops')+' · Push'
    else if(travel.lane)hint=(es?'Oleada aliada · ':'Allied wave · ')+gap+' m'
  }
  // Warn from the same participant rows used to stop travel. This gives
  // no bearing, new sight or information about anyone beyond those rows.
  const closeTo=(row,r)=>row.team!==owner.team&&row.hp>0&&Math.hypot(row.x-owner.x,row.z-owner.z)<r
  if(travel.lane&&(state.players?.some(p=>closeTo(p,31))||state.creeps?.some(c=>closeTo(c,21))||
     state.structures.some(t=>t.type==='tower'&&closeTo(t,25))))
    hint=es?'Prepárate para moverte':'Get ready to take over'
  if(pinned===lane&&!travel.lane)hint+=' · '+mapKey
  return {title,hint,members:[],angle:heading===null?null:heading-(overhead?0:owner.yaw),kind:call.kind}
}

// Regulate a voluntary push using the front rank of nearby friendly troops.
// Stay a few steps back at marching speed. The real movement controller still
// handles terrain, acceleration, collisions and the speed of an active Rush.
export function escortStep(state,owner,at,lane,move){
  if(!move||!['ancient-assault','tower-race'].includes(state.variant))return move
  const nearby=state.creeps.filter(c=>c.team===owner.team&&c.lane===lane&&c.hp>0&&Math.hypot(c.x-at.x,c.z-at.z)<13)
  if(!nearby.length)return move
  const path=LANES[lane],sign=owner.team?-1:1
  const here=projectLane(path,at)
  if(here.distance>8)return move
  let lead=-Infinity
  for(const unit of nearby)lead=Math.max(lead,sign*(projectLane(path,unit).progress-here.progress))
  if(lead< -2)return move
  const speed=owner.fountainRun?.until>state.time?FOUNTAIN_RUN.speed:owner.rushUntil>state.time?cryRules.heroSpeed:4.8
  const scale=Math.max(0,Math.min(1,(lead-1)*1.15/speed))
  return scale===1?move:{mx:move.mx*scale,mz:move.mz*scale}
}
