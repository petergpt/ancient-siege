// Both messages use the traveler's current server clock, including after a rejoin.
export function nearbyTwinGate(state, player, interactKey) {
  if (state.phase !== 'live' || state.paused || state.lesson || player.hp <= 0 ||
      player.connected === false || player.rearmUntil > state.time) return null
  const site = state.field.find(site => site.type === 'gate' && Math.hypot(site.x - player.x, site.z - player.z) <= 2.8)
  if (!site) return null
  const remaining = Math.ceil((player.gateUntil ?? state.time) - state.time)
  const receipt = player.gateReceipt
  const recentlyBlocked = receipt?.status === 'blocked' && receipt.at <= state.time && state.time < receipt.at + 5
  return {
    site,
    hint: remaining > 0 ? 'Twin Gate recharging · ' + remaining + 's remaining' : 'Twin Gate ready · Hold ' + interactKey + ' to cross',
    notice: recentlyBlocked ? 'Crossing cancelled · Retry available' : '',
  }
}
