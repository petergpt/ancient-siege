import {assaultMatch} from './encounters.js'
import {TOWER_WINDOW,soleEscort} from './tower-window.js'

// Keep at most one confirmed moment per kind, even after XP or the event
// ring fills. A returning controller keeps their record. A new one starts
// empty, even though the operator retains the seat's level and scoreboard.
function record(g,p,kind,detail={}) {
  if(!p || p.bot || !p.connected || g.phase!=='live' || !assaultMatch(g.options))return
  const book=p._assaultMoments??={}
  const prev=book[kind]
  if(!prev || detail.amount>prev.amount || detail.level>prev.level)
    book[kind]={kind,at:g.time,tick:g.tick,...detail}
}

export function objectiveMoment(g,p,kind,tower) {
  // The Ancient makes each transition once per side. Keep the acting role
  // at that instant, even if another person later occupies the seat.
  // Only the participant's completed match exposes these four possible rows.
  if((kind==='fracture'||kind==='ancient')&&p&&g.phase==='live'&&assaultMatch(g.options)){
    const plays=g._ancientPlays??=[]
    if(!plays.some(hit=>hit.team===p.team&&hit.kind===kind))
      plays.push({kind,team:p.team,actor:p.id,role:p.role,bot:!!p.bot,tick:g.tick,at:g.time})
  }
  record(g,p,kind,tower ? {lane:tower.lane,tier:tower.tier} : {})
}

export function earnedMoment(g,p,reason,place,detail) {
  if(p.bot)return
  if(reason==='escort') {
    const tower=g.structures?.find(b=>b.id===place&&b.type==='tower')
    if(tower)objectiveMoment(g,p,'escort',tower)
  } else if(reason==='finish')record(g,p,reason,detail?.lane?{lane:detail.lane,unit:detail.unit}:{})
  else if(reason==='assist'||reason==='hero')record(g,p,reason,detail?.rival?{rival:detail.rival}:{})
  else if(reason==='laneAssist'||reason==='watcher'||reason==='camp')record(g,p,reason)
}

export function levelMoment(g,p,level) {
  record(g,p,'level',{level})
}

export function bellMoment(g,p,lane) {
  record(g,p,'bell',{lane})
}

export function rallyMoment(g,p,tower,wave,ally) {
  record(g,p,'rally',{wave,ally,lane:tower.lane,tier:tower.tier,amount:Number(tower.hp===0)})
}

// The replay can show the other seat only once the whole match is over.
export function echoMoment(g,p,amount,follow,turn) {
  record(g,p,'echo',{amount,follow,...turn})
}

export function guardMoment(g,p) {
  // The owner already sees how many bolts this particular call blocked.
  // Keep the strongest count and seek to the block that completed it.
  const call=p.lastCry
  if((call?.kind==='guard'||call?.followup) && call.blockedAt===g.time && call.blocked>0)
    record(g,p,'guard',{amount:call.blocked})
}

// The blocked hit really would have removed the last escort. Track actual
// team damage in the two seconds that follow (the tail of the replay clip).
// Tower HP is public. No attacker position or unseen bolt source is shared.
export function escortSave(g,p,c) {
  if(p.bot || !p.connected || !assaultMatch(g.options))return
  const tower=g.structures.find(t=>soleEscort(g,t)===c)
  if(!tower)return
  const save={tower:tower.id,lane:tower.lane,tier:tower.tier,at:g.time,tick:g.tick,damage:0}
  p._lastGuard={...p._lastGuard,save}
  recordSave(p,save)
}

function recordSave(p,save,partner) {
  const book=p._assaultMoments??={}
  const best=book.save
  if(!best || best.tick===save.tick || (!best.down && (save.down || save.damage>best.damage)))
    book.save={kind:'save',...save,partner:partner?.callsign??(best?.tick===save.tick?best.partner:undefined)}
}

export function escortDamage(g,tower,source,amount) {
  if(!assaultMatch(g.options))return
  for(const p of g.players){
    const last=p._lastGuard,prev=last?.save
    if(!prev || prev.tower!==tower.id || g.time-prev.at>2 || g.time<prev.at)continue
    const down=tower.hp===0
    const partner=source.kind==='player' && source!==p && source.team===p.team
    const save={...prev,damage:prev.damage+amount,...(down?{down:true}:{}),
      ...(partner&&down?{finisher:source.callsign}:{})}
    p._lastGuard={...last,save}
    recordSave(p,save,partner?source:null)
    // Both teammates can watch the same five seconds from their own seats.
    if(partner)record(g,source,'finishSave',{at:save.at,tick:save.tick,lane:save.lane,
      tier:save.tier,ally:p.callsign,amount:Number(down),...(down?{finishTick:g.tick}:{})})
  }
}

// Defenders cannot count hidden escorts. Resolve the play privately and
// offer it only at match end, after the shield really closed uninterrupted.
const pendingHolds=new WeakMap()
export function clearEscort(g,p,c) {
  if(p.kind!=='player'||p.bot||!p.connected||!assaultMatch(g.options))return
  for(const tower of g.structures)if(tower.team===p.team&&soleEscort(g,tower)===c){
    const book=p._assaultMoments??={}
    pendingHolds.set(tower,{p,book,at:g.time,tick:g.tick})
  }
}

export function settleHold(g,tower,escorted) {
  const hit=pendingHolds.get(tower)
  if(!hit || (!escorted&&tower.shieldOpen))return
  pendingHolds.delete(tower)
  if(escorted || hit.p._assaultMoments!==hit.book)return
  // Put the cut 60% through the interval so both ends fit the replay's
  // three seconds of lead and two seconds of follow-through.
  record(g,hit.p,'hold',{lane:tower.lane,tier:tower.tier,amount:tower.hp,
    at:hit.at+.6*(g.time-hit.at),tick:Math.round(hit.tick+.6*(g.tick-hit.tick))})
}

// Only the actual recipients of this call can earn a Rush play. Keep the
// start point off the wire. Skip ambiguous hits from an earlier draw or
// a bolt already in flight when the call went out.
const rushStarts=new WeakMap()
export function rememberRush(g,p,c) {
  rushStarts.delete(c)
  if(p.bot || c.windupEnd!==undefined ||
     g.siegeBolts?.some(b=>b.source===c && b.target.type==='tower'))return
  rushStarts.set(c,{p,call:p.lastCry,x:c.x,z:c.z})
}

export function rushImpact(g,c,tower) {
  if(!(c.rushUntil>g.time) || c.hp<=0)return
  const start=rushStarts.get(c)
  // A handoff clears lastCry. Check the exact Rush time because a later
  // block on a separated troop can update the same caller's receipt.
  if(!start || start.p.lastCry?.kind!=='rush' || start.p.lastCry.at!==start.call.at || !(tower._waveImpact.receipt.amount>0) ||
     !tower._waveImpact.witnessed.has(start.p.id) ||
     Math.hypot(start.x-tower.x,start.z-tower.z)<=TOWER_WINDOW.escort ||
     Math.hypot(c.x-tower.x,c.z-tower.z)>TOWER_WINDOW.escort)return
  record(g,start.p,'rush',{lane:tower.lane,tier:tower.tier})
}

// Only use settled, owner-visible outcomes. Do not retain recipient names,
// contact locations, sight reports or a list of everyone in a fight.
export function supportMoment(g,e) {
  if(!(e.amount>0))return
  const p=g.players.find(row=>row.id===e.actor)
  if(e.type==='field_aid_heal' && e.sameSponsor)record(g,p,'aid',{amount:e.amount})
  if(e.type==='dressing' && e.actor!==e.target)record(g,p,'dressing',{amount:e.amount})
  if(e.type==='signature' && e.actor===e.target && e.role===p?.role)
    record(g,p,'signature',{role:e.role,amount:e.amount})
}

// Give an objective, a team play and a milestone independent space. Fill
// empty places from the rest. Merge a simultaneous level into its action.
const groups=[
  ['ancient','fracture','finishSave','hold','tower','bell','rush','escort','watcher','camp'],
  ['save','echo','aid','signature','dressing','guard','assist','laneAssist'],
  ['rally','level','finish','hero']
]
export function finalMoments(p) {
  const book=p._assaultMoments??{}
  const picks=groups.map(keys=>keys.find(k=>book[k]))
  const ranked=groups.flat()
  const promotion=book.level && ranked.find(k=>k!=='level' && book[k]?.at===book.level.at)
  const rows=[]
  for(const key of [...picks,...ranked]){
    if(key==='tower' && book.finishSave?.finishTick!=null && book.tower?.tick===book.finishSave.finishTick)continue
    const item=book[key==='level' && promotion ? promotion : key]
    if(!item || rows.some(row=>row.at===item.at))continue
    const level=book.level?.at===item.at ? book.level.level : null
    rows.push({...item,...(level?{level}:{})})
    if(rows.length===3)break
  }
  return rows.sort((a,b)=>a.at-b.at)
}
