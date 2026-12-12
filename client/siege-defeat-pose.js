// Local art on a separately admitted, private copy of the last engine draw.
// The caller owns the fixed parent, lease, visibility and removal.
function ease(x) { return x * x * (3 - 2 * x); }

export function poseWitnessedSiegeDefeat(visual, {elapsedSeconds, durationSeconds, reducedMotion}) {
  const t = durationSeconds > 0 && Number.isFinite(elapsedSeconds)
    ? Math.min(1, Math.max(0, elapsedSeconds / durationSeconds)) : 0;
  const release = ease(Math.min(1, t / .68));
  const settle = ease(Math.max(0, (t - .36) / .64));
  const amount = reducedMotion ? .20 : 1;
  // Torque releases at the thrower's hinge before the heavy axle beds down.
  // The counter-rotation is deliberately small: the upright crew belongs to
  // the captured engine, and a still-loaded stone stays in its original cup.
  const pitch = amount * (.112 * release - .044 * settle);
  const roll = amount * (.065 * release + .074 * settle);
  visual.rotation.set(pitch, 0, roll, 'YXZ');
  visual.position.set(0, 0, 0);
  visual.updateMatrix();
  const m = visual.matrix.elements;
  // Ground the lowest wheel rim. All four wheels share the .325 m axle,
  // and a phase change here would falsely restart a rolling wheel.
  visual.position.y = .325 * (Math.hypot(m[5], m[9]) - m[5]) + .65 * Math.abs(m[1]) + .50 * Math.abs(m[9]);
  // Only the renderer which cloned this individual retained material may
  // hand out its private settle uniform. A shared draw supplies none.
  const weight = visual.userData.siegeDefeatSettle;
  if (weight) weight.value = amount * (.80 * release + .20 * settle);
}
