// Socket distance is measured in the horizontal plane from the operator's feet.
export const SOCKET_REACH = 1.5

export function inSocketReach(socket, player) {
  return (socket.x - player.x) ** 2 + (socket.z - player.z) ** 2 <= SOCKET_REACH ** 2
}

// These gates are known to the operator before pressing Interact. A plant that
// has already started can finish after the escort or its grace window leaves.
export function availableSocketAction(state, socket, player, continuing = false) {
  if (socket.ancientMaxHp > 0 || state.phase !== 'live' || state.paused || player.hp <= 0 || player.connected === false ||
      player.rearmUntil > state.time || (!continuing && player.siegeChannel)) return null
  if (player.team === socket.team) return socket.armedAt != null ? 'defuse' : null
  if (socket.armedAt != null || (!continuing && socket.reason !== 'ready')) return null
  return 'plant'
}
