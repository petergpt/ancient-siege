import {guardInfo,guardMembers,homePost} from './home-guard.js';
import {pushWindow,planApproach,refreshApproach} from './push-window.js';
import {startCounter,canceledCounter} from './counterplay.js';
import {rallyUnits,rallyPoint} from './wave-rally.js';
import {canEscort,TOWER_WINDOW} from './tower-window.js';
import {rallyMoment} from './assault-moments.js';
// One fireteam acts on a call. Other allies keep their lanes, and a new call
// redirects the same team channel. Plans never contain an enemy player pose.
import {assaultMatch} from './encounters.js';
import {LANES, laneAt, canStand, FOUNTAINS} from './map.js';
import {midRush} from './tower-race.js';
import {roadRoute, walkable, projectLane, rejoinRoute} from './bot-routes.js';

const orders=new WeakMap();
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const lanes=['top','mid','bottom'];
const live=p=>p && p.hp>0 && p.connected!==false;
const active=g=>g.phase==='live' && ['practice','private','unranked'].includes(g.options.mode);
function plans(g){
  if(!orders.has(g))orders.set(g,[{},{}]);
  return orders.get(g);
}

// Replies are a declaration of intent. Keep them independent of bot slots,
// navigation and the ping event stream, including on teams with no bots.
const shared=g=>assaultMatch(g.options) && ['private','unranked'].includes(g.options.mode);
function announce(g,p,event,kind,lane,point,duration,hold=false){
  if(!assaultMatch(g.options) || event.inputSeq===undefined)return;
  const state=plans(g)[p.team];
  const info=guardInfo(kind,point);
  // A solo captain can still follow their own base call when no bot can
  // reach it. Normal practice orders keep the existing bot-only treatment.
  if(!shared(g)&&!info.home){state.call=null;return;}
  state.serial=(state.serial??0)+1;
  state.call={...info,call:state.serial,kind,lane,point,caller:p,life:p.deaths,hold,siegeWave:event.siegeWave,
    until:g.time+duration,replies:new Map()};
}
function currentCall(g,team){
  const call=orders.get(g)?.[team]?.call;
  if(!call || !active(g) || g.paused || g.result || !validOrder(g,call))return null;
  return call;
}

// This is a team comparison over the same time window on both clients.
// Another wave can damage the lane at the same time, so never award the
// caller credit for that damage. Shared inner towers belong to no one lane.
function laneHealth(g,team,lane){
  let hp=0;
  for(const b of g.structures)if(b.team!==team&&b.type==='tower'&&b.tier<=3&&b.lane===lane)
    hp+=Math.max(0,b.hp);
  return hp;
}
function countEscorts(g,order){
  const team=order.caller.team,units=rallyUnits(g,team,order);
  let count=0;
  for(const p of g.players)if(p.team===team&&live(p)&&units.some(c=>distance(c,p)<=10))count++;
  order.peak=Math.max(order.peak,count);
}

// The map compares the whole lane. A shared replay has a stricter test.
// Two volunteers must be with the same troop when their push lands a hit.
export function rememberRallyHit(g,tower,source){
  const call=orders.get(g)?.[source.team]?.call;
  if(!call?.rally || currentCall(g,source.team)!==call)return;
  const joined=g.players.filter(p=>p.team===source.team&&!p.bot&&live(p)&&
    (p===call.caller||call.replies.get(p)?.answer==='join'));
  if(joined.length<2)return;
  for(const troop of rallyUnits(g,source.team,call)){
    if(distance(troop,tower)>TOWER_WINDOW.escort || !canEscort(g,tower,troop.lane))continue;
    const group=joined.filter(p=>distance(p,troop)<=10);
    if(group.length<2 || (source!==troop&&!group.includes(source)))continue;
    for(const p of group)rallyMoment(g,p,tower,call.rally,group.find(q=>q!==p).callsign);
    return;
  }
}
function rallyStats(g,order){
  const {lane,rally,caller,peak,openingHp,started}=order;
  return {lane,rally,actor:caller.id,peak,seconds:Math.round(g.time-started),
    lost:Math.max(0,Math.round(openingHp-laneHealth(g,caller.team,lane)))};
}
function finishRally(g,state,reason){
  if(!state.call?.rally)return;
  state.rallyReport={...rallyStats(g,state.call),reason};
  state.call=null;
}
export function readSquadReply(value){
  if(value?.answer==='rally'){
    const {call,lane,rally}=value;
    return Number.isSafeInteger(call)&&call>=0&&lanes.includes(lane)&&Number.isSafeInteger(rally)&&rally>0
      ?{call,lane,rally,answer:'rally'}:null;
  }
  if(!Number.isSafeInteger(value?.call) || value.call<1 ||
    !['join','decline','withdraw'].includes(value.answer))return null;
  return {call:value.call,answer:value.answer};
}
function callWave(g,p,value,previous){
  // Lock the exact choice shown on the map. A delayed click must never
  // replace a newer team call, or silently select the next departing wave.
  if((previous?.call??0)!==value.call || p._nextPing>g.time)return false;
  const {lane,rally}=value,point=rallyPoint(rallyUnits(g,p.team,value));
  if(!point || previous?.rally===rally&&previous.lane===lane)return false;
  const state=plans(g)[p.team],duration=90;
  finishRally(g,state,'changed');
  p._nextPing=g.time+1;
  for(const ally of g.players)if(ally.team===p.team)delete ally._counterRoute;
  state.serial=(state.serial??0)+1;
  const order=enlist(g,p.team,'push',point,lane,p,duration);
  state.order=order||null;
  if(order)order.rally=rally;
  state.call={call:state.serial,kind:'push',lane,rally,point,caller:p,until:g.time+duration,replies:new Map(),
    started:g.time,peak:0,openingHp:laneHealth(g,p.team,lane)};
  countEscorts(g,state.call);
  return true;
}
export function replyToOrder(g,p,value){
  if(!assaultMatch(g.options)||!active(g)||g.paused||g.result||!live(p)||p.bot||!readSquadReply(value))return false;
  const order=currentCall(g,p.team);
  if(value.answer==='rally')return callWave(g,p,value,order);
  if(!order || value.call!==order.call)return false;
  if(order.rally && order.caller===p && value.answer==='withdraw'){
    clearSquadReply(g,p);
    return true;
  }
  if(!shared(g)||order.caller===p)return false;
  if(value.answer==='withdraw')return order.replies.delete(p);
  order.replies.set(p,{life:p.deaths,answer:value.answer});
  return true;
}
// A transport handoff can run twice within the same tick. Never let the
// old controller's promise reappear after reconnect or a private seat swap.
export function clearSquadReply(g,p){
  delete p._counterRoute;
  const state=orders.get(g)?.[p.team];
  if(!state?.call)return;
  if(state.call.caller===p){
    finishRally(g,state,'ended');
    state.call=null;
    if(state.order?.caller===p){
      state.order=null;
      state.nextAuto=Math.min(state.nextAuto,g.time+3);
    }
  }else state.call.replies.delete(p);
}
export function squadCallView(g,me){
  if(!assaultMatch(g.options))return;
  if(!shared(g)&&!(g.options.mode==='practice'&&orders.get(g)?.[me.team]?.serial))return;
  // A wire delta clears an earlier value only if the field is present.
  const order=!me.bot && me.connected!==false && currentCall(g,me.team);
  const last=orders.get(g)?.[me.team]?.rallyReport;
  const report=last?{rallyReport:last}:{};
  if(!order || !order.rally&&!live(me))return {...report,squadCall:null};
  const {call,caller,kind,lane,until,rally}=order;
  const troops=rally&&rallyUnits(g,me.team,order);
  const point=rally?rallyPoint(troops):order.point;
  const joined=[],declined=[];
  for(const [p,reply] of order.replies){
    if(p.connected===false || p.bot || p.team!==me.team || !rally&&(!live(p)||p.deaths!==reply.life))continue;
    (reply.answer==='join'?joined:declined).push(p.id);
  }
  return {...report,squadCall:{call,actor:caller.id,kind,lane,until,joined,declined,...guardInfo(kind,point),...(!shared(g)?{solo:true}:{}),...(rally?{rally,troops:troops.length,stats:rallyStats(g,order)}:pushWindow(g,me.team,order)),...(order.siegeWave?{siegeWave:order.siegeWave}:{}),
    x:Math.round(point.x*10)/10,z:Math.round(point.z*10)/10}};
}

export function laneThreat(structures,team,lane){
  return structures.filter(s=>s.team===team && s.lane===lane && s.hp>0 && s.shieldOpen)
    .sort((a,b)=>b.tier-a.tier || a.hp/a.maxHp-b.hp/b.maxHp)[0];
}
// Both the authority and tactical map can resolve the post using public
// structures alone, even when the last wave report has already expired.
function outerTower(structures,team,lane){
  return structures.filter(b=>b.team===team && b.lane===lane && b.type==='tower' &&
    b.tier<=3 && b.hp>0).sort((a,b)=>a.tier-b.tier)[0];
}
export function defenseObjective(structures,team,lane,sockets){
  if(!lanes.includes(lane))return;
  const ancient=sockets?.[team];
  if(ancient?.ancientMaxHp>0){
    return outerTower(structures,team,lane)||homePost(structures,team,lane,ancient);
  }
  return laneThreat(structures,team,lane) || outerTower(structures,team,lane);
}
export function pushObjective(g,team,lane){
  if(!lanes.includes(lane))return;
  const enemy=1-team,front=g.siegeLanes?.[enemy]?.[lane];
  const tower=front?front.towers.find(t=>t.hp>0):outerTower(g.structures,enemy,lane);
  return tower || (front?front.racks.find(t=>t.hp>0):
    g.structures.find(t=>t.team===enemy && t.lane===lane && t.type==='barracks' && t.hp>0)) ||
    g.structures.find(t=>t.team===enemy && t.tier===4 && t.hp>0) || g.sockets[enemy];
}
export function laneObjective(g,team,lane){
  const threat=laneThreat(g.structures,team,lane);
  return threat?{kind:'defend',point:threat}:{kind:'push',point:pushObjective(g,team,lane)};
}
export function explicitLaneOrder(g,team,label){
  const match=/^(Defend|Push) (top|mid|bottom)$/.exec(label);
  if(!match)return;
  const kind=match[1].toLowerCase(),lane=match[2];
  const point=kind==='defend'?defenseObjective(g.structures,team,lane,g.sockets):pushObjective(g,team,lane);
  return {kind,lane,point};
}

function enlist(g,team,kind,point,lane,caller,duration,reach=Infinity,earlyHold=false,limit=2){
  const state=plans(g)[team];
  // A group follows its caller. A contact is a single observation on the map,
  // never a tracking link to the unit at that point.
  const rendezvous=kind==='contact'?caller:point;
  const candidates=g.players.filter(p=>p.team===team && p.bot && live(p) &&
    !p.siegeChannel && !p.fieldChannel && p.flashUntil<=g.time && distance(p,rendezvous)<=reach);
  function cost(p){
    const bonus=kind==='group' && p.role==='medic'?9:kind==='push' && p.role==='quartermaster'?5:0;
    return distance(p,rendezvous)+(p.hp<30?24:0)-bonus;
  }
  // At a shielded post, keep an available defender who is already there.
  // A second rotation can leave a different lane exposed for no gain.
  const ranked=candidates.sort((a,b)=>cost(a)-cost(b));
  const posted=earlyHold && ranked.find(p=>p.hp>=30 && distance(p,point)<=12);
  const chosen=posted?[posted]:ranked.slice(0,limit);
  const info=caller&&assaultMatch(g.options)?guardInfo(kind,point):{};
  const members=info.home?guardMembers(g,team,lane,point,candidates,duration):chosen.map(p=>({p,life:p.deaths}));
  if(!members.length || (!caller && members.length<limit))return false;
  const order={...info,kind,lane,point,caller,life:caller?.deaths,until:g.time+duration,members};
  state.order=order;
  state.nextAuto=order.until+5;
  return order;
}

// Called only after the normal authority-side signal cooldown and validation.
export function issueOrder(g,p,event){
  if(!active(g)||!live(p)||p.bot)return;
  const explicit=event.lane && explicitLaneOrder(g,p.team,event.label);
  if(explicit && (!assaultMatch(g.options) || !explicit.point ||
      explicit.point.id!==event.anchor || explicit.lane!==event.lane))return;
  // Danger and contact still reach teammates as ordinary pings. They must
  // not discard an explicit home defense or its replies. Rotate is a command.
  if(event.label==='Danger'||event.label==='Contact'){
    const call=currentCall(g,p.team);
    if(call?.home||call?.rally)return;
  }
  if(isOrderSignal(event)){
    for(const ally of g.players)if(ally.team===p.team)delete ally._counterRoute;
    const state=plans(g)[p.team];
    finishRally(g,state,'changed');
    if(state.order?.approach||state.order?.home||state.order?.rally){
      state.order=null;
      state.nextAuto=Math.min(state.nextAuto,g.time+3);
    }
  }
  if(explicit){
    const {kind,lane,point}=explicit;
    if(event.siegeWave)startCounter(g,p,event,kind,point);
    const duration=event.orderUntil!=null?event.orderUntil-g.time:kind==='defend'?20:30;
    announce(g,p,event,kind,lane,point,duration,kind==='defend');
    const order=enlist(g,p.team,kind,point,lane,p,duration,Infinity,kind==='defend'&&!point.shieldOpen);
    if(!order)plans(g)[p.team].order=null;
    else {
      if(kind==='defend')order.hold=true;
      if(event.siegeWave)order.siegeWave=event.siegeWave;
    }
  }else if(event.lane){
    const {kind,point}=laneObjective(g,p.team,event.lane);
    announce(g,p,event,kind,event.lane,point,30);
    enlist(g,p.team,kind,point,event.lane,p,30);
  }else if(event.label==='Group up'){
    plans(g)[p.team].call=null;
    enlist(g,p.team,'group',p,null,p,20);
  }else if(event.label==='Contact'||event.label==='Danger'||event.label==='Rotate'){
    plans(g)[p.team].call=null;
    enlist(g,p.team,'contact',{x:event.x,z:event.z},null,p,10,55);
  }
}
export function isOrderSignal(event){
  return event.inputSeq!==undefined && (event.lane ||
    ['Group up','Contact','Danger','Rotate'].includes(event.label));
}

function validMember({p,life}){
  return p.bot && live(p) && p.deaths===life;
}
function validOrder(g,order){
  if(order?.rally)return order.until>g.time && !order.caller.bot && order.caller.connected!==false &&
    g.creeps.some(c=>c.team===order.caller.team && c.lane===order.lane && c.wave===order.rally && c.hp>0);
  if(!order || order.until<=g.time || order.point.hp<=0 || order.point.ancientHp<=0)return false;
  const caller=order.caller;
  if(caller && canceledCounter(g,caller.team,order.siegeWave))return false;
  if(caller && (caller.bot || !live(caller) || caller.deaths!==order.life))return false;
  return order.kind!=='defend' || order.hold || order.point.shieldOpen;
}
function activeOrder(g,team){
  const order=orders.get(g)?.[team]?.order;
  return validOrder(g,order)?order:null;
}

// At launch, one available bot can escort a declared column or answer an
// opposing one. Bot replies use the public launch alone. A human order or
// an active emergency defense always gets priority over a redeployment.
function answerSiege(g,team,state,order){
  const launch=g._siegePlan?.launched;
  if(!launch || order?.caller || (order?.kind==='defend' && order.point.shieldOpen))return false;
  const active=row=>row?.applied && g.time>=row.at && g.time<row.at+8;
  const incoming=launch[1-team],outgoing=launch[team];
  const guard=active(incoming) && defenseObjective(g.structures,team,incoming.lane);
  const row=guard?incoming:active(outgoing)?outgoing:null;
  if(!row || state.siegeResponded===row.wave || g.sockets.some(s=>s.armedAt!=null||s.exposed))return false;
  const post=guard || pushObjective(g,team,row.lane);
  if(!post)return false;
  const response=enlist(g,team,guard?'defend':'push',post,row.lane,null,row.at+37-g.time,Infinity,false,1);
  if(!response)return false;
  if(guard)response.hold=true;
  state.siegeResponded=row.wave;
  return true;
}

export function updateOrders(g){
  if(!active(g))return;
  for(const team of [0,1]){
    const state=plans(g)[team];
    if(state.call?.rally){
      if(!validOrder(g,state.call))finishRally(g,state,state.call.until<=g.time?'time':'lost');
      else countEscorts(g,state.call);
    }
    if(state.call && !validOrder(g,state.call))state.call=null;
    if(!state.opened){
      state.opened=true;
      const leader=g.players.find(p=>p.team===team && !p.bot && live(p) && p._lanePlan);
      if(leader && g.time<1)issueOrder(g,leader,leader._lanePlan);
    }
    if(state.order?.approach && (state.order.point.hp<=0 || g.time>=state.reviewAt)){
      state.reviewAt=g.time+.5;
      if(!refreshApproach(g,team,state.order)){
        state.order=null;
        state.nextAuto=g.time;
      }
    }
    const order=activeOrder(g,team);
    if(answerSiege(g,team,state,order))continue;
    if(order && order.members.some(validMember))continue;
    if(state.order){
      state.nextAuto=Math.min(state.nextAuto,g.time+3);
      state.order=null;
    }
    const assault=assaultMatch(g.options);
    if(g.time<8 || g.time<state.nextAuto || g.sockets.some(s=>s.armedAt!=null ||
        (s.exposed && (!assault || (s.team===team && s.shieldOpen)))))continue;
    state.nextAuto=g.time+1;
    // Public shields and allied wave positions are sufficient. No hidden
    // enemies, shots or target IDs are used to judge a rotation.
    const fronts=(midRush(g.options)?['mid']:lanes).map(lane=>({lane,...laneObjective(g,team,lane)}));
    const needs=fronts.filter(f=>f.kind==='defend' && f.point.tier<3)
      .sort((a,b)=>a.point.hp/a.point.maxHp-b.point.hp/b.point.maxHp);
    if(needs.some(f=>enlist(g,team,'defend',f.point,f.lane,null,14,88)))continue;
    if(assault && !state.call){
      const approach=planApproach(g,team);
      if(approach){
        state.order=approach;
        state.reviewAt=g.time+.5;
        state.nextAuto=approach.until;
        continue;
      }
    }
    if(g.sockets.some(s=>s.exposed))continue;
    const openings=fronts.filter(f=>f.kind==='push' && (f.point.shieldOpen ||
      g.creeps.some(c=>c.team===team && c.lane===f.lane && c.hp>0 && distance(c,f.point)<27)))
      .sort((a,b)=>Number(b.point.shieldOpen)-Number(a.point.shieldOpen) || a.point.hp/a.point.maxHp-b.point.hp/b.point.maxHp);
    openings.some(f=>enlist(g,team,'push',f.point,f.lane,null,17,79));
  }
}

export function assignment(g,p){
  const order=activeOrder(g,p.team);
  return order?.members.some(slot=>slot.p===p && validMember(slot))?order:null;
}

// Only list allies who have actually accepted their assignment. An emergency
// at the Ancient or a field treatment may take them off the route.
export function squadView(g,me,accepted){
  if(!active(g) || !me.connected || me.bot || g.paused)return null;
  const order=activeOrder(g,me.team);
  if(!order)return null;
  const members=order.members.filter(slot=>validMember(slot) && accepted(slot.p,order)).map(slot=>slot.p.id);
  if(!members.length)return null;
  const {kind,lane,until}=order;
  const point=order.rally?rallyPoint(rallyUnits(g,me.team,order)):order.point;
  return {actor:order.caller?.id??null,kind,lane,members,until,...(order.home?{home:order.home}:{}),...pushWindow(g,me.team,order),...(order.siegeWave?{siegeWave:order.siegeWave}:{}),
    x:Math.round(point.x*10)/10,z:Math.round(point.z*10)/10};
}

// Route to a distinct slot, keeping both sides of a moving teammate clear.
// A short hysteresis avoids making the squad pivot every time the caller looks
// around. A sighting is approached from the caller's side, not chased forever.
function post(g,p,order,side){
  const point=order.point;
  if(order.kind==='defend'){
    const path=LANES[order.lane],at=projectLane(path,point).progress;
    for(const offset of [side*3,side*1.5,0]){
      // A voluntary interception meets the approaching wave. Return to the
      // protected side when this tower is exposed or for ordinary fallback.
      const ahead=order.hold && !point.shieldOpen && point.type==='tower';
      const goal=laneAt(path,at+(p.team?1:-1)*(ahead?-5:5),offset);
      if(canStand(goal.x,goal.z,.38,g.structures,p.team))return goal;
    }
  }
  const anchor=order.kind==='contact'?order.caller:FOUNTAINS[p.team];
  const angle=Math.atan2(anchor.z-point.z,anchor.x-point.x);
  const closeEscort=order.kind==='group' && distance(p,point)<10;
  const back=order.kind==='contact'?Math.min(8,distance(point,anchor)*.5):2.8;
  for(const turn of [.95*side,.4*side,0,1.57*side,-.9*side,Math.PI]){
    const q={x:point.x+Math.cos(angle+turn)*back,z:point.z+Math.sin(angle+turn)*back};
    if(!canStand(q.x,q.z,.38,g.structures,p.team))continue;
    // Collapse the formation at a doorway. A slot across a wall is not
    // worth leaving the caller and taking a long detour around the block.
    if(closeEscort && (!walkable(p,q,g.structures,p.team) || !walkable(point,q,g.structures,p.team)))continue;
    return q;
  }
  return order.caller??p;
}

export function routeToOrder(g,p,m,order,advance){
  const side=order.members[0].p===p?1:-1;
  const slot=order.home&&order.members.find(slot=>slot.p===p);
  const goal=advance??slot?.goal??post(g,p,order,side);
  let journey=m.squadRoute;
  if(journey?.order!==order){journey=m.squadRoute={order,replan:0};m.steerAt=0;}
  if(distance(p,goal)<12 && walkable(p,goal,g.structures,p.team)){
    journey.route=null;
    return goal;
  }
  if(journey.route && g.time>=journey.replan){
    // Measure each interval separately so getting stuck on a later leg
    // triggers the same recovery as getting stuck on the very first one.
    journey.blocked=distance(journey.start,p)<1.2;
    if(distance(journey.goal,goal)>6 || journey.blocked)journey.route=null;
    else{journey.start={x:p.x,z:p.z};journey.replan=g.time+2;}
  }
  if(!journey.route){
    journey.route=slot?.route&&!journey.start&&distance(p,slot.start)<2?slot.route:
      (journey.blocked?rejoinRoute:roadRoute)(p,goal,g.structures,p.team);
    journey.start={x:p.x,z:p.z};
    journey.goal={x:goal.x,z:goal.z};
    journey.replan=g.time+2;
    journey.index=0;
    m.steerAt=0;
  }
  while(journey.index<journey.route.length-1 && distance(p,journey.route[journey.index])<(journey.route[journey.index].reach??1.15))
    journey.index++;
  const leg=journey.route[journey.index];
  return journey.index===journey.route.length-1 && distance(p,leg)<1.15?goal:leg;
}
