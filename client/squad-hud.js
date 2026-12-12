// Public roster only. No extrapolation of enemy movement, health or location.
import {roadCard} from './personal-lane.js'
import {routeHeading} from './overhead-look.js'
import {joinedRally} from '../game/wave-rally.js'
import {LANES,laneAt} from '../game/map.js'
import {projectLane} from '../game/bot-routes.js'
import {activeOrder,atHomePost,homeText,orderLanes,orderText} from './lane-map.js'
import {replyHint} from './squad-replies.js'
import {pushText} from './push-window.js'
const tiles={scout:0,warden:25,medic:50,quartermaster:75,trickster:100}
const orders={
  en:{push:'Push',defend:'Defend',group:'Group up',contact:'Contact',mid:'Mid',top:'Top',bottom:'Bottom'},
  es:{push:'Avanza',defend:'Defiende',group:'Reunirse',contact:'Contacto',mid:'Central',top:'Superior',bottom:'Inferior'}
}

export function squadCall(state,owner,overhead,es) {
  const call=activeOrder(state,owner.team)
  if(!call || state.phase!=='live' || state.paused || state.result || owner.hp<=0 || owner.flashUntil>state.time ||
      owner.id!==state.observerId || call.until<=state.time)return null
  const members=state.players.filter(p=>p.team===owner.team && p.alive!==false &&
    (call.members.includes(p.id) || call.joined?.includes(p.id)))
  if(!members.length && !call.call)return null
  const labels=orders[es?'es':'en']
  const push=pushText(call,es)
  const title=call.rally?orderText(call,es):push||homeText(call,es)||[labels[call.kind],labels[call.lane]].filter(Boolean).join(' ')
  const distance=Math.hypot(owner.x-call.x,owner.z-call.z)
  // On a bent lane point along its next leg, so Top and Bottom don't both
  // direct the player straight through the forest from the fountain.
  let target=call
  const path=LANES[call.lane]
  if(path && !call.home && distance>16){
    const here=projectLane(path,owner).progress,there=projectLane(path,call).progress
    target=laneAt(path,here+Math.sign(there-here)*Math.min(14,Math.abs(there-here)))
  }
  const angle=distance<4||atHomePost(call,owner)?null:Math.atan2(target.x-owner.x,owner.z-target.z)-(overhead?0:owner.yaw)
  return {title,members,angle,kind:call.kind,...(push?{stage:call.push.stage}:{}),...(call.call?{replies:call}:{})}
}
function face(node,player){
  node.style.backgroundPosition=(tiles[player.role]??0)+'% '+(player.team?100:0)+'%'
}
// Each group is one lane from its outer tower inwards. The last two
// segments are the inner towers. Use only public building information.
export function towerSegments(state,team) {
  const towers=(state.structures??[]).filter(s=>s.type==='tower' && s.team===team)
  const segments=[]
  for(const lane of orderLanes(state)){
    for(let tier=1;tier<=3;tier++)segments.push(towers.find(t=>t.tier===tier&&t.lane===lane))
  }
  segments.push(...towers.filter(t=>t.tier===4))
  return segments.map(t=>!t?.hp?0:t.shieldOpen?-1:Math.max(1,Math.round(10*t.hp/t.maxHp)))
}
function updateTowers(row,values){
  let strip=row.querySelector('.tower-track')
  const stamp=values.join(',')
  if(strip?.dataset.state===stamp)return
  if(!strip){strip=document.createElement('span');strip.className='tower-track';row.append(strip)}
  strip.dataset.state=stamp
  strip.replaceChildren(...values.map(value=>{
    const segment=document.createElement('b')
    if(value<0)segment.className='exposed'
    segment.style.setProperty('--left',(value<0?100:value*10)+'%')
    return segment
  }))
}
export function squadHud(id) {
  const rack=[id('rad-lineup'),id('dire-lineup')], strip=id('squad-call')
  let roster,signal
  return (state,me,picture,language,hide,travel)=>{
    const key=state.players.map(p=>p.team+p.role+Number(p.alive??p.hp>0)+(p.id===me.id?'*':'')).join('|')
    if(key!==roster){
      roster=key
      for(const [team,row] of rack.entries()){
        row.replaceChildren(...state.players.filter(p=>p.team===team).map(p=>{
          const tile=document.createElement('i')
          face(tile,p)
          tile.classList.toggle('out',!(p.alive??p.hp>0))
          tile.classList.toggle('mine',p.id===me.id)
          return tile
        }))
      }
    }
    if(state.structures?.length)for(const [team,row] of rack.entries())updateTowers(row,towerSegments(state,team))
    const invited=state.squadCall?.rally&&!joinedRally(state,me)&&!state.squadCall.declined.includes(me.id)
    const rally=travel?.rally||state.squadCall?.rally&&!travel?.lane&&(invited||travel?.choice?.(state,me)?.rally)
    const road=hide||rally?null:roadCard(state,me,travel,picture?.overhead,language==='es',id('map-key')?.textContent)
    const current=hide?null:road||squadCall(state,me,picture?.overhead,language==='es')
    const audience=current&&!road?(language==='es'?'Equipo':'Squad'):''
    if(strip.dataset.audience!==audience)strip.dataset.audience=audience
    strip.hidden=!current
    if(!current){signal=null;return}
    let hint=current.hint||(current.replies?replyHint(current.replies,me,language==='es',id('map-key')?.textContent):'')
    const wave=current.replies
    if(wave?.rally&&(wave.actor===me.id||wave.joined.includes(me.id))){
      const gap=Math.ceil(Math.hypot(me.x-wave.x,me.z-wave.z))
      const count=1+wave.joined.length+(wave.members?.length??0)
      hint=gap+' m · '+count+(language==='es'?' en grupo':' in squad')
      if(travel?.rally){
        const heading=routeHeading(me,travel.route)
        if(heading!==null)current.angle=heading-(picture?.overhead?0:me.yaw)
      }
    }
    const stamp=current.title+hint+current.members.map(p=>p.id+p.role+p.team).join(',')
    if(stamp!==signal){
      signal=stamp
      id('squad-plan').textContent=current.title
      strip.dataset.order=current.kind
      if(current.stage)strip.dataset.push=current.stage
      else delete strip.dataset.push
      id('squad-faces').replaceChildren(...current.members.slice(0,2).map(p=>{
        const tile=document.createElement('i')
        face(tile,p)
        return tile
      }))
      id('squad-names').textContent=hint||current.members.map(p=>p.callsign||p.name).join(' + ')
    }
    const needle=id('order-bearing')
    needle.hidden=current.angle===null
    if(!needle.hidden)needle.style.transform='rotate('+current.angle.toFixed(2)+'rad)'
  }
}
