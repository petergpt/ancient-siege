const soloModes = new Set(['practice', 'training', 'range', 'tour', 'duel']);

export function isSoloMatch(mode) {
  return soloModes.has(mode);
}
