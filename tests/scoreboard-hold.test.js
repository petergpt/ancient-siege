import test from 'node:test';
import assert from 'node:assert/strict';
import {createScoreboardHold} from '../client/scoreboard-hold.js';

function fixture(){
  const f={play:true,native:false,open:false,requests:0,closes:0,pauses:0,blocked:0,discarded:0};
  f.hold=createScoreboardHold({
    canPlay:()=>f.play,boardOpen:()=>f.open,locked:()=>f.native,
    open(){f.open=true;},close(){f.open=false;f.closes++;},
    requestCapture(){f.requests++;return new Promise(resolve=>{f.accept=resolve;});},
    abandonCapture(){f.discarded++;},pause(){f.pauses++;f.open=false;},blocked(){f.blocked++;f.open=false;},
  });
  return f;
}
for(const source of ['Tab','KeyZ','Mouse0','Mouse1','Mouse2'])test(source+' uses the same held scoreboard release protocol',async()=>{
  const f=fixture();assert.equal(f.hold.press(source,true,'native'),true);assert.ok(f.open);
  assert.equal(f.hold.press('KeyV',true,'native'),false);assert.equal(f.hold.release('KeyV',true),false);
  assert.equal(f.requests,0);assert.ok(f.open);assert.equal(f.hold.release(source,true),true);
  assert.equal(f.requests,1);assert.equal(f.hold.release(source,true),false);
  f.accept(true);await Promise.resolve();assert.equal(f.closes,1);assert.equal(f.open,false);
});
test('rapid release awaits the outstanding native unlock before requesting recapture',async()=>{
  const f=fixture();f.native=true;f.hold.press('Mouse1',true,'native');f.hold.release('Mouse1',true);
  assert.equal(f.requests,0);f.native=false;f.hold.pointerChanged();f.hold.pointerChanged();assert.equal(f.requests,1);
  f.accept(true);await Promise.resolve();assert.equal(f.closes,1);
});
test('drag return retains drag mode and does not arm native pointer lock',()=>{
  const f=fixture();f.hold.press('Mouse2',true,'drag');assert.equal(f.hold.release('Mouse2',true),true);
  assert.equal(f.closes,1);assert.equal(f.requests,0);
});
test('blur, untrusted release, and denied capture require an explicit resume',async()=>{
  const f=fixture();assert.equal(f.hold.press('Tab',false,'native'),false);assert.equal(f.hold.press('Tab',true,null),false);
  f.hold.press('Tab',true,'native');f.hold.release('Tab',false);assert.equal(f.pauses,1);assert.equal(f.requests,0);
  f.hold.press('Tab',true,'native');f.play=false;f.hold.release('Tab',true);assert.equal(f.pauses,2);assert.equal(f.requests,0);
  f.play=true;f.hold.press('Tab',true,'native');f.hold.release('Tab',true);f.accept(false);await Promise.resolve();assert.equal(f.blocked,1);assert.equal(f.closes,0);
});
test('late capture after cancelled focus or changed panel cannot resume the previous gesture',async()=>{
  const f=fixture();f.hold.press('Mouse1',true,'native');f.hold.release('Mouse1',true);f.hold.cancel();
  f.accept(true);await Promise.resolve();assert.equal(f.discarded,1);assert.equal(f.closes,0);
  f.open=true;assert.equal(f.hold.release('Mouse1',true),false);assert.equal(f.closes,0);
});
test('a click-open panel and unrelated releases have no physical owner',()=>{
  const f=fixture();f.open=true;assert.equal(f.hold.release('Tab',true),false);assert.equal(f.hold.release('Mouse1',true),false);
  assert.ok(f.open);assert.equal(f.requests,0);assert.equal(f.closes,0);
});
test('the follow-up click on mouse release is consumed only until a new press',()=>{
  const f=fixture();f.hold.press('Mouse1',true,'drag');f.hold.release('Mouse1',true);
  assert.equal(f.hold.consumeClick(0),false);assert.ok(f.hold.consumeClick(1));assert.equal(f.hold.consumeClick(1),false);
  f.hold.press('Mouse0',true,'drag');f.hold.release('Mouse0',true);f.hold.mouseDown();assert.equal(f.hold.consumeClick(0),false);
});
