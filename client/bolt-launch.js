// The participant serializer gives a newly visible bolt its launch cue for at
// most 120 ms. Never restart that window on a later packet or delayed draw.
const launchWindow = 120;

export function createBoltLaunches() {
  let seen = new Map();
  let clock = null;
  let behind = null;

  function reset() {
    seen.clear();
    clock = behind = null;
  }

  function cancel() {
    for (const id of seen.keys()) seen.set(id, null);
  }

  function receive(state, now, eligible) {
    const continuing = clock !== null && state.time >= clock.time && state.tick >= clock.tick;
    let packetAt = now;
    if (eligible && continuing && clock.eligible) {
      // A queued snapshot can be old at delivery. Carry the measured delay
      // across its successors rather than refreshing it with each arrival.
      packetAt = Math.min(now, clock.at + (state.time - clock.time) * 1000);
      if (now - packetAt >= launchWindow) {
        behind ??= {wall:now, time:state.time};
        // A host which actually stopped can establish a new local clock
        // once half a second passes on both clocks. An old ID stays spent.
        if (now - behind.wall >= 500 && state.time - behind.time >= .5) {
          packetAt = now;
          behind = null;
        }
      } else behind = null;
    } else behind = null;
    const next = new Map();
    for (const row of state.effects ?? []) {
      if (row.kind !== 'bolt') continue;
      let start = null;
      if (eligible && continuing && (row.launchCue === 'tower_shot' || row.launchCue === 'creep_shot')) {
        start = seen.has(row.id) ? seen.get(row.id) : {cue:row.launchCue, at:packetAt};
      }
      next.set(row.id, start);
    }
    seen = next;
    clock = {time:state.time, tick:state.tick, at:packetAt, eligible};
  }

  function take(row, now) {
    const onset = seen.get(row.id);
    if (!onset) return false;
    seen.set(row.id, null);
    return onset.cue === row.launchCue && now >= onset.at && now - onset.at < launchWindow;
  }
  return {receive, take, cancel, reset};
}
