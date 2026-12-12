import {KNIFE} from '../game/combat.js';
import {nextShotAccuracy,previewShotTime,recoilReset} from '../game/accuracy.js';

export function rangeReadout(player,weapon,range,time,es=false) {
  const t=(en,spanish)=>es?spanish:en;
  const fixed=(n,digits)=>n.toFixed(digits).replace('.',es?',':'.');
  const degrees=radians=>fixed(Math.abs(radians)*180/Math.PI,2)+'°';
  if (player.slot==='knife' || player.weapon==='knife') {
    const handling=player.drawUntil>time?t('Drawing','Equipando'):
      player.nextFire>time?t('Recovering','Recuperando'):t('Ready','Listo');
    return t(KNIFE.name+' · '+KNIFE.reach+' m reach · '+KNIFE.damage+' damage',
      'Cuchillo · '+KNIFE.reach+' m de alcance · '+KNIFE.damage+' de daño')+'\n'+handling;
  }
  if (!weapon) return t('Weapon data unavailable','Sin datos del arma');
  const at=previewShotTime(player,weapon,time);
  const next=nextShotAccuracy(player,weapon.id,player.shotBurst??range.burst??0,at);
  const steadiness=!player.grounded?t('Airborne','En el aire'):player.speed>0?t('Moving','En movimiento'):
    next.burst?t('Settling recoil','Estabilizando'):t('Accuracy settled','Mira estable');
  const handling=player.reloadUntil>time?t(' · Reloading',' · Recargando'):
    player.drawUntil>time?t(' · Drawing',' · Equipando'):'';
  const sideways=next.yaw===0?'': ' · '+degrees(next.yaw)+(next.yaw<0?t(' left',' izq.'):t(' right',' der.'));
  // Recoil is for the earliest eligible round, the timer runs from now.
  const ms=Math.max(1,Math.ceil((recoilReset-(time-player.lastFired))*1000));
  const reset=next.burst?t(' · reset in ',' · estable en ')+ms+' ms':'';
  return weapon.range+t(' m full damage · ',' m daño pleno · ')+weapon.torso+' torso / '+weapon.head+t(' head',' cabeza')+'\n'+
    fixed(player.speed,1)+' m/s · '+degrees(next.spread)+t(' cone · ',' de cono · ')+steadiness+handling+'\n'+
    t('Next recoil ','Retroceso ')+degrees(next.pitch)+t(' up',' arriba')+sideways+reset;
}
