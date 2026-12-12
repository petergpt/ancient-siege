import {heightAt} from './map.js';

export const laneCap=24;
export const CREEP_RULES = Object.freeze({
  melee: {hp:80, range:1.8, interval:1.2, ai:12, operator:6, structure:8},
  ranged: {hp:55, range:12, interval:1.6, windup:.5, ai:18, operator:8, structure:10},
  siege: {hp:180, range:15, interval:2.5, ai:18, operator:0, structure:60}
});
// The opening pair of waves stays approachable. The first Vanguard brings
// stronger infantry to all three roads for the rest of the match.
export const VETERAN_RULES = Object.freeze({
  melee: {...CREEP_RULES.melee,hp:96,ai:14,operator:8},
  ranged: {...CREEP_RULES.ranged,hp:64,ai:20,operator:10},
  siege: CREEP_RULES.siege
});

// Reinforcements inherit the exact same combat, path and recovery state as
// ordinary troops. Only the horn can assign a fresh wave number.
export function addLaneUnit(s,point,{team,lane,wave,index,type,hp,buffed=false,bonusDamage=0,progress,offset,time=s.time}){
  const unit={...point,id:`c:${team}:${lane}:${wave}:${index}`,kind:'creep',type,team,lane,wave,
    hp,maxHp:hp,amplified:buffed,bonusDamage,y:heightAt(point.x,point.z),
    yaw:0,progress,offset,targetId:null,nextShot:time,watchX:point.x,watchZ:point.z,
    watchTime:s.time,stuck:0,ignoreOperatorUntil:0,lastSeen:null};
  s.creeps.push(unit);
  return unit;
}
