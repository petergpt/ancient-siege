// Describe only the local, carried item. Horn and recall take the same input
// priority as the field interaction, so an unavailable heal has no key prompt.
export function healingLotus(state, me, key, language) {
  if (!me?.lotus || me.hp <= 0 || state.observerId !== me.id) return ''
  const es = language === 'es'
  const name = es ? 'Loto curativo' : 'Healing Lotus'
  if (state.phase !== 'live' || state.paused || state.result || me.connected === false ||
      me.rearmUntil > state.time || me.hornUntil > state.time || me.fieldChannel ||
      me.siegeChannel || me.toolChannel || me.hp >= 100 || !key) return name
  const heal = Math.min(30, 100 - Math.ceil(me.hp)) || '<1'
  return es ? `Loto +${heal} PS · Detente y mantén ${key} 2\u00a0s` :
    `Lotus +${heal} HP · Stop and hold ${key} 2s`
}
