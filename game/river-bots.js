// Extra bodies cannot speed up the Bell. Compare walkable trips on each
// ally's normal decision cadence and keep one volunteer until interrupted.
import {bellRules,atBell} from './river-bell.js'
import {roadRoute,walkable} from './bot-routes.js'
import {FOUNTAINS} from './map.js'

const plans=new WeakMap()
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const living=p=>p.connected!==false&&p.hp>0
const pace=4.6

function canLeave(p,task){
  if(!task)return true
  if(task.caller||task.home)return false
  if(task.kind==='push')return true
  // An automatic outer call across the map can spare one distant bot.
  // Local defense, inner posts and active treatment always keep their team.
  return task.kind==='defend'&&task.point?.tier<3&&distance(p,task.point)>38
}

function route(g,p,b){
  const legs=roadRoute(p,b,g.structures)
  let from=p,metres=0
  for(const leg of legs){
    metres+=distance(from,leg)
    if(metres>116||!walkable(from,leg,g.structures,p.team))return
    from=leg
  }
  return {legs,index:0,refresh:g.time+1}
}

function enoughTime(g,p,b,seconds){
  const {hold,decay}=bellRules
  const left=b.closes-Math.max(b.opens,g.time+seconds)
  // Reaching the bank during preview is useful. An early arrival must
  // neither lose a nearby bid nor hand an active trip to a distant ally.
  if(left<=0)return false
  if(b.team===p.team)return left>=hold-b.progress
  if(b.team===1-p.team){
    // Even when it is too late to take the reward, entering before the
    // other side completes a live claim can still deny it.
    const finish=hold-b.progress
    if(seconds>=finish&&!b.contested)return false
    return left>=hold+b.progress/decay||b.closes-g.time>=finish
  }
  return left>=hold
}

function offer(g,p,b,prior,committed,enemy){
  if(!living(p)||!p.bot||p.flashUntil>g.time||p.fieldChannel||p.toolChannel||p.recallUntil>g.time)return
  const gap=distance(p,b)
  if(gap>108||(!committed&&gap>bellRules.radius&&(p.hp<40||enemy&&p.lastOperatorDamage>g.time-1&&gap>24)))return
  // Stay at a threatened local building. A player already claiming alone
  // needs no extra body. No unseen opponent position enters the route.
  if(g.sockets.some(s=>s.team===p.team&&s.shieldOpen)||
    g.structures.some(s=>s.team===p.team&&s.hp>0&&s.shieldOpen&&distance(p,s)<18)||
    !b.contested&&g.players.some(q=>q.team===p.team&&!q.bot&&living(q)&&atBell(b,q)))return
  const path=prior?.refresh>g.time?prior:route(g,p,b)
  if(!path)return
  while(path.index<path.legs.length-1&&distance(p,path.legs[path.index])<1.1)path.index++
  const goal=path.legs[path.index]
  let metres=distance(p,goal)
  for(let i=path.index+1;i<path.legs.length;i++)metres+=distance(path.legs[i-1],path.legs[i])
  const seconds=atBell(b,p)?0:Math.max(0,metres-bellRules.radius+1)/pace
  if(!enoughTime(g,p,b,seconds))return
  return {...path,goal,score:seconds+(100-p.hp)/30,at:g.time,life:p.deaths}
}

export function riverDuty(g,p,busy,enemy){
  const b=g.riverBell
  if(!b||b.winner!==-1||g.time>=b.closes||g.phase!=='live')return null
  let teams=plans.get(g)
  if(!teams||teams.opens!==b.opens){
    teams={opens:b.opens}
    plans.set(g,teams)
  }
  const plan=teams[p.team]??={offers:new Map(),next:g.time+.3}
  const offers=plan.offers
  for(const [q,o] of offers)if(!living(q)||!q.bot||q.deaths!==o.life||o.at<g.time-.35)offers.delete(q)
  const choice=canLeave(p,busy)&&offer(g,p,b,offers.get(p),plan.owner===p,enemy)
  if(choice)offers.set(p,choice)
  else offers.delete(p)
  if(!offers.has(plan.owner)&&g.time>=plan.next){
    // Give even a recruit one full decision to offer a trip before settling.
    plan.owner=[...offers].sort(([a,x],[b,y])=>x.score-y.score||(a.id<b.id?-1:1))[0]?.[0]
    plan.next=g.time+.3
  }
  if(!choice||plan.owner!==p)return null
  // Hold the bank we reached. Crossing the entire circle wastes the start
  // of a close contest and strands both teams on the same point.
  const holding=distance(p,b)<bellRules.radius-.7
  return {activity:'river',goal:holding?{x:p.x,z:p.z}:choice.goal,watch:holding?b:FOUNTAINS[1-p.team]}
}
