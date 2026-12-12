import test from 'node:test';
import assert from 'node:assert/strict';
import {createWaveFlinchTracker,WAVE_FLINCH_SECONDS} from '../client/wave-flinch.js';

const a={id:'wave-a',kind:'creep',type:'melee',hp:10,team:1};
const b={...a,id:'wave-b',type:'ranged'};
const p={id:'p0',team:0,hp:100,deaths:0,connected:true};
const hit=(row,id=5,tick=66,extra={})=>({type:'hit',actor:p.id,target:row.id,id,t:tick/64,tick,amount:6,...extra});
const state=(tick,events=[],extra={})=>({matchId:'same-match',phase:'live',tick,time:tick/64,observerId:p.id,players:[p],creeps:[a,b],events,...extra});
const scope=(t,extra={})=>({ownerId:p.id,povId:p.id,epoch:1,receivedAt:t,...extra});
const view=(s,c,at)=>({state:s,scope:c,at,team:p.team,deaths:p.deaths});
const visible=[a,b].map(row=>({id:row.id,unit:row.type}));
const clear=()=>true;
function start(events=[hit(a)],options={}){
  const track=createWaveFlinchTracker(),s0=state(64),q0=scope(1000),at=options.now??1052;
  const s1=state(67,events,options.state),q1=scope(1050,options.scope);
  track.update(s0,q0,1004,null,[]);
  track.update(s1,q1,at,view(s0,q0,options.priorAt??1005),options.visible??visible);
  return {track,s1,q1,at};
}
test('two owner hits affect only their living matched rows and time advances independently of frame rate',()=>{
  const {track,s1,q1,at}=start([hit(a),hit(b,8,67)]);
  const pa=track.pose(a,clear),pb=track.pose(b,clear);
  assert.equal(pa.unit,'melee');assert.equal(pb.unit,'ranged');assert.equal(pa.durationSeconds,.12);
  assert.ok(pa.elapsedSeconds>pb.elapsedSeconds);assert.equal(track.pose({...a,id:'other'},clear),null);
  track.update(state(70,s1.events),scope(1100),1102,view(s1,q1,at),visible);
  assert.ok(track.pose(a,clear).elapsedSeconds>pa.elapsedSeconds);
  track.update(state(74,s1.events),scope(1160),1172,view(state(70),scope(1100),1102),visible);
  assert.equal(track.pose(a,clear),null);assert.equal(track.pose(b,clear),null);
  assert.equal(WAVE_FLINCH_SECONDS,.120);
});
test('no fake cue on retained remote/initial hits, wrong event/unit/time/window, or a culled/covered/dead body',()=>{
  for(const [events,options] of [
    [[hit(a,4,63)],{}],[[hit(a,4,68)],{}],[[hit(a,4,66,{t:NaN})],{}],
    [[hit(a,4,66,{type:'impact'})],{}],[[hit(a,4,66,{actor:'p1'})],{}],[[hit(a,4,66,{amount:0})],{}],
    [[hit(a)],{visible:[]}],[[hit(a)],{visible:[{id:a.id,unit:'ranged'}]}],
    [[hit(a)],{now:1110}],[[hit(a)],{priorAt:1060}],[[hit(a)],{state:{creeps:[]}}],
    [[hit(a)],{state:{creeps:[{...a,hp:0}]}}],[[hit(a)],{state:{creeps:[{...a,type:'siege'}]}}],
    [[hit(a)],{state:{creeps:[{...a,team:p.team}]}}],[[hit(a)],{scope:{epoch:2}}],
    [[hit(a)],{scope:{povId:'p1'}}],[[hit(a)],{state:{players:[{...p,flashUntil:2}]}}],
    [[hit(a)],{state:{players:[{...p,deaths:1}]}}],[[hit(a)],{state:{paused:true}}],
    [[hit(a)],{state:{result:{winner:0}}}]]){
    const {track,s1,q1,at}=start(events,options);
    assert.equal(track.pose(a,clear),null);
    track.update(state(68,events),scope(1062),1068,view(s1,q1,at),visible);
    assert.equal(track.pose(a,clear),null,'repeated packet cannot resurrect the rejected onset');
  }
});
test('any current obstruction or subsequent missing GPU sample, source row, flash or ownership cancels',()=>{
  const {track}=start();assert.equal(track.pose(a,()=>false),null);assert.equal(track.pose(a,clear),null);
  for(const [s,q,rows] of [
    [state(68),scope(1065),[]],[state(68,[],{creeps:[b]}),scope(1065),visible],
    [state(68,[],{creeps:[{...a,hp:0}]}),scope(1065),visible],
    [state(68,[],{players:[{...p,flashUntil:5}]}),scope(1065),visible],
    [state(68,[],{players:[{...p,hp:0}]}),scope(1065),visible],
    [state(68),scope(1065,{epoch:2}),visible],[state(68),null,visible],
    [state(65),scope(1065),visible]]){
    const {track,s1,q1,at}=start();
    assert.ok(track.pose(a,clear));
    track.update(s,q,1070,view(s1,q1,at),rows);assert.equal(track.pose(a,clear),null);
    track.update(state(69,[hit(a)]),scope(1080),1084,view(s1,q1,at),visible);
    assert.equal(track.pose(a,clear),null);
  }
});
