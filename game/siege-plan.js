import {assaultMatch} from './encounters.js';

// Wave 1 marches at 0:00. Before the surge, every fourth wave brings one
// engine to each lane. The wave number travels with the order so a delayed
// click can never spend a different wave's engine.
export const SIEGE_SCHEDULE=Object.freeze({horn:30,every:4,surge:1920,lead:10});
const {horn,every,surge,lead}=SIEGE_SCHEDULE;
const command=/^Siege (top|mid|bottom) (top|mid|bottom) ([1-9][0-9]?)$/;
export const isSiegeSignal=label=>typeof label==='string' && /^siege(?:[ _-]|$)/i.test(label);

export function nextSiege(time){
  const wave=(Math.floor((time+horn)/(horn*every))+1)*every;
  const at=(wave-1)*horn;
  return time>=0 && at<surge ? {wave,at,closesAt:at-lead}:null;
}

// The same public declaration goes to both teams. No seat identifiers,
// selectors, unit counts, sight updates or moving coordinates are sent.
export function siegePlanView(g){
  if(!assaultMatch(g.options))return {};
  if(g.phase!=='live')return {siegePlan:null};
  const next=nextSiege(g.time),plan=g._siegePlan;
  const orders=[0,1].map(team=>{
    const row=plan?.orders[team];
    return row && row.wave===next?.wave ? {lane:row.lane,from:row.from}:null;
  });
  const launched=[0,1].map(team=>{
    const row=plan?.launched[team];
    return row && row.at<=g.time && g.time<row.at+horn ? {...row}:null;
  });
  return {siegePlan:{...(next??{wave:null,at:null,closesAt:null}),orders,launched}};
}

const refusal={
  response:'That squad response is no longer available.',
  invalid:'Choose two different siege lanes.',
  taken:'Your team already committed this siege.',
  late:'Siege orders close 10 seconds before launch.',
  stale:'This siege has already departed.',
  cooldown:'Signal cooling down. Try again in a second.'
};
export function rejectSiege(g,p,input,reason){
  if(!(p._siegeNoticeAt+0.5>g.time)){
    p._siegeNoticeAt=g.time;
    g.emit('notice',{actor:p.id,action:'siege',inputSeq:input.seq,reason,message:refusal[reason]});
  }
  return null;
}
export const isCountercall=raw=>typeof raw==='string' && /^counter\b/i.test(raw);
export function commitSiege(g,p,input){
  if(!assaultMatch(g.options) || g.phase!=='live' || g.paused || g.result || p.bot ||
     !p.connected || !(p.hp>0) || !Number.isSafeInteger(input.seq))return null;
  const reject=reason=>rejectSiege(g,p,input,reason);
  if(p._nextPing>g.time)return reject('cooldown');
  const parsed=command.exec(input.ping);
  if(!parsed || parsed[1]===parsed[2])return reject('invalid');
  const [,lane,from,number]=parsed,next=nextSiege(g.time);
  if(!next || next.wave!==Number(number))return reject('stale');
  if(g.time>=next.closesAt)return reject('late');
  if(g._siegePlan?.orders[p.team]?.wave===next.wave)return reject('taken');
  return declareSiege(g,p.team,next,lane,from);
}

export function declareSiege(g,team,next,lane,from){
  const plan=g._siegePlan??={orders:[null,null],launched:[null,null]};
  // Seat iteration resolves simultaneous valid calls. Once committed, the
  // team owns the transfer even if the caller subsequently leaves the game.
  const order={lane,from,wave:next.wave,at:next.at};
  plan.orders[team]=order;
  return g.emit('siege_commit',{team,...order});
}

export function deploySiege(g,wave,at,cap){
  const plan=g._siegePlan;
  if(!plan || !assaultMatch(g.options))return;
  const changes=[null,null];
  for(const team of [0,1]){
    const order=plan.orders[team];
    if(!order || order.wave!==wave || order.at!==at)continue;
    // The stock wave puts its engine first at the cap. Remove it only if all
    // four infantry can still spawn on both roads, plus both engines on one.
    const space=lane=>cap-g.creeps.filter(c=>c.team===team&&c.lane===lane&&c.hp>0).length;
    const applied=space(order.from)>=5 && space(order.lane)>=6;
    changes[team]=plan.launched[team]={...order,applied};
    plan.orders[team]=null;
  }
  return changes;
}

// The wire command binds the reply to the public wave. A stale click cannot
// accidentally order a different rotation after launch, fallback or rollover.
export function rivalColumn(plan,time,team){
  const moving=plan?.launched?.[1-team];
  if(moving?.applied && time>=moving.at && time<moving.at+30)return moving;
  const pending=plan?.orders?.[1-team];
  if(pending && time>=plan.at-38 && time<plan.at)
    return {...pending,wave:plan.wave,at:plan.at};
  return null;
}
export function readCountercall(g,p,raw){
  const match=/^Counter (hold|trade) ([1-9][0-9]?)$/.exec(raw);
  if(!match || !assaultMatch(g.options) || g.phase!=='live' || !p.connected || p.bot || p.hp<=0 || g.paused || g.result)return null;
  // At the horn, input runs before deployment. The public calendar already
  // points to the next wave, but the departing declaration is still pending.
  const pending=g._siegePlan?.orders[1-p.team];
  const row=pending?.at===g.time?pending:rivalColumn(siegePlanView(g).siegePlan,g.time,p.team);
  if(!row || row.wave!==Number(match[2]))return null;
  return {label:match[1]==='hold'?'Defend '+row.lane:'Push '+row.from,until:row.at+50,wave:row.wave};
}
