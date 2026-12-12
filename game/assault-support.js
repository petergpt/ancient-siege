// Assault support rounds trade penetration through hostile creeps for a
// stronger first impact on an exposed tower.
export function assaultSupportRounds(options,weapon) {
  return weapon==='support' && options?.variant==='ancient-assault' &&
    ['practice','private','unranked'].includes(options.mode);
}

// Shared by the opening catalog and the match. Keep this module data-only
// so inspecting a choice never pulls the simulation into the landing screen.
export function lanePerks(options) {
  return (options?.variant==='ancient-assault'||options?.variant==='tower-race') &&
    ['practice','private','unranked'].includes(options.mode);
}
export const SIGILS=Object.freeze({
  bounty:35,siphon:12,mend:8,arc:32,giant:2,tower:140
});
