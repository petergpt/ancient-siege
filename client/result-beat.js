// A full plant pulse names a seat. Its occupant comes from the live public
// roster on either side of that pulse. The first state after welcome can
// replay a pulse from before the current participant took the seat.
export function observedPlant(event, known, before, now, participant) {
  if (event.type !== 'planted' || ![0, 1].includes(event.team) || !Number.isFinite(event.t) ||
      typeof event.socket !== 'string' || !now.matchId || !now.room) return null
  if (known?.id === event.id && known.t === event.t && known.socket === event.socket &&
      known.team === event.team && known.matchId === now.matchId && known.room === now.room &&
      (event.player == null || (event.player === known.player && event.fuseEnd === known.fuseEnd))) return known
  if (!event.player || !Number.isFinite(event.fuseEnd) || !Number.isInteger(event.tick) ||
      before?.phase !== 'live' || now.phase !== 'live' || before.room !== now.room ||
      before.matchId !== now.matchId || !now.observerId || before.observerId !== now.observerId ||
      !(before.tick < event.tick && event.tick <= now.tick)) return null

  const earlier = before.players.find(p => p.id === event.player)
  const actor = now.players.find(p => p.id === event.player)
  if (!actor?.name || !earlier || actor.team !== event.team || earlier.team !== actor.team ||
      typeof actor.bot !== 'boolean' || earlier.bot !== actor.bot || earlier.name !== actor.name ||
      earlier.connected !== true || actor.connected !== true) return null
  return {
    id: event.id, player: actor.id, name: actor.name, bot: actor.bot, team: actor.team,
    matchId: now.matchId, room: now.room, socket: event.socket, t: event.t, fuseEnd: event.fuseEnd,
    participant: actor.id === now.observerId && !actor.bot ? participant : null,
  }
}

const sides = ['Radiant', 'Dire']
const endings = {
  'Ancient destroyed': ['Ancient destroyed', 'Ancestro destruido'],
  'Both Ancients destroyed': ['Both Ancients were destroyed', 'Ambos Ancestros fueron destruidos'],
  'double detonation': ['Both Ancients detonated', 'Ambos Ancestros detonaron'],
  'time limit': ['Time limit reached', 'Se agotó el tiempo'],
  'practice-left': ['Bot match ended', 'Terminó la partida de práctica'],
  'host-reset': ['Match reset', 'Partida reiniciada'],
  'assembly-disconnect': ['Assembly ended', 'Terminó la preparación'],
  'service-shutdown': ['Server closed', 'Servidor cerrado'],
  'Training skipped': ['Exercise skipped', 'Ejercicio omitido'],
  'river duel': ['River Duel', 'Duelo del río'],
  'Map tour complete': ['Map tour complete', 'Recorrido del mapa completado'],
}

const trainingOutcomes = {
  'Mid tower held':'La torre central resistió', 'Mid tower lost':'La torre central cayó',
  'Roshan remains contested':'Roshan sigue en disputa', 'A teammate holds the Aegis':'Un compañero tiene la Égida',
  'Roshan fell and dropped the Aegis':'Roshan cayó y soltó la Égida', 'Roshan fell':'Roshan cayó',
}
export function endingSpanish(reason) {
  if (typeof reason === 'string' && reason.startsWith('Training complete · ')) {
    const parts = reason.slice('Training complete · '.length).split('. ').map(s => trainingOutcomes[s.replace(/\.$/,'')])
    return ['Ejercicio completado', ...parts.filter(Boolean)].join(' · ')
  }
  return ({detonation:'Detonación',forfeit:'Rendición'})[reason] || endings[reason]?.[1] || 'Fin de la partida'
}

const roles = {
  scout: ['Scout', 'Explorador'], warden: ['Warden', 'Guardián'],
  trickster: ['Trickster', 'Embaucador'], medic: ['Medic', 'Médico'],
  quartermaster: ['Quartermaster', 'Intendente'],
}

function lastInnerTowerFall(state, defender, armedAt) {
  if (state.phase !== 'ended' || !state.room || !state.matchId ||
      !['practice','private','unranked'].includes(state.mode) ||
      (state.variant ?? 'regular') !== 'regular' || state.towerRace ||
      armedAt > state.result.time || !Array.isArray(state.timeline)) return null
  const towers = state.structures?.filter(s => s.type === 'tower' && s.tier === 4 && s.team === defender)
  if (towers?.length !== 2 || towers[0].id === towers[1].id || towers.some(s => s.hp !== 0)) return null

  // The public event's team is the attacker. Its entity identifies the fallen tower.
  const falls = state.timeline.filter(e => e.type === 'structure_destroyed' && towers.some(s => s.id === e.entity))
  if (falls.length !== 2 || falls[0].entity === falls[1].entity ||
      falls.some(e => e.team !== 1 - defender || e.tier !== 4 || !Number.isSafeInteger(e.id) || e.id <= 0 ||
        !Number.isSafeInteger(e.tick) || e.tick < 0 || e.tick > state.tick ||
        !Number.isFinite(e.t) || e.t < 0 || e.t > armedAt)) return null
  const [first, last] = falls.sort((a,b) => a.id - b.id)
  if (first.id === last.id || first.tick > last.tick || first.t > last.t) return null
  return last.t
}

export function resultBeat(state, owner, history, language, participant) {
  const es = language === 'es', locale = es ? 1 : 0
  const { winner, reason, time } = state.result || {}
  const won = winner === 0 || winner === 1
  const ending = es && reason?.startsWith('Training complete · ') ? endingSpanish(reason) : endings[reason]?.[locale]
  const observedReason = typeof reason === 'string' ? reason.replaceAll('-', ' ') : ''
  const draw = !won && ['double detonation', 'Both Ancients destroyed', 'time limit', 'tower race', 'river duel'].includes(reason)
  const outcome = won ? (winner === owner.team ? 'victory' : 'defeat') : state.lesson ? 'exercise' : draw ? 'draw' : 'ended'
  const title = {
    victory: ['Victory', 'Victoria'], defeat: ['Defeat', 'Derrota'], draw: ['Draw', 'Empate'],
    exercise: ['Exercise complete', 'Fin del ejercicio'], ended: ['Match ended', 'Fin de la partida'],
  }[outcome][locale]
  const beat = {
    outcome, title, time: Number.isFinite(time) ? time : state.time,
    headline: ending || (won ? (es ? sides[winner] + ' ganó' : sides[winner] + ' won') : observedReason || title),
    role: roles[owner.role]?.[locale], site: null, plant: null,
  }
  if (reason === 'river duel' && state.result.duel) {
    const points = state.result.duel.scores
    beat.headline = (es ? 'Duelo del río' : 'River Duel')+' · '+points[owner.team]+' – '+points[1-owner.team]
  }
  if (reason === 'tower race' && state.result.towerRace) {
    const [radiant,dire] = state.result.towerRace.totals
    const verdict = won ? sides[winner]+(es?' gana':' wins') : (es?'Empate':'Draw')
    beat.headline = verdict+' · Radiant '+radiant+' – '+dire+' Dire'
  }
  if (won && reason === 'forfeit') {
    beat.headline = sides[winner] + (es ? ' ganó por rendición' : ' won by forfeit')
  }
  if (won && reason === 'Ancient destroyed') {
    beat.site = sides[1-winner]
    beat.headline = sides[winner] + (es ? ' destruyó el Ancestro de ' + beat.site : ' destroyed the ' + beat.site + ' Ancient')
    return beat
  }
  if (!won || reason !== 'detonation') return beat

  beat.site = sides[1-winner]
  beat.headline = sides[winner] + (es ? ' detonó el Ancestro de ' + beat.site : ' detonated the ' + beat.site + ' Ancient')
  const socket = state.sockets?.find(site => site.team === 1-winner && Number.isFinite(site.armedAt) &&
    Number.isFinite(site.fuseEnd) && site.fuseEnd === time)
  if (!socket) return beat
  const fall = lastInnerTowerFall(state, socket.team, socket.armedAt)
  if (fall !== null) beat.base = { t: fall, text: es
    ? 'Cayó la última torre interior de ' + beat.site : beat.site + '’s last inner tower fell' }
  const matches = history.filter(({ plant }) => plant && plant.room === state.room && plant.matchId === state.matchId &&
    plant.team === winner && plant.socket === socket.id &&
    plant.t === socket.armedAt && plant.fuseEnd === socket.fuseEnd)
  if (matches.length !== 1) return beat
  const plant = matches[0].plant
  const self = Boolean(participant) && plant.participant === participant && plant.player === owner.id &&
    plant.name === owner.name && !owner.bot && owner.team === plant.team
  const name = plant.name + (plant.bot ? ' (bot)' : '')
  beat.plant = { t: plant.t, text: self ? (es ? 'Colocaste la carga' : 'You planted the charge')
    : name + (es ? ' colocó la carga' : ' planted the charge') }
  return beat
}

// A cleared lane is established only when both different barracks have fallen.
// It need not be the lane the final operator used. Never infer that route.
function baseFalls(state,defender,es,before) {
  const buildings=state.structures?.filter(b=>b.team===defender)??[]
  const falls=state.timeline?.filter(e=>e.type==='structure_destroyed')??[]
  const pair=targets=>{
    if(targets.length!==2||targets[0].id===targets[1].id||targets.some(b=>b.hp!==0))return null
    const hits=falls.filter(e=>targets.some(b=>b.id===e.entity)).sort((a,b)=>a.id-b.id)
    if(hits.length!==2||hits[0].entity===hits[1].entity||hits[0].id>=hits[1].id||
      hits[0].tick>hits[1].tick||hits[0].t>hits[1].t)return null
    return hits.every(e=>{
      const target=targets.find(b=>e.entity===b.id)
      return e.team===1-defender&&e.lane===target.lane&&e.tier===target.tier&&
        Number.isSafeInteger(e.id)&&e.id>0&&Number.isSafeInteger(e.tick)&&e.tick>=0&&e.tick<=state.tick&&
        Number.isFinite(e.t)&&e.t>=0&&e.t<=before
    })?hits[1].t:null
  }
  const inner=pair(buildings.filter(b=>b.type==='tower'&&b.tier===4))
  const lanes={top:['Top','superior'],mid:['Mid','central'],bottom:['Bottom','inferior']}
  const breaks=Object.entries(lanes).flatMap(([lane,label])=>{
    const at=pair(buildings.filter(b=>b.type==='barracks'&&b.lane===lane))
    if(at===null||inner!==null&&at>inner)return []
    return [{at,title:es?'Cayeron los cuarteles del carril '+label[1]:label[0]+' barracks fell'}]
  }).sort((a,b)=>a.at-b.at)
  return [...breaks.slice(0,1),...(inner===null?[]:[{at:inner,title:es?'Cayó la última torre interior':'Last inner tower fell'}])]
}

export function assaultEnding(state,owner,es=false) {
  if(state.phase!=='ended'||state.variant!=='ancient-assault'||!state.result)return []
  const {winner,reason,time}=state.result
  if(!Number.isFinite(time)||time<0||!Number.isSafeInteger(state.tick)||state.tick<0)return []
  const fell=reason==='Ancient destroyed'&&[0,1].includes(winner)
  const both=reason==='Both Ancients destroyed'&&winner==null
  const limit=reason==='time limit'&&winner==null
  if(!fell&&!both&&!limit)return []
  const steps=[]
  for(const team of [0,1]){
    if(fell&&winner!==team)continue
    const site=state.sockets?.find(s=>s.team===1-team)
    const hits=Array.isArray(state.ancientPlays)?state.ancientPlays.filter(hit=>hit?.team===team):[]
    const shot=kind=>{
      const matches=hits.filter(hit=>hit.kind===kind)
      if(matches.length!==1)return null
      const hit=matches[0],role=roles[hit.role]?.[es?1:0]
      if(!role||typeof hit.bot!=='boolean'||!state.players?.some(p=>p.id===hit.actor&&p.team===team)||
        !Number.isSafeInteger(hit.tick)||hit.tick<0||hit.tick>state.tick||
        !Number.isFinite(hit.at)||hit.at<0||hit.at>time)return null
      const final=kind==='ancient'
      if(final?(limit||site?.ancientHp!==0||site.ancientPhase!=='destroyed'||hit.at!==time||hit.tick!==state.tick):
        !['fractured','destroyed'].includes(site?.ancientPhase))return null
      const mine=!hit.bot&&owner.id===hit.actor&&owner.matchXp?.moments?.some(m=>
        m.kind===kind&&m.tick===hit.tick&&m.at===hit.at)
      const by=mine?(es?'Tú':'You'):(es?role+' de '+sides[team]:sides[team]+' '+role)+(hit.bot?' · bot':'')
      const title=final?(es?'Golpe final':'Final hit'):(es?'Ancestro fracturado':'Ancient fractured')
      return {at:hit.at,tick:hit.tick,team,kind,camera:hit.actor,key:team+'-'+kind,title,by,text:title+' · '+by}
    }
    const fracture=shot('fracture'),finish=shot('ancient')
    if(fell)steps.push(...baseFalls(state,1-team,es,fracture?.at??time))
    if(fracture&&!both&&(!finish||fracture.tick<finish.tick))steps.push(fracture)
    if(finish)steps.push(finish)
  }
  if(limit){
    steps.sort((a,b)=>a.tick-b.tick)
    for(const team of [0,1]){
      const site=state.sockets?.find(s=>s.team===team)
      if(site?.ancientHp>0&&site.ancientHp<=site.ancientMaxHp)
        steps.push({team,title:es?'Ancestro de '+sides[team]:sides[team]+' Ancient',
          by:site.ancientHp+' / '+site.ancientMaxHp+(es?' PV al final':' HP remaining')})
    }
  }
  return steps
}
