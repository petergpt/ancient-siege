// The admitted wrapper is identity-local under the fixed last world transform.
// All support values below are metres in that wrapper's unscaled stance.
function ease(start, end, time) {
  const x = Math.max(0, Math.min(1, (time - start) / (end - start)));
  return x * x * (3 - 2 * x);
}

// Fit to the sole as it rolls from heel to outside edge. At the end of the
// normal fall the outer elbow/shoulder can reach the floor before the boot.
// The planted two-link Quartermaster legs have a narrower tread than the
// other operators' rigid greaves. Both faction finishes use the same fit.
function supportRise(pitch, roll, carrier) {
  const side = Math.sin(roll);
  const up = Math.cos(roll) * Math.cos(pitch);
  const fore = -Math.cos(roll) * Math.sin(pitch);
  const boot = carrier
    ? side * (.157 + up * (.194 - .307 * up)) + .012 * Math.abs(fore) + .128 * fore
    : side * (.214 + up * (.080 - .133 * up)) - .180 * Math.abs(fore) + .160 * fore;
  const shoulder = (carrier ? .306 : .347) * side - (carrier ? 1.33 : 1.14) * up - .040 * fore;
  return Math.max(0, boot, shoulder);
}

export function poseWitnessedOperatorFall(visual, {elapsedSeconds, durationSeconds, crouched, role, reducedMotion}) {
  const t = durationSeconds > 0 && Number.isFinite(elapsedSeconds)
    ? Math.min(1, Math.max(0, elapsedSeconds / durationSeconds)) : 0;
  const load = ease(0, .40, t), fall = ease(.12, .90, t), settle = ease(.85, 1, t);
  // The first few living-eye frames must carry the transfer even if the
  // observer turns away. The earlier shoulder lead blends into the main roll.
  const lead = reducedMotion ? 0 : ease(0, .29, t) * (1 - ease(.35, .74, t));
  const pitch = reducedMotion ? -.055 * load : -.19 * load + .48 * fall - .024 * settle - .085 * lead;
  const roll = reducedMotion ? .14 * fall : (crouched ? 1.42 : 1.50) * fall - .038 * settle + .28 * lead;
  // Weight first travels over the lead leg. The shoulder then comes down,
  // followed by a short recovery from compression against the ground.
  const pivotHeight = crouched ? .29 : .37;
  const carrier = role === 'quartermaster';
  const compress = reducedMotion ? 0 : .019 * ease(.46, .70, t) * (1 - ease(.84, 1, t));
  visual.position.set(pivotHeight * Math.sin(roll), supportRise(pitch, roll, carrier) - compress,
    -pivotHeight * Math.sin(pitch));
  visual.rotation.set(pitch, 0, roll, 'ZYX');
}
