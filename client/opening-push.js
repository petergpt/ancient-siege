// This is a receipt from the owner projection. The wallet can also change
// from the last hit, purchases and income on the very same tick.
export function openingPushText(state, owner, picture, language) {
  const push = owner?.openingPush
  if (!push || !state.matchId || !Number.isFinite(state.time) || state.result || state.paused ||
      !['assembly', 'live'].includes(state.phase) || owner.connected === false || !(owner.hp > 0) ||
      state.observerId !== owner.id || picture?.phase !== 'self' || picture.ownerId !== owner.id ||
      picture.viewedId !== owner.id || picture.matchId !== state.matchId || picture.deaths !== owner.deaths ||
      push.until !== 180 || !Number.isInteger(push.count) || push.count < 0 || push.count > 2) return ''

  const es = language === 'es'
  const title = es ? 'Avance inicial' : 'Opening push'
  if (push.count === 2) {
    if (!Number.isFinite(push.completedAt) || push.completedAt < 0 || push.completedAt > push.until ||
        state.time < push.completedAt || state.time >= push.completedAt + 4 ||
        !Number.isSafeInteger(push.awarded) || push.awarded < 0 || push.awarded > 100) return ''
    return title + (es ? ' completado' : ' complete') + ' · 2/2 · +' + push.awarded + ' CR'
  }
  if (push.completedAt !== null || push.awarded !== 0 || state.time >= push.until) return ''
  const action = es ? 'Remata creeps de línea a la vista' : 'Last-hit visible lane creeps'
  return action + ' · ' + push.count + (es ? '/2 · Hasta 100 CR' : '/2 · Up to 100 CR')
}
