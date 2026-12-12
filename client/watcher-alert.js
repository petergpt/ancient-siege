export function watcherName(name, language) {
  if (language !== 'es') return name || 'Watcher'
  if (!name || name === 'Watcher') return 'Vigía'
  const named = /^(North|South) Watcher( \d+)?$/.exec(name)
  return named ? 'Vigía ' + (named[1] === 'North' ? 'norte' : 'sur') + (named[2] || '') : name
}

// A lens scans every three seconds. Keep every map pulse, but announce only
// first contact until two consecutive scans have gone quiet. The event has
// no enemy identity, count or bearing. Use the public site's name.
export function createWatcherAlerts() {
  const seen = new Map()
  let match, side, clock
  return (state, team, event) => {
    const {time, matchId, field} = state
    if (match !== matchId || side !== team || time < clock) seen.clear()
    match = matchId
    side = team
    clock = time
    if (event.type !== 'watcher_signal' || event.team !== team || !(event.t <= time && time < event.ends)) return null
    const site = field?.find(s => s.id === event.site && s.kind === 'site' && s.type === 'watcher')
    if (!site || site.owner !== team || !(site.activeUntil > time) || site.darkUntil > time) return null
    const prior = seen.get(site.id)
    if (prior === undefined || event.t > prior) seen.set(site.id, event.t)
    if (prior !== undefined && event.t - prior < 9) return null
    return {
      en: watcherName(site.name, 'en') + ' · Enemy movement',
      es: watcherName(site.name, 'es') + ' · Movimiento enemigo'
    }
  }
}
