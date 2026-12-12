// Public destruction receipts contain the defender and the damaged lane, independent
// of the living ally whose camera or ears a dead participant is following.
const lanes = {top: 'superior', mid: 'central', bottom: 'inferior'};

export function structureReport(event, team, exposed, language) {
  if (event.type !== 'structure_destroyed' || (team !== 0 && team !== 1) ||
      (event.defender !== 0 && event.defender !== 1) || event.team !== 1 - event.defender) return null;
  const {building, tier, lane, barracks} = event;
  const tower = building === 'tower';
  if (tower ? ![1, 2, 3, 4].includes(tier) :
      building !== 'barracks' || !['melee', 'ranged'].includes(barracks)) return null;
  if (!(tower && tier === 4) && !Object.hasOwn(lanes, lane)) return null;
  const side = event.defender === 0 ? 'Radiant' : 'Dire';
  const allied = team === event.defender;
  if (tower && tier === 4 && allied) {
    if (typeof exposed !== 'boolean') return null;
    return {home: side + (exposed ? ' Ancient exposed' : ' has one inner tower left'), priority: exposed ? 4 : 3};
  }
  const kind = (allied ? 'friendly' : 'opposing') + (tower ? 'Tower' : 'Barracks');
  let text;
  if (language === 'es') {
    const name = tower ? (tier === 4 ? 'Torre interior' : 'Torre') :
      (barracks === 'melee' ? 'Cuartel cuerpo a cuerpo' : 'Cuartel a distancia');
    const result = tower ? (allied ? 'aliada perdida' : 'enemiga destruida') :
      (allied ? 'aliado perdido' : 'enemigo destruido');
    const location = tower && tier === 4 ? side : side + ' · carril ' + lanes[lane] + (tower ? ' T' + tier : '');
    text = name + ' ' + result + ' · ' + location;
  } else {
    const name = tower ? (tier === 4 ? 'inner tower' : 'tower') : barracks + ' barracks';
    const location = tower && tier === 4 ? side : side + ' ' + lane + (tower ? ' T' + tier : '');
    text = (allied ? 'Allied ' : 'Enemy ') + name + (allied ? ' lost · ' : ' down · ') + location;
  }
  return {kind, text, priority: allied ? 2 : 1};
}

export function createStructureReceipts() {
  let match, owner, lastId = -1;
  function scope(matchId, seatId) {
    if (match === matchId && owner === seatId) return false;
    match = matchId; owner = seatId; lastId = -1;
    return true;
  }
  function advance(events) {
    for (const event of events) if (Number.isSafeInteger(event.id) && event.id > lastId) lastId = event.id;
  }
  return {
    baseline(state, seatId) {
      const changed = scope(state.matchId, seatId);
      advance(state.events || []);
      return changed;
    },
    batch(events, state, seatId, language) {
      scope(state.matchId, seatId);
      const team = state.players.find(p => p.id === seatId)?.team;
      const exposed = state.sockets.find(s => s.team === team)?.exposed;
      const reports = [];
      for (const event of events) {
        if (!Number.isSafeInteger(event.id) || event.id <= lastId) continue;
        lastId = event.id;
        const report = structureReport(event, team, exposed, language);
        if (report) reports.push(report);
      }
      return reports;
    }
  };
}
