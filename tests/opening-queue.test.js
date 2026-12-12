import test from 'node:test';
import assert from 'node:assert/strict';
import {admitInput} from '../server/index.js';
import {readInput,STEP} from '../server/protocol.js';
import {createGame,setInput,stepGame} from '../game/core.js';

const actionFields=['fire','jump','walk','tool','throw','interact','reload','recall','useItem','drop'];
function held(seq) {
  return readInput({seq,mx:1,mz:-1,yaw:seq/20,pitch:-.25,fire:true,firePress:seq,firePressTick:1599,
    jump:true,walk:true,tool:true,throw:'smoke',interact:true,reload:true,recall:true,useItem:true,drop:true});
}

test('timed assembly commands still queued after the horn carry only their original look, planning and armory intent',()=>{
  for(const mode of ['practice','private','unranked']){
    const game={phase:'assembly',options:{mode}}, queue=[];
    for(let seq=1;seq<=12;seq++){
      const original=held(seq);
      if(seq===1)Object.assign(original,{buy:['rifle','smoke'],refund:true,scope:true,crouch:true});
      if(seq===2)Object.assign(original,{ping:'lane-top',slot:'primary',deploy:'mid'});
      assert.ok(admitInput(queue,original,game));
      assert.equal(original.fire,true);
    }
    game.phase='live';
    const admitted=queue.splice(0);
    assert.equal(admitted.length,12);
    for(const [i,frame] of admitted.entries()){
      assert.deepEqual([frame.seq,frame.mx,frame.mz,frame.yaw,frame.pitch,frame.firePressTick,frame.firePress],
        [i+1,0,0,(i+1)/20,-.25,1599,i+1]);
      for(const key of actionFields)assert.equal(frame[key],undefined,key);
    }
    assert.deepEqual(admitted[0].buy,['rifle','smoke']);assert.equal(admitted[0].refund,true);assert.equal(admitted[0].crouch,true);assert.equal(admitted[0].scope,true);
    assert.deepEqual([admitted[1].ping,admitted[1].slot,admitted[1].deploy],['lane-top','primary','mid']);
    const fresh=held(13);fresh.firePressTick=1600;
    assert.ok(admitInput(queue,fresh,game));assert.deepEqual(queue[0],fresh);
  }
});

test('training, tour and range retain their ordinary input queue during their initial setup sample',()=>{
  for(const mode of ['training','tour','range']){
    const queue=[],input=held(1);
    assert.ok(admitInput(queue,input,{phase:'assembly',options:{mode}}));assert.deepEqual(queue[0],input);
  }
});

test('a real owner remains at spawn across the horn and every buffered old press; a fresh live command moves and fires',()=>{
  const game=createGame({mode:'private',seed:17});
  for(const player of game.players)player.bot=false;
  const owner=game.players[0],queue=[];
  for(let i=0;i<1599;i++)stepGame(game,STEP);
  assert.deepEqual([game.phase,game.tick],['assembly',1599]);
  const start=[owner.x,owner.y,owner.z],mag=owner.sidearm.mag;
  for(let seq=1;seq<=12;seq++)assert.ok(admitInput(queue,held(seq),game));
  for(const old of queue.splice(0)){
    assert.ok(setInput(game,owner.id,old));stepGame(game,STEP);
    assert.deepEqual([owner.x,owner.y,owner.z],start);assert.equal(owner.sidearm.mag,mag);
  }
  assert.equal(game.tick,1611);assert.equal(game.phase,'live');
  assert.equal(game.events.filter(e=>e.type==='horn').length,1);
  assert.equal(game.events.filter(e=>e.type==='shot'&&e.actor===owner.id).length,0);
  const fresh=readInput({seq:13,mz:1,yaw:owner.yaw,pitch:.3,fire:true,firePress:13,firePressTick:game.tick});
  assert.ok(admitInput(queue,fresh,game));assert.ok(setInput(game,owner.id,queue.shift()));
  stepGame(game,STEP);
  assert.ok(Math.hypot(owner.x-start[0],owner.z-start[2])>0);
  assert.equal(owner.sidearm.mag,mag-1);
  assert.equal(game.events.filter(e=>e.type==='shot'&&e.actor===owner.id).length,1);
});
