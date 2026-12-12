import {fieldMatch} from './encounters.js'
import {midRush} from './tower-race.js'

const roads=['top','mid','bottom']
const enabled=g=>fieldMatch(g.options)&&['ancient-assault','tower-race'].includes(g.options.variant)

// Only direct hits have unambiguous controller credit. An ability can arrive
// after a controller change. Troops, orbs, shields and the two base towers
// do not enter a lane total. Never send this history in a live picture.
export function recordLaneHit(g,p,target,before,attack){
  if(p.kind!=='player'||p.bot||!p.connected||attack==='orb'||!enabled(g)||
     !roads.includes(target.lane)||before<=target.hp)return
  const tower=target.kind==='structure'&&target.type==='tower'&&[1,2,3].includes(target.tier)
  if(!tower&&!(target.kind==='creep'&&target.hp===0))return
  const book=p._laneRecord??={}
  const row=book[target.lane]??={damage:0,finishes:0}
  if(tower){
    row.damage+=before-target.hp
    row.hit??={at:g.time,tick:g.tick,tier:target.tier,amount:before-target.hp}
  }else{
    row.finishes++
    row.finish??={at:g.time,tick:g.tick}
  }
}

export function finalRoads(g,p){
  if(g.phase!=='ended'||p.bot||!enabled(g))return null
  return (midRush(g.options)?['mid']:roads).map(lane=>{
    const item=p._laneRecord?.[lane]
    const play=item?.hit??item?.finish
    return {lane,damage:item?.damage??0,finishes:item?.finishes??0,...(play?{play:{...play}}:{})}
  })
}
