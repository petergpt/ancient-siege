import {MATCH_TIME_LIMIT,fieldMatch} from './encounters.js';
import {SIEGE_SCHEDULE} from './siege-plan.js';
import {RACE_SECONDS,MID_RUSH_SECONDS,midRush} from './tower-race.js';

// Promote an infantry slot on both sides of the same road. No new horn,
// escort identity, or private information is needed to predict the next lane.
const lanes=['mid','top','bottom'];
const limit=variant=>variant==='ancient-assault'?MATCH_TIME_LIMIT:variant==='tower-race'?RACE_SECONDS:0;
export const VANGUARD=Object.freeze({
  hp:360,range:1.8,interval:1.2,ai:24,operator:12,structure:36,bounty:300,scale:1.3
});

export function vanguardLane(time,singleLane=false){
  return time>0 && time%60===0 ? singleLane?'mid':lanes[(time/60-1)%lanes.length]:null;
}
export function nextVanguard(time,variant,singleLane=false){
  const at=(Math.floor(time/60)+1)*60;
  const single=variant==='tower-race' && singleLane===true;
  return time>=0 && at<(single?MID_RUSH_SECONDS:limit(variant))?
    {lane:vanguardLane(at,single),at,wave:at/SIEGE_SCHEDULE.horn+1}:null;
}
export function veteranWave(options,time){
  return time>=60 && time<(midRush(options)?MID_RUSH_SECONDS:limit(options?.variant)) && fieldMatch(options);
}
