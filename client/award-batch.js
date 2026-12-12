// Queue personal awards at packet cadence and present them once at paint cadence.
// All IDs come from the authoritative accepted credits.
export function createAwardBatch() {
  const pending = new Map();
  let through = 0;
  function add(awards) {
    for (const award of awards) {
      if (award.id > through && award.delta > 0) pending.set(award.id,award);
    }
  }
  function clear() {
    for (const id of pending.keys()) through = Math.max(through,id);
    pending.clear();
  }
  function reset() {
    pending.clear();
    through = 0;
  }
  // The body witness supplies its own receipt. A second payment in the same
  // paint, even to the same owner, cannot supply this body's amount.
  function creepFinishFor(receipt,ownerId) {
    const award=pending.get(receipt?.creditId);
    if(!award||award.kind!=='creep'||award.role!=='finish'||receipt.kind!=='creep'||
       !ownerId||receipt.finisher!==ownerId||award.unitId!==receipt.unitId||
       award.unit!==receipt.unit||award.at!==receipt.at||award.delta!==receipt.delta)return null;
    return {creditId:award.id,unitId:award.unitId,unit:award.unit,delta:award.delta};
  }
  function present(draw,play) {
    if (!pending.size) return null;
    const awards = [...pending.values()].sort((a,b) => a.id-b.id);
    clear();
    const groups = new Map();
    let delta = 0;
    for (const award of awards) {
      const {kind,role,target} = award;
      const unit = award.vanguard?'vanguard':award.unit;
      const key = JSON.stringify([kind,role,unit,target]);
      const group = groups.get(key) ?? {kind,role,...(unit?{unit}:{}),...(target?{target}:{}),count:0,delta:0};
      group.count++;
      group.delta += award.delta;
      groups.set(key,group);
      delta += award.delta;
    }
    const batch = {awards,groups:[...groups.values()],count:awards.length,delta};
    draw?.(batch);
    play?.(batch);
    return batch;
  }
  return {add,clear,reset,present,creepFinishFor};
}

const english = {
  clear:'Cleared', small:'Small camp', medium:'Medium camp', hard:'Hard camp', ancient:'Ancient camp',
  kill:'You eliminated', credit:'Elimination credit', assist:'Assist', finish:'Your finish', share:'Shared',
  melee:'Melee creep', ranged:'Ranged creep', siege:'Siege creep', vanguard:'Vanguard', lane:'Lane bounty', operator:'Operator',
};
const spanish = {
  clear:'Despejado', small:'Campamento pequeño', medium:'Campamento mediano', hard:'Campamento grande', ancient:'Campamento ancestral',
  kill:'Eliminaste a', credit:'Crédito por eliminación', assist:'Asistencia', finish:'Tu remate', share:'Recompensa compartida',
  melee:'Súbdito cuerpo a cuerpo', ranged:'Súbdito a distancia', siege:'Súbdito de asedio', vanguard:'Vanguardia', lane:'Recompensa de línea', operator:'Operador',
};
export function awardBatchText(batch, state, language='en') {
  const words = language==='es' ? spanish : english;
  const labels = batch.groups.map(group => {
    const count = group.count>1 ? group.count+'× ' : '';
    const victim = group.kind==='operator'
      ? state?.players?.find(p=>p.id===group.target)?.name || words.operator
      : words[group.unit ?? 'lane'];
    return words[group.role]+' · '+count+victim;
  });
  return {headline:labels.join(' / '),amount:'+'+batch.delta+' CR'};
}
