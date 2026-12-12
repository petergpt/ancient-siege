// Receiver-relative art for an already admitted, centered objective output.
// All offsets are seconds on the supplied helpers' audio clock.
export function playStructureConsequence(kind, {out, pitched, hiss, reduced}) {
  if (!out) return;
  switch (kind) {
    case 'opposingTower':
    case 'friendlyTower': {
      const rising = kind === 'opposingTower';
      // The stone breaks once. A short iron tick gives the break an edge.
      pitched(out, 'triangle', 172, 76, .093, .38);
      hiss(out, 2340, 510, .096, .43, .004, 'bandpass', .31);
      if (!reduced) pitched(out, 'sine', 1261, 982, .054, .092, .019);
      // Two struck notes share a fourth. Let the second pitch come to rest.
      const first = rising ? 392 : 523.25;
      const last = rising ? 523.25 : 392;
      pitched(out, 'triangle', first * 1.012, first, .102, .27, .065, .009);
      pitched(out, 'triangle', last * 1.008, last, .163, .29, .171, .013);
      break;
    }
    case 'opposingBarracks':
    case 'friendlyBarracks': {
      const rising = kind === 'opposingBarracks';
      // Two low, uneven slab falls; a little rubble follows the heavier one.
      pitched(out, 'triangle', 142, 73, .091, .31);
      hiss(out, 1570, 490, .078, .38, 0, 'bandpass', .74);
      pitched(out, 'triangle', 185, 89, .117, .37, .083);
      if (!reduced) hiss(out, 1970, 590, .107, .31, .089, 'bandpass', .43);
      // A lower three-note figure makes barracks identifiable on one speaker.
      const notes = rising ? [220, 277.18, 329.63] : [329.63, 261.63, 220];
      pitched(out, 'triangle', notes[0], notes[0], .086, .30, .151, .012);
      pitched(out, 'triangle', notes[1], notes[1], .089, .30, .233, .012);
      pitched(out, 'triangle', notes[2], notes[2], .150, .33, .321, .018);
      break;
    }
  }
}
