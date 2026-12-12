// One public objective between ordinary Assault sieges. A bell only changes
// the next march. It never exposes participant names, counts or positions.
import {assaultMatch} from './encounters.js'
import {directBotBell} from './bell-orders.js'
import {bellMoment} from './assault-moments.js'
import {LANDMARKS} from './map.js'
import {SIEGE_SCHEDULE} from './siege-plan.js'

export const bellRules=Object.freeze({interval:120,preview:15,window:25,hold:4,radius:5,decay:2,report:20})
const sites=Object.fromEntries(LANDMARKS.filter(s=>s.kind==='rune').map(s=>[s.side,s]))
export function atBell(b,p){
  return !!b && (p.x-b.x)**2+(p.z-b.z)**2<=bellRules.radius**2
}
export function nextBell(time){
  const opens=(Math.floor(time/bellRules.interval)+1)*bellRules.interval
  return opens<SIEGE_SCHEDULE.surge?{opens,lane:opens/bellRules.interval%2?'top':'bottom'}:null
}
export function tickBell(g,dt){
  if(!assaultMatch(g.options)||g.phase!=='live'||g.paused||g.result)return
  const {interval,preview,window,hold,decay,report}=bellRules
  const opens=Math.floor((g.time+preview)/interval)*interval
  const launch=opens+SIEGE_SCHEDULE.horn
  if(opens<=0||opens>=SIEGE_SCHEDULE.surge||g.time>=launch+report){g.riverBell=null;return}
  if(g.riverBell?.opens!==opens){
    const lane=opens/interval%2?'top':'bottom'
    const {x,z}=sites[lane]
    g.riverBell={lane,x,z,opens,closes:opens+window,launch,team:-1,progress:0,contested:false,winner:-1}
  }
  const b=g.riverBell
  if(b.winner!==-1)return directBotBell(g)
  if(g.time<opens)return
  if(g.time>=b.closes){b.contested=false;b.team=-1;b.progress=0;return}
  let sides=0
  for(const p of g.players)if(p.connected&&p.hp>0&&atBell(b,p))sides|=1<<p.team
  b.contested=sides===3
  if(b.contested)return
  const team=sides===0?-1:sides-1
  let seconds=Math.min(dt,g.time-opens)
  // Clearing a rival's claim uses time. Never turn their progress into yours.
  if(team!==b.team){
    const spent=Math.min(seconds,b.progress/decay)
    b.progress=Math.max(0,b.progress-spent*decay)
    seconds-=spent
    if(b.progress>1e-8)return
    b.progress=0;b.team=-1
  }
  if(team<0||seconds<=0)return
  b.team=team
  b.progress=Math.min(hold,b.progress+seconds)
  if(b.progress>=hold-1e-8){
    b.progress=hold;b.winner=team
    b.wonAt=g.time
    for(const p of g.players)if(p.team===team&&p.connected&&p.hp>0&&atBell(b,p))bellMoment(g,p,b.lane)
    g._bellHistory??=[]
    g._bellHistory.push({lane:b.lane,team,opens,launch,wonAt:g.time,damage:0})
  }
}

export function bellView(g){
  if(!assaultMatch(g.options))return {}
  // Structure damage can locate a hidden engine. Only disclose the record
  // after the result. Always send null when the window closes for delta peers.
  return {riverBell:g.phase==='live'&&g.riverBell?{...g.riverBell}:null,
    ...(g.phase==='ended'?{bellHistory:(g._bellHistory??[]).map(row=>({...row}))}:{})}
}
