import test from 'node:test';
import assert from 'node:assert/strict';
import {createArmoryReturn} from '../client/armory-return.js';

function fixture({drag=false,captured=false}={}) {
  const attempts=[], restorations=[];
  let releases=0;
  const control=createArmoryReturn({
    dragMode:()=>drag, locked:()=>captured, canReturn:()=>true, shouldRelease:()=>true,
    lock:()=>new Promise(resolve=>attempts.push(ok=>{captured=ok;resolve(ok);})),
    unlock(){captured=false;releases++;},restore(useDrag){restorations.push(useDrag);},
  });
  return {control,attempts,restorations,get releases(){return releases;}};
}
const next=()=>Promise.resolve();
test('a dead order can settle while leaving the native pad controls operable',()=>{
  for(const drag of [false,true]){
    const restored=[];
    const control=createArmoryReturn({dragMode:()=>drag,locked:()=>false,canReturn:()=>true,shouldRelease:()=>false,
      lock(){assert.fail('the order must not capture the pointer during the destination choice');},
      unlock(){assert.fail('the pointer is free');},restore(...args){restored.push(args);}});
    control.begin(23,'hud',true);
    control.finish({seq:22,origin:'hud',accepted:true});
    assert.equal(control.pending,true);
    control.finish({seq:23,origin:'hud',accepted:true});
    assert.deepEqual(restored,[[drag,true]]);
    assert.equal(control.pending,false);
  }
});
test('native capture can arrive either side of the matching receipt',async()=>{
  for(const first of ['lock','receipt']){
    const f=fixture();
    f.control.begin(7,'armory');
    if(first==='lock'){f.attempts[0](true);await next();}
    assert.deepEqual(f.restorations,[]);
    f.control.finish({seq:7,origin:'armory',accepted:true});
    if(first==='receipt'){
      assert.deepEqual(f.restorations,[]);f.attempts[0](true);await next();
    }
    assert.deepEqual(f.restorations,[false]);
    f.control.finish({seq:7,origin:'armory',accepted:true});
    assert.deepEqual(f.restorations,[false]);
  }
});
test('a refused or cancelled capture returns control to the existing decision',async()=>{
  for(const first of ['lock','cancel']){
    const f=fixture();
    f.control.begin(8,'armory');
    if(first==='lock'){f.attempts[0](true);await next();}
    f.control.finish({seq:8,origin:'armory',accepted:false});
    if(first==='cancel'){f.attempts[0](true);await next();}
    assert.equal(f.releases,1);assert.deepEqual(f.restorations,[]);
  }
  const hud=fixture({captured:true});
  hud.control.begin(9,'hud');hud.control.finish({seq:9,origin:'hud',accepted:false});
  assert.equal(hud.releases,0);
});
test('only matching requests restore play and a denied native capture restores drag look',async()=>{
  const f=fixture();f.control.begin(12,'armory');
  f.control.finish({seq:13,origin:'armory',accepted:true});
  f.control.finish({seq:12,origin:'hud',accepted:true});
  f.attempts[0](false);await next();assert.deepEqual(f.restorations,[]);
  f.control.finish({seq:12,origin:'armory',accepted:true});
  assert.deepEqual(f.restorations,[true]);
  const hud=fixture({drag:true});hud.control.begin(13,'hud');
  assert.equal(hud.attempts.length,0);
  hud.control.finish({seq:13,origin:'hud',accepted:true});assert.deepEqual(hud.restorations,[true]);
});
