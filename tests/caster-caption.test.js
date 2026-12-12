import assert from 'node:assert/strict';
import test from 'node:test';
import {createCasterCaption} from '../client/caster-caption.js';

function fixture(){
  // 6060F1, p7 and the visible ranged creep at the first rifle reload.
  const source={id:'c:0:mid:5:3',kind:'creep',type:'ranged',team:0,hp:55,x:-28.42,y:1.54,z:24.27,windupEnd:141.6875};
  const me={id:'p7',team:1,hp:35};
  const eye={x:-22.94768,y:3.16,z:18.94822};
  const yaw=-2.338;
  const state={tick:10636,time:141.1875,phase:'live',creeps:[source],structures:[],effects:[]};
  const tracker=createCasterCaption(),cue={listeningEye:{eyeId:me.id},direction:'ahead'};
  tracker.begin({...state,tick:10635,creeps:[]},980,false);
  tracker.begin(state,1000,true);
  tracker.hear(source,state,()=>cue);
  return {tracker,source,me,eye,yaw,state,cue,
    sample:(at=1000,visual=state)=>tracker.sample(state,visual,me,eye,yaw,at)};
}

test('the accepted acoustic onset has its own deadline even while later deliveries repeat the tick',()=>{
  const f=fixture();
  assert.equal(f.sample().cue,f.cue);
  f.tracker.begin(f.state,1200,true);
  f.tracker.hear(f.source,f.state,()=>assert.fail('repeated draw reached mixer'));
  assert.equal(f.sample(1499).cue,f.cue);
  assert.equal(f.sample(1500),null);
  f.tracker.hear(f.source,f.state,()=>f.cue);
  assert.equal(f.sample(1501),null);
});

test('raw and rendered source must both support the original direction and current clear ray',()=>{
  for(const reason of ['removed','dead caster','new draw','friendly','out of range','turned','smoke','pose interpolation','owner dead','paused','flash']){
    const f=fixture();
    let visual=f.state, angle=f.yaw;
    switch(reason){
      case 'removed': f.state.creeps=[]; break;
      case 'dead caster': f.source.hp=0; break;
      case 'new draw': f.source.windupEnd+=1; break;
      case 'friendly': f.source.team=f.me.team; break;
      case 'out of range': f.source.y+=18; break;
      case 'turned': angle+=Math.PI; break;
      case 'smoke': f.state.effects=[{kind:'smoke',burst:true,x:-25.6,y:2.8,z:21.6,radius:3.8}]; break;
      case 'pose interpolation': visual={...f.state,creeps:[{...f.source,x:f.eye.x+4,z:f.eye.z-4}]}; break;
      case 'owner dead': f.me.hp=0; break;
      case 'paused': f.state.paused=true; break;
      case 'flash': f.me.flashUntil=142; break;
    }
    assert.equal(f.tracker.sample(f.state,visual,f.me,f.eye,angle,1002),null,reason);
    assert.equal(f.sample(1004),null,reason+' stays cleared');
  }
});

test('first frame after a continuity break silently consumes an old draw and accepts the next',()=>{
  for(const boundary of ['eye or life change','scope unavailable','clock rewind','stale transport','hard reset']){
    const f=fixture();
    if(boundary==='scope unavailable')f.tracker.begin(f.state,null,true);
    if(boundary==='clock rewind')f.state.tick--;
    if(boundary==='hard reset')f.tracker.reset();
    const at=boundary==='stale transport'?1500:1010;
    f.tracker.begin(f.state,at,boundary!=='eye or life change');
    f.tracker.hear(f.source,f.state,()=>assert.fail(boundary+' reached mixer'));
    assert.equal(f.sample(at),null,boundary);
    f.state.tick+=128;f.state.time+=2;f.source.windupEnd+=2;
    f.tracker.begin(f.state,at+15,true);
    f.tracker.hear(f.source,f.state,()=>f.cue);
    assert.equal(f.sample(at+16).cue,f.cue,boundary);
  }
});

test('captions off still plays a fresh onset once and switching captions on cannot replay it',()=>{
  const f=fixture();
  let played=0;
  f.state.tick+=103;f.state.time+=103/64;f.source.windupEnd+=103/64;
  f.tracker.begin(f.state,1100,true,false);
  assert.equal(f.sample(1100),null);
  f.tracker.hear(f.source,f.state,()=>{played++;});
  assert.equal(played,1);
  f.tracker.begin(f.state,1120,true,true);
  f.tracker.hear(f.source,f.state,()=>assert.fail('spent sound was replayed'));
  assert.equal(f.sample(1120),null);
});

test('the personally addressed caster at 28.58 m clears when either raw or displayed windup loses its flag',()=>{
  const p={id:'p2',team:0,hp:100};
  const eye={x:-18.7917,y:3.16217,z:15.58162},yaw=.895;
  const source={id:'c:1:mid:1:3',kind:'creep',type:'ranged',team:1,hp:55,x:3.17,y:1.54,z:-2.70,windupEnd:28.28125};
  for(const withheld of ['classic','raw','displayed']){
    const caster={...source};
    if(withheld!=='classic')caster.counterDraw=true;
    const state={tick:3379,time:27.8125,phase:'live',structures:[],effects:[],creeps:[caster]};
    const tracker=createCasterCaption(),cue={direction:'ahead',listeningEye:{eyeId:p.id}};
    tracker.begin({...state,tick:3374,creeps:[]},900,false);
    tracker.begin(state,1000,true);tracker.hear(caster,state,()=>cue);
    assert.equal(tracker.sample(state,state,p,eye,yaw,1001)?.cue,withheld==='classic'?undefined:cue);
    const displayed={...state,creeps:[{...caster}]};
    if(withheld==='raw')delete caster.counterDraw;
    if(withheld==='displayed')delete displayed.creeps[0].counterDraw;
    assert.equal(tracker.sample(state,displayed,p,eye,yaw,1002),null);
  }
});
