// Shared by the authoritative simulation and its owner-only contact hints.
// Keep tutorials, the training range and tours on their authored rules.
export const MATCH_TIME_LIMIT=2400;
export const fieldMatch = options => ['practice','private','unranked'].includes(options?.mode);
export const assaultMatch = options => fieldMatch(options) && options.variant==='ancient-assault';
export const RETURN_ARMOR = 20;
export const armoredReturn = options => fieldMatch(options) &&
  (options.variant==='ancient-assault' || options.variant==='tower-race');
export const CREST = Object.freeze({
  lifetime:35, priority:5, cooldown:12, reach:1.85, radius:5, heal:15, allyHeal:8
});
export const WARD_REACH = 8;
export const WARD_BYPASS = 12;
export const CAMP_REACH = 15;
export const CAMP_REWARDS = Object.freeze({
  small:   {credits:90,  heal:10},
  medium:  {credits:150, heal:16},
  hard:    {credits:240, heal:24},
  ancient: {credits:360, heal:32}
});

// An opening hit keeps its full body damage. A short flurry is less lethal,
// including when it comes from several heroes. A deliberate marksman critical
// is the only single projectile that can still finish a full-health hero.
export function heroImpact(damage, weapon, region, timeSinceHit) {
  const critical = region === 'head';
  const opening = critical && weapon !== 'marksman' ? Math.min(72,damage) : damage;
  return timeSinceHit < .55 ? Math.max(1,Math.floor(opening * .6)) : opening;
}

export function wardCaster(creeps, unit, shooter) {
  if (unit.type !== 'melee' || Math.hypot(unit.x-shooter.x,unit.z-shooter.z) <= WARD_BYPASS) return;
  // Snapshots omit the simulation's wave index, but preserve its stable ID.
  const wave = unit.wave ?? unit.id?.split(':')[3];
  if (wave === undefined) return;
  return creeps.find(c => c.type === 'ranged' && c.hp > 0 && c.team === unit.team &&
    c.lane === unit.lane && (c.wave ?? c.id?.split(':')[3]) === wave &&
    Math.hypot(c.x-unit.x,c.z-unit.z) <= WARD_REACH);
}
