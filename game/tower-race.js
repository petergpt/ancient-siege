// Team points spend no credits and use only public tower losses and confirmed operator final blows.
export const RACE_SECONDS = 300;
export const MID_RUSH_SECONDS = 180;
export const RACE_RESPAWN_SECONDS = 5;
export const TOWER_POINTS = 5;

// Mid Rush is a solo rules option. A stale practice choice must not change
// an ordinary race in a private or public room, nor a separate drill.
export const midRush = options => options?.mode === 'practice' &&
  options.variant === 'tower-race' && options.singleLane === true;
export const raceDuration = options => midRush(options) ? MID_RUSH_SECONDS : RACE_SECONDS;

export function towerRaceScore(game) {
  const towers = [0, 0];
  const single = midRush(game.options);
  for (const building of game.structures) {
    if (single && building.lane !== 'mid' && building.tier !== 4) continue;
    if (building.type === 'tower' && building.hp <= 0) towers[1 - building.team]++;
  }
  const finishes = [...game.raceFinishes];
  const totals = towers.map((n, team) => n * TOWER_POINTS + finishes[team]);
  return { endsAt: raceDuration(game.options), towerValue: TOWER_POINTS, towers, finishes, totals };
}

export function finishTowerRace(game) {
  const score = towerRaceScore(game);
  const [radiant, dire] = score.totals;
  const winner = radiant === dire ? null : Number(dire > radiant);
  game.end({winner, reason: 'tower race', towerRace: score});
}
