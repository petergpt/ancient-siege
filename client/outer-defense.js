// Only the team's public structures and the owner's own position enter this readout.
const laneNames={top:['Top','superior'],mid:['Mid','central'],bottom:['Bottom','inferior']};
const radius=48; // Local rotation, up to ten seconds' straight running at 4.8 m/s.
const recentSeconds=4;

export function towerStandings(structures){
  const teams=[{standing:0,total:0},{standing:0,total:0}];
  for(const row of structures??[]){
    if(row.type!=='tower'||!teams[row.team]||!Number.isFinite(row.hp))continue;
    const side=teams[row.team];
    side.total++;
    if(row.hp>0)side.standing++;
  }
  return teams;
}

// Public seat kills include the credited operator when a tower or creep lands the final hit.
export function regularTeamProgress(state){
  // Classic's progress tally is independent of Tower Race scoring. A room
  // type such as private or practice can host several different variants.
  if((state.variant??'regular')!=='regular')return null;
  if(state.lesson||state.range||!['practice','private','unranked'].includes(state.mode??'practice'))return null;
  const towers=towerStandings(state.structures);
  if(towers.some(t=>t.total===0))return null;
  const credited=[0,0],roster=[0,0];
  for(const p of state.players){
    if((p.team!==0&&p.team!==1)||!Number.isSafeInteger(p.kills)||p.kills<0)return null;
    credited[p.team]+=p.kills;
    roster[p.team]++;
  }
  if(!roster[0]||!roster[1])return null;
  return credited.map((kills,team)=>{
    const other=towers[1-team],taken=other.total-other.standing;
    return {points:5*taken+kills,taken,kills};
  });
}

const nearer=(a,b)=>!b || a.range<b.range || (a.range===b.range && a.at>b.at);

export function createOuterDefense(){
  let match,owner,team,life,tick,time;
  const previous=new Map(),hits=new Map();
  function reset(){
    match=owner=team=life=tick=time=undefined;
    previous.clear();hits.clear();
  }
  function update(state,me,language='en'){
    if(!state.matchId||state.phase!=='live'||state.paused||state.result||state.lesson||state.range||
      ['training','range','tour'].includes(state.mode)||me.hp<=0||me.connected===false||
      state.observerId!==me.id||me.flashUntil>state.time||!Number.isInteger(state.tick)||!Number.isFinite(state.time)){
      reset();return null;
    }
    if(match!==state.matchId||owner!==me.id||team!==me.team||life!==me.deaths||
      state.tick<tick||state.time<time||state.time-time>.5)reset();
    match=state.matchId;owner=me.id;team=me.team;life=me.deaths;
    let chosen;
    const open=[];
    for(const t of state.structures??[]){
      if(t.type!=='tower'||t.team!==team||t.tier!==1||!laneNames[t.lane]||!Number.isFinite(t.hp))continue;
      const prior=previous.get(t.id);
      if(state.tick!==tick){
        if(prior?.hp>t.hp&&t.hp>0)hits.set(t.id,state.time);
        const shieldSince=prior && prior.open===t.shieldOpen?prior.shieldSince:state.time;
        previous.set(t.id,{hp:t.hp,open:t.shieldOpen,shieldSince});
      }
      const at=hits.get(t.id);
      const range=Math.hypot(t.x-me.x,t.z-me.z);
      if(at===undefined||t.hp<=0||state.time-at>=recentSeconds||range>radius)continue;
      const candidate={tower:t,range,at,shieldSince:previous.get(t.id).shieldSince};
      if(nearer(candidate,chosen))chosen=candidate;
      if(t.shieldOpen)open.push(candidate);
    }
    tick=state.tick;time=state.time;
    if(!chosen)return null;
    if(!chosen.tower.shieldOpen){
      // A shield transition alone is not an attack on a different tower.
      // Intercept only when its public HP fell during this open window and
      // at or after the nearest tower's shield went up.
      let intercept;
      for(const c of open){
        if(c.at>=chosen.shieldSince && c.at>=c.shieldSince && nearer(c,intercept))intercept=c;
      }
      if(intercept)chosen=intercept;
    }
    const {tower}=chosen,es=language==='es',lane=laneNames[tower.lane][es?1:0];
    const title=es?'Nuestra T1 '+lane+' recibió daño':'Our '+lane+' T1 was hit';
    const shield=tower.shieldOpen?(es?'Escudo abierto':'Shield open'):(es?'Escudo activo':'Shield up');
    const action=tower.shieldOpen?(es?'Intercepta la oleada':'Intercept the wave'):(es?'Cubre la próxima oleada':'Guard against the next wave');
    return {tower:tower.id,title,shield,action};
  }
  return {update,reset};
}
