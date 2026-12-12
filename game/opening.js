// Drills establish their own live lesson before the first combat update.
export function isOpeningAssembly(state){
  if(state?.phase!=='assembly')return false;
  const mode=state.mode??state.options?.mode??'practice';
  return mode==='practice'||mode==='private'||mode==='unranked';
}

// Only planning, view and equipment selection survive input admission while
// waiting for the horn. Never put a held action into the match input queue.
const planningFields=['yaw','pitch','scope','crouch','buy','refund','loan','loanChoice','slot','deploy','ping','viewTime','firePress','firePressTick','soloReady'];
export function openingCommand(input){
  const command={seq:input.seq,mx:0,mz:0};
  for(const key of planningFields)if(input[key]!==undefined)command[key]=input[key];
  return command;
}

// The middle road starts to the side of each Ancient. Aim each seat through
// its own inner gate instead of sending a straight first step into the core.
const midExits=[{x:-65.2,z:65},{x:65.9,z:-53.3}];
export function fountainYaw(team,x,z){
  const exit=midExits[team];
  return Math.atan2(exit.x-x,z-exit.z);
}
