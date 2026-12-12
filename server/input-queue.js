import {isOpeningAssembly,openingCommand} from '../game/opening.js';

const MAX_PENDING = 12;
const renewalKeys=new Set(['seq','viewTime','mx','mz','yaw','pitch','firePress','firePressTick','duelRound']);
export const armoryInput=i=>Boolean(i.buy || i.refund || i.loan || i.loanChoice || i.fieldAid || i.buyback || i.hireVanguard);
export function redundantRenewal(a,b){
  return !a.mx && !a.mz && !b.mx && !b.mz && a.duelRound===b.duelRound && a.yaw===b.yaw && a.pitch===b.pitch && a.firePress===b.firePress && a.firePressTick===b.firePressTick &&
    Object.keys(a).every(key=>renewalKeys.has(key)) && Object.keys(b).every(key=>renewalKeys.has(key));
}
export function admitInput(queue,input,game){
  // A packet admitted before the horn can sit in this queue until after it.
  if(isOpeningAssembly(game))input=openingCommand(input);
  if(queue.length>=MAX_PENDING){
    // Retain changes of movement, aim and every action, including a trigger
    // release between two presses. A further stationary renewal can be dropped.
    if(redundantRenewal(queue.at(-1),input))return false;
    // Preserve the first neutral release and all movement, aim changes and
    // item/trigger edges. Only a duplicate stationary renewal can yield a slot.
    const redundant=queue.findIndex((frame,i)=>i>0 && redundantRenewal(queue[i-1],frame));
    if(redundant<0)return false;
    queue.splice(redundant,1);
  }
  queue.push(input);return true;
}
