import {eyeHeight, sightClear, WEAPONS} from './combat.js';
import {canStand, heightAt, moveCapsule, rayCover} from './map.js';
import {moveCampBody, NEUTRAL_PROFILES} from './neutrals.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const {radius,height}=NEUTRAL_PROFILES.small;
const torsoRadius=.57, pace=2.6;

// Check the actual incoming bearing. A tree beside a pad is only shelter
// when it screens the facing surface of the frog from this shooter.
function behindTrunks(eye,spot,structures) {
  const range=distance(eye,spot),dx=(spot.x-eye.x)/range,dz=(spot.z-eye.z)/range;
  const ground=heightAt(spot.x,spot.z);
  let blocked=0;
  for(const side of [-.98,-.5,0,.5,.98])for(const level of [.08,height-.04]) {
    const lateral=radius*side,front=Math.sqrt(radius*radius-lateral*lateral);
    const x=spot.x-dz*lateral-dx*front-eye.x;
    const z=spot.z+dx*lateral-dz*front-eye.z;
    const y=ground+level-eye.y,length=Math.hypot(x,y,z);
    const direction={x:x/length,y:y/length,z:z/length};
    const start=Math.max(0,length-7);
    const near={x:eye.x+start*direction.x,y:eye.y+start*direction.y,z:eye.z+start*direction.z};
    const cover=rayCover(near,direction,length-start-.025,structures);
    if(cover?.material==='trunk')blocked++;
    else if(side===0)return false;
  }
  return blocked>=8;
}

export function startSmallCampCover(game,frog,site,shooter,weapon) {
  if(site?.id!=='site-camp-small-top' || frog.type!=='small' || frog.hp<=0 ||
     frog.state!=='idle' || frog._brushCover || !Object.hasOwn(WEAPONS,weapon) ||
     (game.options.variant??'regular')!=='regular' || !['practice','private','unranked'].includes(game.options.mode) ||
     shooter?.kind!=='player' || shooter.hp<=0 || shooter.connected===false ||
     !game.players.includes(shooter) || distance(shooter,frog)<=15)return;
  if(site._pack.some(other=>other.hp>0 && (other.windup || other.state==='engaged' || other._pullUntil>game.time)))return;
  const eye={x:shooter.x,y:shooter.y+eyeHeight(shooter),z:shooter.z};
  if(!sightClear(game,eye,{x:frog.x,y:frog.y+.55,z:frog.z}))return;

  // Two authored routes in this northern clearing end on opposite sides of
  // the same group of trunks. Other clearings have different geometry.
  const left=frog.homeX<site.x;
  const spot={x:site.x+(left?1.675:1.825),z:site.z-(left?3:1.9)};
  const length=distance(frog,spot);
  if(length<.1 || distance({x:frog.homeX,z:frog.homeZ},spot)>=15 ||
     !canStand(spot.x,spot.z,radius,game.structures) || !behindTrunks(eye,spot,game.structures))return;
  const others=site._pack.filter(other=>other!==frog && other.hp>0);
  const steps=Math.ceil(length/.1);
  for(let i=1;i<=steps;i++) {
    const t=i/steps,point={x:frog.x+(spot.x-frog.x)*t,z:frog.z+(spot.z-frog.z)*t};
    if(!canStand(point.x,point.z,torsoRadius,game.structures) ||
       others.some(other=>distance(point,other)<2*torsoRadius ||
         (other._brushCover && distance(point,other._brushCover)<2*torsoRadius)))return;
  }
  frog._brushCover={...spot,until:game.time+length/pace+1};
}

export function continueSmallCampCover(game,frog,dt,reset) {
  const spot=frog._brushCover;
  if(!reset || game.time>=spot.until) {
    delete frog._brushCover;
    return false;
  }
  frog.state='return';
  const dx=spot.x-frog.x,dz=spot.z-frog.z,remaining=Math.hypot(dx,dz);
  if(remaining>.005) {
    frog.yaw=Math.atan2(dx,-dz);
    const fraction=Math.min(1,dt*pace/remaining);
    const next=moveCapsule(frog.x,frog.z,dx*fraction,dz*fraction,torsoRadius,game.structures);
    const position=moveCampBody(frog,next,game.players,game.structures);
    frog.x=position.x;frog.z=position.z;frog.y=heightAt(frog.x,frog.z);
  }
  return true;
}
