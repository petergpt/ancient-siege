const sides = ['Radiant', 'Dire']

export function assaultObjective(site, defending, language) {
  const es = language === 'es'
  const ancient = es ? 'Ancestro de ' + sides[site.team] : sides[site.team] + ' Ancient'
  const hp = ancient + ' ' + site.ancientHp + '/' + site.ancientMaxHp
  if (site.ancientAwaitingWave) {
    return hp + (defending
      ? (es ? ' · Detén la siguiente oleada' : ' · Stop the next wave')
      : (es ? ' · Escolta una nueva oleada' : ' · Escort a newer wave'))
  }
  if (!site.shieldOpen) {
    return hp + (defending
      ? (es ? ' · Escudo activo' : ' · Shield up')
      : (es ? ' · Escolta una oleada por un carril despejado' : ' · Escort a wave down a cleared lane'))
  }
  return hp + (defending
    ? (es ? ' · Elimina la escolta' : ' · Clear the attacking wave')
    : (es ? ' · Dispara al Ancestro' : ' · Shoot the Ancient'))
}
