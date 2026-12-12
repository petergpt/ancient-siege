export function towerPushText(state, owner, picture, language) {
  const push = owner?.towerPush
  if (!push || !state?.matchId || !Number.isFinite(state.time) || state.phase !== 'live' ||
      state.paused || state.result || owner.connected === false || !(owner.hp > 0) || !owner.id ||
      state.observerId !== owner.id || picture?.phase !== 'self' || picture.ownerId !== owner.id ||
      picture.viewedId !== owner.id || picture.matchId !== state.matchId || picture.deaths !== owner.deaths) return ''

  const {start, until, eligibleAt, damage, awarded, completedAt} = push
  if (!Number.isInteger(start) || start < 180 || start > 2340 || start % 180 !== 0 ||
      until !== Math.min(start + 180, 2400) || state.time < start || state.time >= until ||
      !Number.isFinite(eligibleAt) || eligibleAt < start + 3 || eligibleAt >= until ||
      !Number.isFinite(damage) || damage < 0 || damage > 25) return ''

  const es = language === 'es'
  if (damage === 25) {
    if (!Number.isFinite(completedAt) || completedAt < eligibleAt || completedAt > state.time ||
        state.time >= completedAt + 4 || !Number.isSafeInteger(awarded) || awarded < 0 || awarded > 50) return ''
    return (es ? 'Asedio completado' : 'Tower push complete') + ' · +' + awarded + ' CR'
  }
  if (completedAt !== null || awarded !== 0 || (state.time < eligibleAt && damage > 0)) return ''

  const wait = Math.ceil(eligibleAt - state.time)
  const lead = wait > 0 ? (es ? 'En ' : 'In ') + wait + ' s · ' : ''
  const objective = es ? 'Con tu oleada, daña torres expuestas' : 'With your wave, hit exposed towers'
  return lead + objective + ' · ' + Math.floor(damage) + (es ? '/25 PV · Hasta 50 CR' : '/25 HP · Up to 50 CR')
}
