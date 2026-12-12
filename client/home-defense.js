import {assaultObjective} from './ancient-assault.js'

// The structure warning uses public state. A named teammate requires the owner's current assignment.
const teams=['Radiant','Dire'];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function defenseAssignment(state, me, observer) {
  const assignment = state.defenseAlly
  if (!assignment || observer || !me?.id || me.bot || state.observerId !== me.id || !(me.hp > 0) || me.connected === false ||
      !['regular','ancient-assault'].includes(state.variant) || !['practice','private','unranked'].includes(state.mode) ||
      state.phase !== 'live' || state.paused || state.result || state.lesson || state.range) return null
  const ally = state.players?.find(p => p.id === assignment.actor && p.id !== me.id && p.team === me.team &&
    p.bot && p.hp > 0 && p.connected !== false && Number.isFinite(p.x) && Number.isFinite(p.z))
  const tower = state.structures?.find(s => s.id === assignment.tower && s.type === 'tower' && s.team === me.team &&
    (s.tier === 3 || s.tier === 4) && s.hp > 0 && s.shieldOpen && Number.isFinite(s.x) && Number.isFinite(s.z))
  return ally && tower ? {ally, tower, name:ally.name || ally.callsign || ally.id} : null
}

export function homeDefense(state,seat,language='en',pair=null){
  if(!seat||state.phase!=='live'||['training','range','tour'].includes(state.mode))return null;
  const socket=state.sockets?.find(s=>s.team===seat.team);
  if(!socket||socket.armedAt!=null||socket.reason==='clock expired')return null;
  const side=teams[seat.team],es=language==='es';
  if(socket.exposed){
    if(socket.ancientMaxHp){
      const away=state.sockets.find(s=>s.team!==seat.team);
      if(away?.exposed && distance(away,seat)<distance(socket,seat))return null;
      return {target:socket,title:assaultObjective(socket,true,language),situation:''};
    }
    return {target:socket,title:es?'Ancestro de '+side+' expuesto':side+' Ancient exposed',
      situation:socket.shieldOpen ? (es?'Punto abierto. El rival puede colocar la carga.':'Socket open. Enemies can plant now.') :
        (es?'Escudo cerrado. Detén la próxima escolta.':'Socket shield closed. Stop the next escort wave.')};
  }
  const towers=state.structures?.filter(s=>s.team===seat.team&&s.tier===4&&s.hp>0)??[];
  const target=towers.find(s=>s.shieldOpen)??towers[0];
  const away=state.sockets.find(s=>s.team!==seat.team);
  // At the enemy core a surviving but shielded home tower is a background fact.
  // Keep an open home tower, a real return order, or a threatened home Ancient actionable.
  if(away?.ancientMaxHp && away.exposed && seat.hp>0 && state.observerId===seat.id &&
      distance(seat,away)<=24 && !target?.shieldOpen && !pair)return null;
  const innerThreat=target && (towers.length===1 || target.shieldOpen);
  if (pair && !state.sockets.some(s=>s.armedAt!=null || s.exposed) &&
      (!innerThreat || pair.tower.id===target.id)) {
    const {tower,name}=pair;
    const lane=es ? {top:'Superior',mid:'Central',bottom:'Inferior'}[tower.lane] : {top:'Top',mid:'Mid',bottom:'Bottom'}[tower.lane];
    const site=tower.tier===4 ? (tower.id.endsWith('-0') ? (es?'Oeste':'West') : (es?'Este':'East')) : lane;
    const title=tower.tier===4 && towers.length===1
      ? (es?'Última torre interior de '+side:side+' · Last inner tower') : side+' · '+site+' T'+tower.tier;
    return {target:tower,title,situation:es?'Escudo abierto. Elimina la escolta.':'Shield open. Clear the escort wave.',
      assignment:site+' T'+tower.tier+' · '+(es?'Únete a ':'Join ')+name};
  }
  if(!innerThreat)return null;
  const title=towers.length===1
    ? (es?'Última torre interior de '+side:side+' · Last inner tower')
    : (es?'Torres interiores de '+side+' vulnerables':side+' inner towers vulnerable');
  if(state.towerRace){
    const points=state.towerRace.towerValue;
    const consequence=es?'Si cae, el rival suma '+points+' puntos.':'If it falls, the other team scores '+points+' points.';
    const shield=target.shieldOpen
      ? (es?'Escudo abierto. Elimina la escolta.':'Shield open. Clear the escort wave.')
      : (es?'Escudo cerrado.':'Shield closed.');
    return {target,title,situation:shield+' '+consequence};
  }
  return {target,title,
    situation:target.shieldOpen ? (es?'Escudo abierto. Elimina la escolta.':'Shield open. Clear the escort wave.') :
      (socket.ancientMaxHp
        ? (es?'Si cae la última torre, podrán atacar el Ancestro.':'Losing the last inner tower exposes the Ancient.')
        : (es?'Escudo cerrado. Si cae la torre, el Ancestro quedará expuesto.':'Shield closed. Losing this tower exposes the socket.'))};
}
export function defenseAction(state,seat,fountains,keys,language='en'){
  const es=language==='es';
  const locate=keys.map+(es?' · Ver defensa':' · Locate defense');
  if(seat.hp<=0)return locate;
  const recallAllowed=!state.sockets.some(s=>distance(s,seat)<=15)&&!fountains.some(f=>distance(f,seat)<=8);
  if(!recallAllowed)return locate;
  if(seat.recallUntil>state.time)return es?'Retorno en recarga · '+locate:'Recall cooling down · '+keys.map+' to locate defense';
  const pit=state.field?.find(f=>f.type==='roshan'&&f.hp>0&&Number.isFinite(f.x)&&distance(f,seat)<18);
  if(es)return (pit?'Sigue con Roshan o regresa':'Vuelve a la fuente')+' · Sin moverte, mantén '+keys.recall+' 6 s';
  return (pit?'Stay on Roshan or recall':'Recall to fountain')+' · Stand still and hold '+keys.recall+' for 6 s';
}
