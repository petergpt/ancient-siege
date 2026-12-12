// Only the current controller gets these receipts. Keep one of each kind and
// three counters. In particular an eye ping is a signal, never a unique enemy.
import {careView} from './care.js'
import {newTurns,sampleTurns} from './echo-turns.js'
import {echoMoment} from './assault-moments.js'
import {assaultLevels} from './match-xp.js'
import {assaultThresholds,assaultRewards} from './hero-talents.js'

const ledger=p=>p._support??={totals:{}}
function add(p,key,n){
  if(!(n>0))return
  const totals=ledger(p).totals
  totals[key]=(totals[key]??0)+n
}

// Keep the operator callsign on settled actions. A later occupant of the same
// seat may have a different player name.
export function settleDressing(g,p,reason,amount=0,extra){
  const c=p.toolChannel
  if(c?.kind!=='medic')return
  const t=g.players.find(t=>t.id===c.target)
  ledger(p).dressing={at:g.time,life:p.deaths,target:c.target,name:t?.callsign??c.target,
    reason,amount,...(extra?{extra:extra.total}:{})}
  add(p,'healed',(t!==p?amount:0)+(extra?.allies??0))
}

export function aidPaid(g,p,t,amount){
  ledger(p).aid={at:g.time,name:t.callsign??t.id,amount}
  add(p,'healed',amount)
}

export function watchDevice(p,e){
  if(e.kind==='echo'&&!p.bot){
    const s=ledger(p)
    s.echo={id:e.id,first:e.starts+(e._profile?.delay??1),until:e.ends,steps:[],count:0,track:newTurns()}
    add(p,'echoCasts',1)
    s.totals.echoTurns??=0
    return
  }
  if(e.kind!=='eye'&&e.kind!=='chime')return
  const s=ledger(p)
  s.device={id:e.id,kind:e.kind,until:e.ends,pings:0}
  s.totals[e.kind]??=0
}

// Live clients receive their own sounds only. Full counts and the replay
// camera are kept on the authority until the terminal result.
export function sampleEcho(g,e,point){
  const p=g.players.find(q=>q.id===e.owner),d=p?._support?.echo
  if(d?.id!==e.id)return
  if(point){
    d.steps.push({...point,at:g.time})
    if(d.steps.length>3)d.steps.shift()
    d.count++
  }
  if(!d.count)return
  const before=d.track.turned.size
  const rival=sampleTurns(d.track,g.time,d.steps.at(-1),g.players.filter(q=>q.team!==e.team))
  if(rival){
    add(p,'echoTurns',d.track.turned.size-before)
    echoMoment(g,p,d.track.turned.size,rival,d.track.lastTurn)
  }
}

export function sentPing(g,e){
  const p=g.players.find(q=>q.id===e.owner)
  const d=p?._support?.device
  if(d?.id!==e.id)return
  d.pings++
  add(p,e.kind,1)
}

export function endedDevice(g,e){
  if(e.kind==='echo'){
    const d=g.players.find(q=>q.id===e.owner)?._support?.echo
    if(d?.id===e.id){
      d.ended=true
      d.cut=g.time<d.until
      d.until=g.time
      delete d.track
    }
    return
  }
  if(e.kind!=='eye'&&e.kind!=='chime')return
  const d=g.players.find(q=>q.id===e.owner)?._support?.device
  if(d?.id===e.id)d.until=g.time
}

function preview(g,p,choice){
  const {target,ally,range,reason,until}=choice
  const row={}
  if(target)row.target=target.id
  if(ally){
    row.ally=ally.id
    row.range=Math.ceil(range*10)/10
    if(assaultLevels(g)&&!p._matchXp?.places?.has('heal:'+ally.id)){
      const xp=Math.min(assaultRewards.heal,assaultThresholds.at(-1)-(p._matchXp?.xp??0))
      if(xp>0)row.xp=xp
    }
  }
  if(reason)row.reason=reason
  if(until)row.until=until
  return row
}

export function supportView(g,p,choose){
  const s=p._support
  if(g.result)return s&&Object.keys(s.totals).length?{totals:{...s.totals}}:null
  if(g.phase!=='live')return null
  const row={}
  if(p.role==='medic'&&p.hp>0&&!p.toolChannel&&!p._waveCall?.armed&&!(p.toolReadyAt>g.time))
    row.choice=preview(g,p,choose(g,p))
  const care=careView(g,p,row.choice?.ally)
  if(care)row.care=care
  const r=s?.dressing
  if(r&&(g.time-r.at<16||(r.reason==='down'&&p.hp<=0&&p.deaths===r.life)))row.dressing={...r}
  if(s?.aid&&g.time-s.aid.at<16)row.aid={...s.aid}
  if(s?.echo&&g.time-s.echo.until<9){
    const {id,first,until,count,steps,ended,cut}=s.echo
    row.echo={id,first,until,count,steps:ended?[]:steps.slice(),ended:!!ended,cut:!!cut}
  }
  const d=s?.device
  if(d&&g.time-d.until<12)row.device={kind:d.kind,until:d.until,pings:d.pings}
  return Object.keys(row).length?row:null
}
