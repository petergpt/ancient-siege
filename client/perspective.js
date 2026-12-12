// Both the camera and combat readout follow the living ally selected by the server.
export function viewedOperator(state, owner) {
  if (owner.hp > 0) return owner
  return state.players.find(p =>
    p.id === state.observerId && p.team === owner.team && p.hp > 0 &&
    Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)
  ) ?? owner
}
