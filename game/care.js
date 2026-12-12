// A short invitation between two living allies. Only a bot that accepts may
// alter its own movement. The usual dressing still requires an explicit cast.
import {assaultMatch} from './encounters.js'

const reach=18,seconds=8,rest=12
const live=g=>assaultMatch(g.options)&&g.phase==='live'&&!g.result
const alive=p=>p?.connected&&p.hp>0
const close=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)<=reach
const ready=(g,p)=>alive(p)&&p.role==='medic'&&!(p.toolReadyAt>g.time)&&!p.toolChannel&&!p._waveCall?.armed
const seat=p=>[p.id,p.deaths,p._careEpoch??0].join('.')
const ask=(p,t)=>'ask.'+seat(p)+'.'+seat(t)
const pair=(g,p)=>p._care||g.players.find(q=>q._care?.target===p.id)?._care
const channel=(p,t)=>p.toolChannel?.kind==='medic'&&p.toolChannel.target===t.id

// A reply names this exact invitation. A second press cannot confirm a new
// partner or turn a late acceptance into a cancellation.
export const validCare=v=>typeof v==='string'&&v.length<=96&&
  /^(?:ask\.p\d+\.\d+\.\d+\.p\d+\.\d+\.\d+|(?:yes|end)\.p\d+\.\d+)$/.test(v)

export function resetCare(g,p){
  p._careEpoch=(p._careEpoch??0)+1
  for(const q of g.players){
    if(q===p||q._care?.target===p.id)delete q._care
    if(q===p||q._careNote?.peer===p.id)delete q._careNote
  }
}

function participants(g,c){
  const a=g.players.find(q=>q.id===c.medic),b=g.players.find(q=>q.id===c.target)
  return alive(a)&&alive(b)&&a.team===b.team&&ask(a,b)===c.seats?[a,b]:null
}
function valid(g,c){
  const seats=participants(g,c)
  if(!seats||!live(g))return false
  const [a,b]=seats
  return channel(a,b)||g.time<c.until&&ready(g,a)&&b.hp<100&&close(a,b)
}
function finish(g,c,kind){
  const seats=participants(g,c)
  delete g.players.find(p=>p.id===c.medic)._care
  if(!seats||!kind)return
  const [a,b]=seats
  a._careNote={kind,sender:true,peer:b.id,until:g.time+2.5}
  if(!b.bot)b._careNote={kind,sender:false,peer:a.id,until:g.time+2.5}
}

export function tickCare(g){
  for(const p of g.players){
    const c=p._care
    if(!c)continue
    if(!valid(g,c))finish(g,c,c.treating?null:'gone')
    else if(p.toolChannel)c.treating=true
  }
}

export function preferredPatient(g,p){
  return p._care&&valid(g,p._care)?p._care.target:null
}

function available(g,p,t){
  return ready(g,p)&&!p.bot&&alive(t)&&p!==t&&p.team===t.team&&t.hp<100&&close(p,t)&&
    !(p.flashUntil>g.time)&&!(p._careAgain>g.time)&&!(t._careAgain>g.time)&&!pair(g,t)
}

export function careView(g,p,allyId){
  if(!live(g)||g.paused||!alive(p)||p.flashUntil>g.time)return
  const treating=g.players.find(q=>q!==p&&q.team===p.team&&alive(q)&&channel(q,p))
  if(treating)return {kind:'treating',sender:false,peer:treating.id,until:treating.toolChannel.until}
  const c=pair(g,p)
  if(c&&valid(g,c)){
    if(p.toolChannel||c.treating)return
    const sender=p.id===c.medic,accept=!sender&&!c.agreed
    return {kind:c.agreed?'waiting':'pending',sender,peer:sender?c.target:c.medic,until:c.until,
      action:(accept?'yes.':'end.')+c.medic+'.'+c.tick}
  }
  if(p._careNote?.until>g.time)return {...p._careNote}
  if(!c&&allyId){
    const t=g.players.find(q=>q.id===allyId)
    if(available(g,p,t))return {kind:'offer',sender:true,peer:t.id,action:ask(p,t)}
  }
}

export function requestCare(g,p,input,choose){
  if(!live(g)||g.paused||!alive(p)||p.bot)return
  const ally=input.startsWith('ask.')&&ready(g,p)?choose(g,p).ally:null
  const row=careView(g,p,ally?.id)
  if(!row?.action||row.action!==input)return
  if(row.kind==='offer'){
    const t=ally
    p._care={medic:p.id,target:t.id,seats:input,tick:g.tick,until:g.time+seconds,agreed:false}
    p._careAgain=t._careAgain=g.time+rest
    delete p._careNote;delete t._careNote
    return
  }
  const c=pair(g,p)
  if(input.startsWith('end.'))finish(g,c,'gone')
  else {c.agreed=true;c.until=g.time+seconds}
}

// Consult only the bot's ordinary observations. Recheck on every movement
// tick so accepting never locks a bot into a timed stun during a fight.
export function waitForMedic(g,p,safe){
  if(!p.bot)return false
  const c=pair(g,p)
  if(!c||c.target!==p.id||!valid(g,c))return false
  if(!safe()){finish(g,c,'busy');return false}
  c.agreed=true
  return true
}
