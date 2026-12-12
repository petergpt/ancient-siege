import { drawWatcherIcon } from './watcher-art.js'
import { watcherName } from './watcher-alert.js'
export { watcherName }
const seconds = (end, now) => Math.max(0, Math.ceil(end - now))

function currentSignal(state, team, site) {
  // A detection is private to the owning team. The public lens never proves that somebody was seen.
  return site.owner === team && state.events?.find(e =>
    e.type === 'watcher_signal' && e.site === site.id && e.team === team &&
    e.t <= state.time && e.ends > state.time)
}

export function watcherGuidance(state, me, site, key, route, hold, language = 'en') {
  if (!site || site.kind !== 'site' || site.type !== 'watcher' || !me || me.hp <= 0 ||
      state.phase !== 'live' || state.paused || state.result || (state.observerId && state.observerId !== me.id)) return ''
  const es = language === 'es'
  const near = Math.hypot(site.x - me.x, site.z - me.z) <= 2.5
  const where = !near && route ? route.distance + ' m ' + route.bearing + ' · ' : ''
  if (site.darkUntil > state.time) {
    const wait = seconds(site.darkUntil, state.time)
    return where + (es ? 'Vigía inactivo · Disponible en ' : 'Watcher dark · Claim available in ') + wait + ' s'
  }
  const remaining = seconds(site.activeUntil, state.time) + (es ? ' s restantes' : ' s left')
  if (site.owner === me.team && site.activeUntil > state.time) {
    const signal = currentSignal(state, me.team, site)
    const status = es ? (signal ? 'Movimiento enemigo cerca del vigía' : 'Vigía aliado activo') :
      (signal ? 'Enemy movement near Watcher' : 'Allied Watcher active')
    return where + status + ' · ' + remaining
  }
  const use = hold || (es ? 'Mantén ' : 'Hold ') + key('interact')
  if (site.owner >= 0 && site.activeUntil > state.time) {
    return near ? use + (es ? ' · Desactiva el vigía' : ' · Disable Watcher') :
      where + (es ? 'Vigía enemigo activo · ' : 'Enemy Watcher active · ') + remaining
  }
  if (near) return use + (es ? ' · Activa el vigía (2 s) · Alerta a tu equipo de enemigos cercanos' :
    ' · Claim Watcher (2 s) · Alerts your team to nearby enemies')
  return where + watcherName(site.name, language) + (es ? ' · Actívalo para alertar a tu equipo de enemigos cercanos' :
    ' · Claim to alert your team to nearby enemies')
}

export function drawWatcherMarks(c, at, large, state, me, language = 'en', textScale = 1) {
  c.save()
  for (const site of state.field || []) {
    if (site.kind !== 'site' || site.type !== 'watcher') continue
    const x = at(site.x), y = at(site.z)
    const active = site.owner >= 0 && site.activeUntil > state.time
    const dark = site.darkUntil > state.time
    const finish = dark ? 'dark' : active ? (site.owner === 0 ? 'radiant' : 'dire') : 'neutral'
    drawWatcherIcon(c,x,y,large,finish)
    if (active && !dark) {
      const signal = currentSignal(state, me.team, site)
      if (signal) {
        const elapsed = Math.max(0, state.time - signal.t)
        c.strokeStyle = '#ffe7a1'
        c.lineWidth = large ? 2.4 : 1.7
        c.beginPath()
        c.arc(x, y, (large ? 7 : 3.8) * (1.25 + Math.min(1,elapsed/2)*.55), 0, 2 * Math.PI)
        c.stroke()
        if (large && site.name) {
          c.save()
          const left = x > at(0)
          const tx = x + (left ? -17 : 17)
          const label = watcherName(site.name, language)
          c.textAlign = left ? 'right' : 'left'
          c.font = '600 ' + Math.round(17 * textScale) + 'px "Barlow Condensed",sans-serif'
          c.lineWidth = 5
          c.strokeStyle = '#142327'
          c.fillStyle = '#ffe7a1'
          c.strokeText(label,tx,y+4)
          c.fillText(label,tx,y+4)
          c.restore()
        }
      }
    }
  }
  c.restore()
}
