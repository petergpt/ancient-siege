// The public query describes the rules. Only a room code selects an authority.
const variants = ['regular', 'tower-race', 'loadout', 'lane-camp', 'ancient-assault']
const validRoom = room => typeof room === 'string' && /^[a-f0-9]{6}$/i.test(room)
const validRules = (variant, roster) => variants.includes(variant) &&
  (roster === '5v5' || (roster === '6v6' && variant === 'loadout'))

export function parseRoomQuery(search) {
  const params = new URLSearchParams(search)
  if (['room', 'mode', 'roster'].some(key => params.getAll(key).length > 1)) return null
  const room = params.get('room'), mode = params.get('mode'), roster = params.get('roster') ?? '5v5'
  // Mid Rush uses the Tower Race score and combat rules. It is a solo
  // shortcut only, never a valid private invitation or queue partition.
  if (room === null && mode === 'mid-rush' && roster === '5v5')
    return {room:'', variant:'tower-race', roster, singleLane:true}
  // Standalone chooser shortcuts predate room invitations.
  if (room === null && ((mode === 'loadout-6v6' && !params.has('roster')) || (mode === null && roster === '6v6')))
    return {room:'', variant:'loadout', roster:'6v6'}
  const variant = mode ?? 'regular'
  if ((room !== null && !validRoom(room)) || !validRules(variant, roster)) return null
  return {room: room?.toUpperCase() ?? '', variant, roster}
}

export function roomInvitePath({room, variant = 'regular', roster = '5v5'}) {
  if (!validRoom(room) || !validRules(variant, roster)) throw Error('Invalid private room invitation.')
  const query = new URLSearchParams({room: room.toUpperCase(), mode: variant})
  if (roster === '6v6') query.set('roster', roster)
  return '/?' + query
}

// Keep historical code-only invitations usable on their original release.
export function selectedInvitePath(room, search) {
  const selection = parseRoomQuery(search)
  if (selection?.room !== room) throw Error('Private room invitation changed.')
  const params = new URLSearchParams(search)
  return params.has('mode') || params.has('roster')
    ? roomInvitePath(selection) : '/?room=' + room
}
