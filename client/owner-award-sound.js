// One strike on the centered wallet bus for a group the receiver has already accepted.
export function playOwnerAwardSound(cue, {out, pitched, hiss, reduced}) {
  if (!out || cue?.kind !== 'award' || !Number.isFinite(cue.delta) || cue.delta <= 0 ||
      !cue.awards?.length) return;

  // A personal last hit gives one bright answering note. Shares keep the single clink.
  // A mixed batch still strikes the wallet once.
  const finish=cue.awards.some(a=>(a.kind==='creep' && a.role==='finish') ||
    (a.kind==='operator' && a.role==='kill'));
  pitched(out, 'sine', 1310, 1288, reduced ? .095 : .142, reduced ? .25 : .31, 0, .002);
  if (finish) pitched(out, 'sine', 1850, 1867, reduced ? .074 : .12, reduced ? .19 : .27, .068, .003);
  else pitched(out, 'sine', 2335, 2280, reduced ? .040 : .072, reduced ? .08 : .14, 0, .002);
  if (!reduced) hiss(out, 3200, 1450, .022, .13, 0, 'bandpass', .49);
}
