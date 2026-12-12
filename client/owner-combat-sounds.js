// The receiver supplies one confirmed owner cue and an already routed, centered bus.
export function playOwnerCombatSound(cue, {out, hiss, pitched, reduced}) {
  if (!out || !cue) return;
  if (cue.kind === 'hurt' && Number.isFinite(cue.lostHp) && cue.lostHp > 0) {
    const weight = .54 + .46 * Math.min(cue.lostHp / 36, 1);
    // A close cloth slap and dull body knock occupy different bands from the hit marker.
    hiss(out, 1650, 540, .058, weight * (reduced ? .27 : .43), 0, 'bandpass', .26);
    pitched(out, 'triangle', 184, 83, reduced ? .070 : .095, weight * .48, .003, .004);
  } else if (cue.kind === 'death') {
    // One falling note and the dry sound of the kit coming to rest, inside the short return beat.
    pitched(out, 'sine', 219, 66, reduced ? .14 : .21, reduced ? .43 : .57, 0, .008);
    hiss(out, 880, 210, reduced ? .076 : .12, reduced ? .22 : .38, .009, 'lowpass', .41);
    if (!reduced) pitched(out, 'triangle', 322, 122, .064, .24, .145, .003);
  }
}
