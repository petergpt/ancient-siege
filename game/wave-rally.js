// A horn number is only unique inside a team and lane. Participant snapshots
// already contain every allied troop and its immutable horn in the unit ID.
export const rallyNumber = c => c.wave ?? Number(c.id?.split(':')[3]);

export function rallyUnits(state,team,call){
  if(!call?.rally)return [];
  return (state.creeps??[]).filter(c=>c.hp>0 && c.team===team &&
    c.lane===call.lane && rallyNumber(c)===call.rally);
}

// Follow the champion, then the engine. When it falls, the other survivors of the
// same horn keep the call alive. Never drift onto a later wave in that lane.
export const rallyPoint = units => units.find(c=>c.vanguard) ?? units.find(c=>c.type==='siege') ?? units[0];

export function joinedRally(state,me){
  const call=state?.squadCall;
  return me && call?.rally && call.until>state.time &&
    (call.actor===me.id || call.joined.includes(me.id)) ? call : null;
}
