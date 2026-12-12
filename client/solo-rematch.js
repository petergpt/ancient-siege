// The draft is private to this page. A rematch pays the ordinary fountain
// price again, with a new sequence and receipt for the new match.
export function starterBasket(items) {
  return Array.isArray(items) && items.length === 1
    ? {kind:'basket', items:[...items], seq:null, timer:null} : null;
}

export function createSoloRematch({mode, room, variant = 'regular', roster = '5v5', singleLane, starterItems, formation}, run, overhead) {
  if (mode !== 'practice' || room || !Array.isArray(starterItems) || starterItems.length > 1) return null;
  const items = [...starterItems];
  const camera = overhead ? 'overhead' : 'first-person';
  const matches = seat => seat?.mode === 'practice' && seat.isHost && seat.variant === variant &&
    seat.roster === roster && !!seat.singleLane === !!singleLane && seat.room && seat.matchId && seat.playerId;
  let request;
  return {
    request(seat) {
      request = null;
      if (!matches(seat)) return null;
      request = {room:seat.room, playerId:seat.playerId, matchId:seat.matchId};
      return camera;
    },
    cancel() { request = null; },
    welcome(seat) {
      // Consume even a duplicate or mismatched welcome. A reconnect can
      // restore the real inventory but must never buy a second time.
      const prior = request;
      request = null;
      if (!prior || !matches(seat) || seat.room !== prior.room ||
          seat.playerId !== prior.playerId || seat.matchId === prior.matchId) return null;
      return {lane:formation, run:!!(formation && run), order:starterBasket(items)};
    },
  };
}
