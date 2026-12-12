// The mixer supplies the already positioned output for one admitted terrain impact.
export function playSurfaceImpact(material, { out, pitched, hiss, reduced }) {
  if (!out) return;

  switch (material) {
    case 'wood':
      // A sharp fibre snap over the two damped resonances of a thin board.
      hiss(out, 3250, 1180, 0.034, 0.54, 0, 'bandpass', 0.41);
      pitched(out, 'triangle', 384, 297, 0.103, 0.32, 0.002, 0.002);
      pitched(out, 'sine', 933, 761, 0.052, 0.12, 0.003, 0.002);
      if (!reduced) hiss(out, 2170, 870, 0.045, 0.24, 0.038, 'bandpass', 0.76);
      break;
    case 'trunk':
      // Solid timber absorbs the strike. The loose bark rasps over a short thud.
      pitched(out, 'sine', 186, 91, 0.074, 0.44, 0, 0.002);
      hiss(out, 1220, 310, 0.074, 0.61, 0.001, 'lowpass', 0.58);
      if (!reduced) hiss(out, 1770, 410, 0.039, 0.19, 0.015, 'bandpass', 0.27);
      break;
    case 'stone':
      // Hard mineral click with a brief spray of grit.
      hiss(out, 4250, 1470, 0.042, 0.56, 0, 'bandpass', 0.19);
      pitched(out, 'sine', 2190, 1960, 0.032, 0.17, 0.001, 0.001);
      if (!reduced) hiss(out, 3870, 1760, 0.037, 0.29, 0.025, 'bandpass', 0.85);
      break;
  }
}
