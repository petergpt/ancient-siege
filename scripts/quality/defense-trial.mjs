// Run with node scripts/quality/defense-trial.mjs > trial.json
// Selection and responses use only the stationary caller's recipient view.
import assert from 'node:assert/strict';
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
import {createGame, setInput, snapshot, stepGame} from '../../game/core.js';
import {laneDanger} from '../../client/map-danger.js';
import {laneLabel, laneReport} from '../../client/lane-map.js';
import {BUILD} from '../../server/build.js';

// Set before the second design was tested. Always retain missing opportunities.
const validation=isMainThread&&process.argv.includes('--validation');
const sides=isMainThread?process.argv.includes('--sides'):workerData?.sides===true;
const seeds=validation?[161109,161110,161111,161112,161113,161114]:sides?[94122,94123,94124,94125,94126,94127]:[70142,70143,70144], horizon=120, windowSeconds=30, interval=4, radius=12;
const options={mode:'practice',variant:'ancient-assault',difficulty:'regular',soloOpening:true};
const scenario={
  ...options,seeds,teams:['Radiant','Dire'],tickHz:64,snapshotHz:64/interval,
  caller:'One scripted stationary scout in a human seat at the fountain. Nine ordinary bots. No purchases or opening calls.',
  opportunity:(validation?'Even seeds Top and Bottom only, odd seeds all lanes. ':sides?'Top and Bottom only. ':'All lanes. ')+'First incoming shielded friendly tier-one tower in laneDanger order on a caller snapshot through '+horizon+' live seconds. No future exposure requirement.',
  intervention:'One Defend call now versus one normal lane call on first observed exposure of the same tower. No repeated calls or cooldown overrides.',
  windowSeconds,window:'Both arms start at the same warning. Missing exposures, calls or responses remain null. Times are live seconds from GO.',
  response:'The caller sees a personal defend order for that lane with at least one committed bot. Assigned presence includes bots already there. Arrival requires a current assignee absent from the radius when that arm called.',
  nearby:'All living allied bots within '+radius+' m, regardless of orders. Presence does not establish intent or combat.',
  loss:'Net HP lost by the warned tower and separately by friendly tier 1–3 towers in both other lanes combined. Totals use all complete paired windows, including no-exposure cases.',
  scope:'Deterministic bot probes with one idle seat. These are not estimates of human outcomes or win rates. A single call may also alter later bot decisions.',
};

function view(g,p){
  // The host adds room metadata to the simulation snapshot.
  return {...snapshot(g,p.id),mode:g.options.mode,variant:g.options.variant,paused:!!g.paused};
}
function takeSample(g,p){
  for(let i=0;i<interval&&!g.result;i++)stepGame(g);
  return view(g,p);
}
function findWarning(seed,team){
  const g=createGame({...options,seed}),p=g.players[team*5];
  p.bot=false;
  assert(setInput(g,p.id,{seq:1,soloReady:true,yaw:p.yaw}));
  while(!g.result&&g.time<horizon){
    const s=takeSample(g,p);
    if(s.phase!=='live')continue;
    const me=s.players.find(row=>row.id===p.id);
    const threat=laneDanger(s,me,laneReport(s,team)).find(t=>(!sides||t.tower.lane!=='mid')&&t.incoming&&t.tower.type==='tower'&&t.tower.tier===1);
    if(threat)return {g,p,s,threat};
  }
  return {g,p};
}
const near=(s,tower)=>s.players.filter(p=>p.bot&&p.team===tower.team&&p.hp>0&&
  Math.hypot(p.x-tower.x,p.z-tower.z)<=radius).map(p=>p.id);
function otherHP(s,tower){
  return s.structures.reduce((n,t)=>n+(t.type==='tower'&&t.team===tower.team&&t.lane!==tower.lane&&t.tier<=3?t.hp:0),0);
}
function runArm({g,p,s,threat},early){
  const start=s.time,tower=threat.tower,others=otherHP(s,tower);
  const label=early?'Defend '+tower.lane:laneLabel(tower.lane,false)+' lane';
  const data={exposedAt:null,requestedAt:null,nearbyAtCall:null,receipt:null,responseAt:null,
    responders:[],assignedNearbyAt:null,arrival:null,firstNearbyAt:null};
  let target=tower;
  for(;;){
    target=s.structures.find(t=>t.id===tower.id);
    if(target.shieldOpen&&target.hp>0)data.exposedAt??=s.time;
    if(data.requestedAt!==null&&!data.receipt){
      const ping=s.events.find(e=>e.type==='ping'&&e.actor===p.id&&e.inputSeq===2);
      if(ping)data.receipt={at:ping.t,label:ping.label,anchor:ping.anchor};
    }
    const nearby=near(s,tower);
    if(nearby.length)data.firstNearbyAt??=s.time;
    const order=s.squadOrder;
    if(data.nearbyAtCall&&order?.actor===p.id&&order.kind==='defend'&&order.lane===tower.lane&&order.members.length){
      data.responseAt??=s.time;
      for(const id of order.members){
        if(!data.responders.includes(id))data.responders.push(id);
        if(nearby.includes(id)){
          data.assignedNearbyAt??=s.time;
          if(!data.nearbyAtCall.includes(id))data.arrival??={at:s.time,id};
        }
      }
    }
    if(g.result||s.time>=start+windowSeconds)break;
    if(data.requestedAt===null&&(early||data.exposedAt!==null)){
      assert(setInput(g,p.id,{seq:2,ping:label,yaw:p.yaw}));
      data.requestedAt=s.time;
      data.nearbyAtCall=nearby;
    }
    s=takeSample(g,p);
  }
  return {...data,end:s.time,towerLoss:tower.hp-target.hp,otherLaneLoss:others-otherHP(s,tower)};
}

export function defensePair(seed,team){
  const first=findWarning(seed,team),base={seed,team,caller:first.p.id};
  if(!first.threat)return {...base,searchedUntil:first.g.time,opportunity:null};
  // Recreate both the seeded RNG and the bots' private state. Copying a game
  // object would discard closures and the squad's WeakMap-backed assignments.
  const second=findWarning(seed,team);
  assert.deepEqual(second.s,first.s,'Paired simulations must agree before any call');
  const {s,threat:{tower,distance}}=first;
  const opportunity={at:s.time,tick:s.tick,lane:tower.lane,tower:tower.id,hp:tower.hp,
    reportedDistance:distance,nearby:near(s,tower)};
  const early=runArm(first,true),wait=runArm(second,false);
  return {...base,opportunity,early,wait};
}

export function summarize(pairs){
  const eligible=pairs.filter(p=>p.opportunity);
  const complete=eligible.filter(p=>[p.early,p.wait].every(a=>a.end===p.opportunity.at+windowSeconds));
  function totals(key){
    const arms=complete.map(p=>p[key]);
    const count=field=>arms.filter(a=>a[field]!=null).length;
    const sum=field=>arms.reduce((n,a)=>n+a[field],0);
    return {exposures:count('exposedAt'),requests:count('requestedAt'),receipts:count('receipt'),
      responses:count('responseAt'),assignedNearby:count('assignedNearbyAt'),arrivals:count('arrival'),
      anyNearby:count('firstNearbyAt'),
      towerLoss:sum('towerLoss'),otherLaneLoss:sum('otherLaneLoss')};
  }
  const early=totals('early'),wait=totals('wait');
  return {planned:pairs.length,opportunities:eligible.length,complete:complete.length,
    alreadyNearbyAtWarning:complete.filter(p=>p.opportunity.nearby.length).length,early,wait,
    earlyMinusWait:{towerLoss:early.towerLoss-wait.towerLoss,otherLaneLoss:early.otherLaneLoss-wait.otherLaneLoss},
    lessTargetLoss:complete.filter(p=>p.early.towerLoss<p.wait.towerLoss).length,
    equalTargetLoss:complete.filter(p=>p.early.towerLoss===p.wait.towerLoss).length,
    moreTargetLoss:complete.filter(p=>p.early.towerLoss>p.wait.towerLoss).length};
}

if(!isMainThread&&workerData?.defenseTrial){
  parentPort.postMessage(defensePair(workerData.seed,workerData.team));
}else if(isMainThread&&process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const pairs=await Promise.all(seeds.flatMap(seed=>[0,1].map(team=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{defenseTrial:true,seed,team,sides:validation?seed%2===0:sides}});
    worker.once('message',resolve);
    worker.once('error',reject);
    worker.once('exit',code=>{if(code)reject(Error('Defense worker exited '+code));});
  }))));
  if(sides||validation)assert(pairs.every(p=>!p.opportunity||(validation&&p.seed%2===1)||['top','bottom'].includes(p.opportunity.lane)),'Expected only side lanes');
  console.log(JSON.stringify({build:BUILD,scenario,summary:summarize(pairs),pairs},null,2));
}
