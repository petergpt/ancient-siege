import {rallyRules as r} from '../game/hero-talents.js'
import {laneLabel} from './lane-map.js'
import {eyeHeight,sightClear} from '../game/sight.js'

export function reinforcementDescription(es=false){
  return es
    ? `En Talentos, cambia un uso de habilidad por una baliza junto a tu oleada (máx. ${r.reach} m). Si ambas resisten ${r.hold} s, llegan dos soldados. La habilidad tarda ${r.cooldown} s en volver.`
    : `In Talents, trade one ability use for a beacon beside your wave (within ${r.reach} m). If both survive ${r.hold} s, two soldiers join. Your ability returns after ${r.cooldown} s.`
}
export function rallyGuide(es){
  return es
    ? `Mantén vulnerable una torre. La baliza marca la oleada aliada disponible más cercana a la vista (máx. ${r.reach} m). En ${r.hold} s llegan dos soldados si queda un súbdito de esa oleada a ${r.escort} m o menos. Un disparo rompe la baliza. Un intento por oleada y carril. Recuperas tu habilidad en ${r.cooldown} s aunque falle.`
    : `Keep a tower vulnerable. The beacon marks the nearest eligible allied wave in sight within ${r.reach} m. In ${r.hold} s two soldiers join if one wave member remains within ${r.escort} m. One shot breaks the beacon. One attempt per lane per wave. Your ability returns after ${r.cooldown} s even if interrupted.`
}
export const beaconName=es=>es?'Baliza de refuerzo':'Reinforcement beacon'
export function rallyReceipt(call,time,es,history=false){
  if(!call)return ''
  const issues={
    near:['Need a wave in sight','Busca una oleada a la vista'],
    used:['Already called this wave','Oleada ya usada'],
    full:['Lane full','Carril lleno'],
    broken:['Beacon broken','Baliza destruida'],
    lost:['Wave out of reach or lost','Oleada perdida o lejos'],
    blocked:['No room to join','Sin espacio para llegar'],
    joined:['+2 soldiers','+2 soldados']
  }
  if(call.issue)return issues[call.issue][+es]+(call.issue==='near'?' · '+r.reach+' m':'')
  const lane=call.lane?' · '+laneLabel(call.lane,es):''
  if(call.status==='pending'){
    const left=Math.max(0,Math.ceil(call.until-time))+' s'
    return (es?'Protege la baliza':'Guard beacon')+' ('+laneLabel(call.lane,es)+', '+left+')'
  }
  if(!call.status||(!history&&time-call.at>=4))return ''
  return issues[call.status][+es]+lane
}

export function rallyLine(state,p,es){
  const call=p.matchXp?.reinforcement
  const text=rallyReceipt(call,state.time,es)
  if(text&&!call.issue)return {text,gain:call.status==='joined'}
  // The server already requires personal sight of a rival beacon. Keep the
  // prompt local to the fight and in front of the operator in either camera.
  let ally
  for(const e of state.effects??[]){
    if(e.kind!=='beacon'||e.ends<=state.time||p.flashUntil>state.time)continue
    const x=e.x-p.x,z=e.z-p.z,d=Math.hypot(x,z)
    if(d>32||x*Math.sin(p.yaw)-z*Math.cos(p.yaw)<d*.5)continue
    if(e.team===p.team){
      if(d<=18&&sightClear(state,{...p,y:p.y+eyeHeight(p)},{...e,y:e.y+r.height/2}))ally=e
      continue
    }
    return {text:(es?'Rompe la baliza rival':'Break enemy beacon')+' · '+Math.ceil(e.ends-state.time)+' s',gain:false}
  }
  if(text)return {text,gain:false}
  if(call?.armed)return {text:call.targetLane?
    (es?'Reforzar ':'Reinforce ')+laneLabel(call.targetLane,es)+' · +2':
    (es?'Próximo uso · Oleada a ':'Next cast · Wave within ')+r.reach+' m',gain:false}
  return ally?{text:(es?'Protege la baliza aliada':'Guard allied beacon')+' · '+Math.ceil(ally.ends-state.time)+' s',gain:false}:null
}
