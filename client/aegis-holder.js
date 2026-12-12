export function aegisVoiceKey(player, team = player?.team) {
  if (!player?.callsign || (team !== 0 && team !== 1)) return null
  return (team === 0 ? 'Radiant' : 'Dire') + ' ' + player.callsign + ' holds the Aegis'
}

export function aegisHolderText(player, language = 'en') {
  if (!aegisVoiceKey(player)) return ''
  const team = player.team === 0 ? 'Radiant' : 'Dire'
  return language === 'es'
    ? player.callsign + ' de ' + team + ' lleva la Égida.'
    : player.callsign + ' of ' + team + ' holds the Aegis.'
}
