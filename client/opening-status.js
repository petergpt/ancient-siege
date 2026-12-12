import {isOpeningAssembly} from '../game/opening.js'

const GO_MS = 1200

export function openingReadyCount(state) {
  return state.mode === 'unranked' && Number.isInteger(state.waitingFor) && state.waitingFor >= 0 && state.waitingFor <= 10
    ? 10 - state.waitingFor : null
}

function liveControlDetail(es, panel) {
  if (panel === 'pause') return es ? 'Reanuda para moverte' : 'Resume to move'
  if (panel) return es ? 'Vuelve al juego para moverte' : 'Return to play to move'
  return es ? 'Movimiento habilitado' : 'Movement unlocked'
}

export function openingTracker() {
  let match, seat, life, assembly = false, goUntil = 0, previous = ''
  let ignore
  function reset(stale) {
    match = seat = life = undefined
    ignore = stale
    assembly = false
    goUntil = 0
    previous = ''
  }
  function sample(state, owner, now, buyKey, lang = 'en', panel = '') {
    if (!state || !owner || state === ignore) return null
    if (state.matchId !== match || owner.id !== seat || owner.deaths !== life) {
      reset()
      match = state.matchId
      seat = owner.id
      life = owner.deaths
    }
    if (!match || state.result || !Number.isFinite(state.time) || !(owner.hp > 0)) {
      assembly = false
      goUntil = 0
      previous = ''
      return null
    }
    const es = lang === 'es'
    let phase, label, clock, detail, announcement, milestone
    if (isOpeningAssembly(state) && state.time < 0) {
      assembly = true
      goUntil = 0
      const seconds = Math.ceil(-state.time)
      const ready = openingReadyCount(state)
      if (state.soloOpeningPending) {
        phase = milestone = 'waiting'
        label = es ? 'Preparando despliegue' : 'Preparing deployment'
        clock = '…'
        detail = es ? 'La señal sonará cuando estés listo.' : 'The horn sounds when you are ready.'
        announcement = label
      } else if (state.waitingFor > 0) {
        phase = 'waiting'
        label = es ? 'Esperando jugadores' : 'Waiting for players'
        clock = ready == null ? '—' : ready + '/10'
        detail = es ? 'La cuenta empieza con 10 jugadores.' : 'Countdown starts with 10 players.'
        milestone = 'waiting'
        announcement = label
      } else if (state.paused) {
        phase = 'waiting'
        label = es ? 'Partida en pausa' : 'Match paused'
        clock = String(seconds)
        detail = es ? 'La cuenta está detenida.' : 'Opening countdown paused.'
        milestone = 'paused'
        announcement = detail
      } else {
        phase = 'countdown'
        clock = String(seconds)
        label = es ? 'Inicio en' : 'Match starts in'
        detail = es ? 'Movimiento bloqueado · ' + buyKey + ' Armería' : 'Movement locked · ' + buyKey + ' Armory'
        if (ready === 10) detail = (es ? '10/10 listos · ' : '10/10 ready · ') + detail
        milestone = seconds <= 5 ? 'final' : 'countdown'
        announcement = milestone === 'final' ? (es ? 'Cuenta final.' : 'Final countdown.') :
          (es ? 'Comienza la cuenta atrás.' : 'Opening countdown started.')
      }
    } else {
      if (assembly && state.phase === 'live' && !state.paused && state.time >= 0 && state.time < GO_MS / 1000 &&
          state.events?.some(e => e.type === 'horn' && e.t === 0)) {
        goUntil = now + GO_MS
      }
      assembly = false
      if (state.phase !== 'live' || state.paused || state.time < 0 || state.time >= GO_MS / 1000 || now >= goUntil) {
        goUntil = 0
        previous = ''
        return null
      }
      phase = milestone = 'go'
      label = es ? 'Partida en curso' : 'Match live'
      clock = es ? '¡YA!' : 'GO'
      detail = liveControlDetail(es, panel)
      announcement = label
    }
    const speak = milestone !== previous
    previous = milestone
    return {phase, label, clock, detail, announcement: speak ? announcement : ''}
  }
  return {reset, sample}
}

export const openingMarkup = `<div id="opening-status" hidden>
  <div id="opening-readout" aria-live="off"><span id="opening-label"></span><strong id="opening-clock"></strong><span id="opening-detail"></span></div>
</div><div id="opening-announcement" role="status" aria-live="polite" aria-atomic="true"></div>`

export function openingPresentation(root) {
  const tracker = openingTracker()
  const node = root.querySelector('#opening-status')
  const field = node.parentElement
  const slot = root.querySelector('#opening-panel-slot')
  const label = node.querySelector('#opening-label'), clock = node.querySelector('#opening-clock')
  const detail = node.querySelector('#opening-detail'), live = root.querySelector('#opening-announcement')
  function put(el, text) {
    if (el.textContent !== text) el.textContent = text
  }
  function place(panel) {
    const parent = panel ? slot : field
    if (node.parentElement !== parent) parent.append(node, live)
    if (node.dataset.phase === 'go') put(detail, liveControlDetail(node.lang === 'es', panel))
  }
  function clear() {
    node.hidden = true
    delete node.dataset.phase
    put(live, '')
  }
  function update(state, owner, now, buyKey, language, panel, followKey, queued) {
    const view = tracker.sample(state, owner, now, buyKey, language, panel)
    place(panel)
    if (!view) { if (!node.hidden) clear(); return }
    node.lang = language === 'es' ? 'es' : 'en'
    live.lang = node.lang
    node.dataset.phase = view.phase
    put(label, view.label)
    put(clock, view.clock)
    const es = language === 'es'
    const travel = queued ? (es ? 'Saldrás al inicio · ' : 'Running at GO · ') + followKey + (es ? ' cancelar' : ' cancel') :
      followKey + (es ? ' correr al inicio' : ' run at GO')
    put(detail, view.phase === 'countdown' && followKey ? travel + '   ·   ' + buyKey + (es ? ' Armería' : ' Armory') : view.detail)
    node.hidden = false
    if (view.announcement) put(live, view.announcement)
    return view
  }
  return {update, place, reset(stale) {tracker.reset(stale); clear(); place(false)}}
}
