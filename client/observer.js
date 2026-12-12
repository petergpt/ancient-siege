import { matchClockValue, raceName } from './tower-race-hud.js'
import { WEB_VERSION } from './web-version.js'
// Full information is provided only by the server's authenticated delayed feed.
import { tacticalMap } from './map-hud.js'
import { PROTOCOL } from '../game/wire.js'
import { BUILD } from '../game/release.js'
import { WEAPONS } from '../game/combat.js'
import { spanishWeapons } from './sparse-wallet.js'
import { endingSpanish } from './result-beat.js'
import { portrait } from './victory-path.js'

const el = (id) => document.getElementById(id)
let es = false
try {
  es = JSON.parse(localStorage.getItem('siege.settings') || '{}').subtitleLanguage === 'es'
} catch {
  /* The feed works with the default language when settings are unavailable. */
}
const t = (en, spanish) => (es ? spanish : en)
const delay = t('30 s delayed', '30 s de retraso')
const waiting = t('Waiting for combat.', 'A la espera del combate.')
if (es) {
  document.title = 'Ver partida · Ancient Siege'
  document.documentElement.lang = 'es'
  for (const node of document.querySelectorAll('[data-observer-es]'))
    node.textContent = node.dataset.observerEs
  for (const node of document.querySelectorAll('[data-label-es]'))
    node.setAttribute('aria-label', node.dataset.labelEs)
}
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text
}
const clock = (t) =>
  Math.floor(Math.max(0, t) / 60) + ':' + String(Math.floor(Math.max(0, t)) % 60).padStart(2, '0')
const frames = [],
  kills = []
let ws = null,
  last = null,
  view = null,
  viewPromise = null,
  follow = null,
  replay = null,
  latestId = -1,
  renderAt = 0,
  paintAt = 0,
  cameraError = '',
  matchId = null,
  roomCode = ''
el('observe-room').value = new URLSearchParams(location.search).get('room') || ''

function reset() {
  frames.length = kills.length = 0
  last = null
  replay = null
  follow = null
  latestId = -1
  matchId = null
  cameraError = ''
  el('obs-overhead').hidden = el('obs-world').hidden = true
  el('obs-map').setAttribute('aria-pressed', 'true')
  el('obs-clock').textContent = '0:00'
  el('obs-phase').textContent = t('Observer', 'Espectador') + ' · ' + delay
  el('obs-match').textContent = ''
  el('obs-now').hidden = true
  el('obs-message').hidden = false
  el('obs-message').textContent = t('Buffering the delayed feed…', 'Preparando la emisión en diferido…')
  el('obs-roster').replaceChildren()
  el('obs-kills').textContent = waiting
  el('obs-bottom').textContent = ''
}
function disconnect() {
  const old = ws
  ws = null
  old?.close()
  el('observe-live').hidden = true
  el('observe-join').hidden = false
  el('observe-join').querySelector('button').disabled = false
  reset()
}
function message(text) {
  el('observe-notice').textContent = text
}
// Keep the same focusable controls as frames update, even when a new replay
// arrives above the selected one. All public names stay in text nodes.
function updateRows(parent, items, key, describe) {
  const old = new Map(Array.from(parent.children, (b) => [b.dataset[key], b]))
  items.forEach((item, index) => {
    const id = String(item.id)
    let b = old.get(id)
    if (!b) {
      b = document.createElement('button')
      b.dataset[key] = id
      if (key === 'seat') b.append(document.createElement('i'))
      b.append(document.createElement('span'), document.createElement('small'))
    }
    if (parent.children[index] !== b) parent.insertBefore(b, parent.children[index] || null)
    old.delete(id)
    describe(b, item)
  })
  for (const b of old.values()) b.remove()
}
function renderKills() {
  if (!kills.length) return
  const list = el('obs-kills')
  if (!list.children.length) list.replaceChildren()
  updateRows(list, kills.slice(-6).reverse(), 'replay', (b, k) => {
    b.disabled = k.t < (frames[0]?.time ?? Infinity)
    setText(b.firstChild, k.label)
    setText(b.lastChild, clock(k.t))
  })
}
function renderRoster(players) {
  const list = el('obs-roster')
  for (const team of [0, 1]) {
    let group = list.children[team]
    if (!group) {
      group = document.createElement('section')
      group.className = team ? 'obs-team dire' : 'obs-team'
      const title = document.createElement('h3')
      title.textContent = team ? 'Dire' : 'Radiant'
      group.append(title, document.createElement('div'))
      list.append(group)
    }
    updateRows(
      group.lastChild,
      players.filter((x) => x.team === team),
      'seat',
      (b, x) => {
        const selected = String(x.id === follow)
        if (b.getAttribute('aria-pressed') !== selected) b.setAttribute('aria-pressed', selected)
        const face = portrait(x)
        if (b.firstChild.style.backgroundPosition !== face) b.firstChild.style.backgroundPosition = face
        setText(b.children[1], x.name)
        setText(b.lastChild, Math.ceil(x.hp || 0) + t(' HP · ', ' PV · ') + (x.kills || 0) + t(' K', ' B'))
        if (!b.lastChild.title) b.lastChild.title = t('Health · Kills', 'Vida · Bajas')
      },
    )
  }
}
function stateReceived(s) {
  if (!s?.delayed || !Array.isArray(s.players) || !Number.isFinite(s.tick)) return
  if (matchId && matchId !== s.matchId) reset()
  if (matchId !== s.matchId) el('obs-match').textContent = roomCode + ' · ' + s.matchId
  matchId = s.matchId
  if (s.tick === last?.tick && s.phase === last.phase) return
  last = s
  frames.push(s)
  // Keep twenty seconds of already-released action. Live state never enters this window.
  while (frames.length > 192 || (frames.length > 1 && frames[0].time < s.time - 20)) frames.shift()
  const name = (id) => s.players.find((p) => p.id === id)?.name || t('Field', 'Campo')
  for (const e of s.events || []) {
    if (e.id <= latestId) continue
    latestId = e.id
    if (e.type === 'elimination') {
      kills.push({
        id: e.id,
        t: e.t,
        actor: e.actor || e.target,
        label: name(e.actor) + ' › ' + name(e.target),
      })
      if (kills.length > 16) kills.shift()
    }
  }
  renderKills()
}
el('observe-join').addEventListener('submit', (e) => {
  e.preventDefault()
  disconnect()
  const room = el('observe-room').value.trim(),
    key = el('observe-key').value
  const socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws')
  ws = socket
  message(t('Connecting…', 'Conectando…'))
  el('observe-join').querySelector('button').disabled = true
  socket.onopen = () => {
    if (socket === ws)
      socket.send(
        JSON.stringify({
          type: 'join',
          mode: 'observe',
          protocol: PROTOCOL,
          build: BUILD,
          webVersion: WEB_VERSION,
          room,
          key,
        }),
      )
  }
  socket.onmessage = (event) => {
    if (socket !== ws) return
    let m
    try {
      m = JSON.parse(event.data)
    } catch {
      return
    }
    if (m.type === 'error') {
      disconnect()
      message(
        es && m.message === 'Observer access requires the event credential and room code.'
          ? 'Comprueba el código de sala y la clave de observador del evento.'
          : m.message,
      )
      el('observe-key').focus()
      return
    }
    if (m.type === 'welcome' && m.playerId === null) {
      el('observe-key').value = ''
      el('observe-join').hidden = true
      el('observe-live').hidden = false
      roomCode = m.room
      el('obs-match').textContent = m.room + ' · ' + m.matchId
      el('obs-map').focus()
      message('')
      return
    }
    if (m.type === 'state') {
      stateReceived(m.state)
    }
  }
  socket.onclose = () => {
    if (socket === ws) {
      disconnect()
      message(
        t(
          'Connection closed. Enter the observer key to rejoin.',
          'Conexión cerrada. Vuelve a introducir la clave de observador.',
        ),
      )
      el('observe-key').focus()
    }
  }
  socket.onerror = () => {
    if (socket === ws)
      message(t('Could not connect to the match server.', 'No se pudo conectar al servidor.'))
  }
})
async function followSeat(seat) {
  cameraError = ''
  follow = seat
  el('obs-world').hidden = false
  el('obs-overhead').hidden = true
  if (!view) {
    try {
      viewPromise ??= import('./view.js').then((m) => m.createView(el('obs-world')))
      view = await viewPromise
    } catch (err) {
      viewPromise = null
      if (!follow) return
      follow = null
      cameraError =
        t('First-person view unavailable. ', 'Vista en primera persona no disponible. ') + err.message
      return
    }
  }
  if (!follow) return
  view.resize()
  view.unlockAudio?.()
}
el('obs-map').onclick = () => {
  cameraError = ''
  follow = null
  replay = null
  el('obs-now').hidden = true
}
el('obs-now').onclick = () => {
  el('obs-map').focus()
  replay = null
  el('obs-now').hidden = true
}
el('obs-disconnect').onclick = () => {
  disconnect()
  message('')
  el('observe-key').focus()
}
el('obs-roster').onclick = (e) => {
  const b = e.target.closest('[data-seat]')
  if (b) {
    replay = null
    el('obs-now').hidden = true
    followSeat(b.dataset.seat)
  }
}
el('obs-kills').onclick = (e) => {
  const b = e.target.closest('[data-replay]')
  if (!b) return
  const k = kills.find((k) => k.id === Number(b.dataset.replay))
  if (!k || !last) return
  const start = Math.max(frames[0].time, k.t - 3.5),
    end = Math.min(last.time, k.t + 1.5)
  const clip = frames.filter((s) => s.time >= start && s.time <= end)
  if (!clip.length) return
  replay = { clip, start: performance.now(), t: clip[0].time, end: clip.at(-1).time }
  el('obs-now').hidden = false
  followSeat(k.actor)
}
function paint(s, p) {
  renderRoster(s.players)
  const until =
    (replay ? t('Kill replay', 'Repetición de baja') : t('Observer', 'Espectador')) + ' · ' + delay
  const race = s.towerRace
  const format = raceName(es ? 'es' : 'en', s.singleLane)
  setText(
    el('obs-phase'),
    race
      ? until +
          ' · ' + format + ' · Radiant ' +
          race.totals[0] +
          ' – ' +
          race.totals[1] +
          ' Dire'
      : until,
  )
  setText(el('obs-clock'), (s.time < 0 ? '−' : '') + clock(race ? matchClockValue(s) : Math.abs(s.time)))
  el('obs-world').hidden = !p
  el('obs-overhead').hidden = !!p
  el('obs-map').setAttribute('aria-pressed', String(!p))
  const bottom = el('obs-bottom')
  if (!p) {
    tacticalMap(el('obs-overhead'), s, { id: null, team: -1 }, true, true, es ? 'es' : 'en')
    if (!bottom.children.length) {
      const labels = es ? ['SUP', 'MED', 'INF'] : ['TOP', 'MID', 'BOTTOM']
      bottom.title = t('Lane creeps', 'Súbditos por línea') + ' · Radiant / Dire'
      const label = document.createElement('span')
      label.className = 'obs-count-title'
      label.textContent = t('Creeps', 'Súbditos') + '　'
      bottom.replaceChildren(label)
      for (const [i, name] of labels.entries()) {
        const count = document.createElement('span')
        count.append(name + '  ', document.createElement('b'), ' / ', document.createElement('i'))
        if (i) bottom.append('　 ·　 ')
        bottom.append(count)
      }
    }
    for (const [i, lane] of ['top', 'mid', 'bottom'].entries()) {
      const creeps = s.creeps.filter((v) => v.lane === lane && v.hp > 0)
      const cells = bottom.children[i + 1].children
      for (const team of [0, 1]) setText(cells[team], String(creeps.filter((v) => v.team === team).length))
    }
  } else {
    bottom.title = ''
    setText(
      bottom,
      p.name +
        '　/　' +
        ((es && spanishWeapons[p.weapon]) || WEAPONS[p.weapon]?.name || p.role) +
        '　 ·　' +
        Math.ceil(p.hp) +
        t(' HP', ' PV'),
    )
  }
  let notice = cameraError
  if (s.result) {
    if (s.result.reason === 'tower race' && race) {
      const winner = s.result.winner
      notice =
        winner == null
          ? t(format+' draw', 'Empate en '+format)
          : (winner === 0 ? 'Radiant' : 'Dire') + t(' wins ', ' gana ')+format
    } else notice = es ? endingSpanish(s.result.reason) : s.result.reason
  } else if (p && !view) notice = t('Loading camera…', 'Cargando cámara…')
  setText(el('obs-message'), notice)
  el('obs-message').hidden = !notice
}
function frame(now) {
  const dt = Math.min(0.09, (now - renderAt) / 1000)
  renderAt = now
  let state = last
  if (replay) {
    const t = replay.t + (now - replay.start) / 1000
    state = replay.clip.find((s) => s.time >= t) ?? replay.clip.at(-1)
    if (t > replay.end + 0.6) {
      replay = null
      if (document.activeElement === el('obs-now')) el('obs-map').focus()
      el('obs-now').hidden = true
      state = last
    }
  }
  if (state && !el('observe-live').hidden) {
    const p = follow ? state.players.find((x) => x.id === follow) : null
    if (p && view) view.render(state, p.id, { ...p, fov: 80, bob: 0.3, shake: 0.25 }, dt)
    if (now - paintAt > 120) {
      paint(state, p)
      paintAt = now
    }
  }
  requestAnimationFrame(frame)
}
// The world renderer tracks its canvas size, including when the replay controls wrap.
window.addEventListener('resize', () => {
  if (!el('obs-world').hidden) view?.resize()
})
window.addEventListener('pagehide', () => {
  ws?.close()
  view?.dispose()
})
requestAnimationFrame(frame)
