export function primingChasm(state) {
  if (state.phase !== 'live') return null
  return state.field?.find(site => site.kind === 'site' && site.type === 'chasm' &&
    Number.isFinite(site.previewAt) && site.previewAt > state.time &&
    (site.side === 'top' || site.side === 'bottom')) ?? null
}

export function chasmRadioKey(site) {
  return (site.side === 'top' ? 'North' : 'South') + ' Tormentor chasm priming'
}

export function chasmLocation(site, language) {
  const north = site.side === 'top'
  return language === 'es'
    ? 'Tormentor · Sima ' + (north ? 'norte' : 'sur')
    : 'Tormentor · ' + (north ? 'North' : 'South') + ' chasm'
}

export function chasmCountdown(site, time, language) {
  return (language === 'es' ? 'Se abre en ' : 'Opens in ') + Math.ceil(site.previewAt - time) + ' s'
}

export function chasmReadout(site, time, language = 'en') {
  return site ? chasmLocation(site, language) + ' · ' + chasmCountdown(site, time, language) : ''
}
