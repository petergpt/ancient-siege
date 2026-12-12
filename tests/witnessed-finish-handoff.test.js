import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createAwardBatch} from '../client/award-batch.js';
import {createCreepDefeatView} from '../client/creep-defeat-view.js';
import {creep} from '../client/models.js';
import {poseWavePool} from '../client/wave-art.js';

// Real E7597B receipt and production rendering hooks. Query outcomes and the
// unoccluded fixture camera are controlled; this test requires no GL device.
const receipt={kind:'creep',unitId:'c:1:mid:8:1',unit:'melee',finisher:'p0',
  delta:30,creditId:241226,at:242.953125};
const owner={id:'p0',team:0,hp:64,deaths:0,connected:true};
const living={id:receipt.unitId,kind:'creep',type:'melee',team:1,hp:16,x:0,y:100,z:0};

function picturedFinish(t,{overhead=false,reduced=false,share=false}={}) {
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  const text={measureText:()=>({width:72,actualBoundingBoxAscent:60,actualBoundingBoxDescent:8}),
    strokeText(){},fillText(){}};
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>text})}});
  t.after(()=>previous?Object.defineProperty(globalThis,'document',previous):delete globalThis.document);
  const transfers=[],pixels=[],queried=new Map(),answers={};
  const domElement={clientWidth:720,clientHeight:450,width:720,height:450};
  let phase='color',atPixel=null,material=null;
  const gl={QUERY_RESULT_AVAILABLE:1,QUERY_RESULT:2,ANY_SAMPLES_PASSED:3,
    isContextLost:()=>false,createQuery:()=>({}),deleteQuery(){},endQuery(){},
    beginQuery(target,q){
      assert.equal(target,this.ANY_SAMPLES_PASSED);
      assert(atPixel);
      const key=atPixel.join(',');
      if(phase==='world')queried.set(key,material);
      q.part=queried.get(key);
      assert(q.part);
      const outcome=answers[q.part+'-'+phase]??true;
      q.ready=outcome!=='pending';q.passed=outcome===true;
      pixels.push({part:q.part,phase,pixel:atPixel.slice(),outcome});
    },
    getQueryParameter(q,key){
      if(key===this.QUERY_RESULT_AVAILABLE)return q.ready;
      assert(q.ready,'a pending query cannot be synchronously read');
      return q.passed;
    }};
  const renderer={domElement,getContext:()=>gl,getDrawingBufferSize:s=>s.set(720,450),
    getScissorTest:()=>false,getScissor(){},setScissor(){},setScissorTest(){},
    state:{scissor:p=>{atPixel=[p.x,p.y];}},
    render(scene,camera){
      scene.updateMatrixWorld(true);
      scene.traverseVisible(object=>{
        if(!object.isMesh&&!object.isSprite)return;
        material=object.geometry.getAttribute('waveBone')?'body':'coin';
        const args=[renderer,scene,camera,object.geometry,object.material,null];
        object.onBeforeRender(...args);object.onAfterRender(...args);
      });
    }};
  const camera=new T.PerspectiveCamera(80,720/450,.055,490);
  camera.position.set(0,101.7,5);camera.updateMatrixWorld();
  function colorWitness() {
    let at,changed,passed=false;
    return {
      before(x,y) {
        at=[x,y]; changed=passed=false; return answers['sample-supported']!==false;
      },
      after() {
        changed=answers['coin-world']!==false&&answers['coin-before-after']!==false;
        pixels.push({part:'coin',phase:'world',pixel:at});
      },
      finish(_camera,hasHeld) {
        passed=changed&&answers['coin-final']!==false&&
          answers['coin-world']!=='pending'&&(!hasHeld||(answers['coin-held']??true)===true);
        if(hasHeld)pixels.push({part:'coin',phase:'held',pixel:at});
      },
      passed:()=>passed,reset(){passed=false;},dispose(){passed=false;}
    };
  }
  const world=new T.Scene(),view=createCreepDefeatView(renderer,world,colorWitness);
  const mesh=creep(living).children[0],pool=new T.InstancedMesh(mesh.geometry,mesh.material,1);
  poseWavePool(pool); pool.setMatrixAt(0,new T.Matrix4().makeTranslation(0,100,0));
  const wallet=createAwardBatch(),record={...receipt,finisher:share?'p1':'p0'};
  const scope={ownerId:'p0',povId:'p0',epoch:1,creepFinishFor:wallet.creepFinishFor,
    screenPixelClear:pixel=>pixel.width===domElement.clientWidth&&pixel.height===domElement.clientHeight,
    onWitnessLost:event=>transfers.push(event)};
  const packet={matchId:'E7597B-test',phase:'live',observerId:'p0',effects:[],structures:[],field:[]};
  function frame(age,{state={},scopeChange={},outcomes={},submitCoins=true,insideVeil=false}={}) {
    const before=age<0;
    const tick=15598+Math.floor(age*64/1000);
    const now=2000+age;
    const s={...packet,time:receipt.at+(tick-15598)/64,tick,
      players:[{...owner,engagementReceipts:before?[]:[record]}],creeps:before?[living]:[],...state};
    view.start(s,{...scope,receivedAt:now,...scopeChange},camera,now,null,null,reduced,
      overhead?()=>true:undefined,insideVeil);
    if(before)view.offer(living,pool,0);
    Object.keys(answers).forEach(key=>delete answers[key]);Object.assign(answers,outcomes);
    phase='color';
    if(submitCoins)renderer.render(world,camera);
    phase='world';view.worldDrawn(camera);
    phase='held';view.finish(camera,!overhead,now);
    return world.getObjectByName('Lane creep defeat');
  }
  frame(-32);
  wallet.add([{kind:'creep',role:share?'share':'finish',unitId:record.unitId,unit:record.unit,
    delta:record.delta,id:record.creditId,at:record.at}]);
  t.after(()=>{view.dispose();pool.dispose();});
  return {frame,wallet,transfers,pixels,camera,view,domElement};
}

test('a pictured personal finish hands the proven prior metal pixel to the HUD once',async t=>{
  for(const overhead of [false,true])for(const reduced of [false,true])await t.test(
    [overhead?'overhead':'first person',reduced?'reduced':'normal'].join(' '),t=>{
      const s=picturedFinish(t,{overhead,reduced});
      assert(s.frame(0));
      const sample=s.pixels.find(q=>q.part==='coin'&&q.phase==='world');
      assert(sample);
      assert.equal(s.pixels.some(q=>q.part==='coin'&&q.phase==='held'),!overhead);
      assert.deepEqual(s.wallet.present().awards.map(a=>a.id),[241226]);
      // The coin remains visible while the next torso query fails.
      assert(s.frame(16,{outcomes:{'body-world':false}}));
      const last=s.pixels.filter(q=>q.part==='coin'&&q.phase==='world').at(-1).pixel;
      s.camera.position.x+=.18;s.camera.updateMatrixWorld();
      assert.equal(s.frame(32),undefined);
      assert.equal(s.transfers.length,1);
      const transfer=s.transfers[0];
      assert.equal(transfer.creditId,241226);assert.equal(transfer.reducedMotion,reduced);
      assert.equal(transfer.width,720);assert.equal(transfer.height,450);
      assert(Math.abs(transfer.x-(last[0]+.5)/720)<1e-7);
      assert(Math.abs(transfer.y-(1-(last[1]+.5)/450))<1e-7);
      assert.equal(s.frame(48),undefined);
      assert.equal(s.transfers.length,1);assert.equal(s.wallet.present(),null);
    });
});

test('a paid but unpictured finish and a share cannot emit a screen origin',async t=>{
  for (const reason of ['coin-world','coin-held','coin-before-after','coin-final','sample-supported',
    'world-pending','held-pending','no-color','hud-cover','shared'])
    await t.test(reason,t=>{
      const s=picturedFinish(t,{share:reason==='shared'});
      const outcomes={'body-world':false};
      if(reason.includes('pending'))outcomes['coin-'+reason.split('-')[0]]='pending';
      else outcomes[reason]=false;
      const scopeChange=reason==='hud-cover'?{screenPixelClear:()=>false}:{};
      assert(s.frame(0,{outcomes,scopeChange,submitCoins:reason!=='no-color'}));
      s.wallet.present();assert.equal(s.frame(16,{scopeChange}),undefined);
      assert.deepEqual(s.transfers,[]);
    });
});

test('an opening panel, a closing panel, or an overhead Veil cannot supply a source pixel',async t=>{
  for(const condition of ['covered-when-drawn','covered-when-consumed','inside-overhead-veil'])
    await t.test(condition,t=>{
      const s=picturedFinish(t,{overhead:condition==='inside-overhead-veil'});
      const clearAtSource=condition!=='covered-when-drawn';
      const clearNext=condition!=='covered-when-consumed';
      assert(s.frame(0,{scopeChange:{screenPixelClear:()=>clearAtSource},
        insideVeil:condition==='inside-overhead-veil',outcomes:{'body-world':false}}));
      s.wallet.present();
      assert.equal(s.frame(16,{scopeChange:{screenPixelClear:()=>clearNext}}),undefined);
      assert.deepEqual(s.transfers,[]);
    });
});

test('real Veil geometry ends the world effect while a previously shown coin may finish in the HUD',async t=>{
  for(const previousInk of [false,true])await t.test(previousInk?'shown':'covered',t=>{
    const s=picturedFinish(t), smoke={kind:'smoke',x:0,y:101.2,z:2.5,radius:2};
    assert(s.frame(0,{outcomes:{'coin-held':previousInk}}));
    s.wallet.present();
    assert.equal(s.frame(16,{state:{effects:[smoke]}}),undefined);
    assert.equal(s.transfers.length,Number(previousInk));
    assert.equal(s.frame(32),undefined,'lifting smoke cannot respawn the retained body or replay the payment');
    assert.equal(s.transfers.length,Number(previousInk));
  });
});

test('a pixel older than 100 ms cannot start a flight when later coin queries stay pending',t=>{
  const s=picturedFinish(t);
  assert(s.frame(0));s.wallet.present();
  for(const age of [20,40,60,80,100])
    assert(s.frame(age,{outcomes:{'coin-world':'pending','body-world':age!==100}}));
  assert.equal(s.frame(120),undefined);
  assert.deepEqual(s.transfers,[]);
});

test('natural expiry and loss of owner scope cancel every stored transfer',async t=>{
  for(const reason of ['timeout','dead','rejoin','camera','observer','flash','pause','stall','reset','revival'])
    await t.test(reason,t=>{
      const s=picturedFinish(t);
      assert(s.frame(0));s.wallet.present();
      assert(s.frame(16,{outcomes:reason==='timeout'?{}:{'body-world':false}}));
      assert.deepEqual(s.transfers,[]);
      if(reason==='timeout'){
        for(let age=32;age<620;age+=16)assert(s.frame(age));
        assert.equal(s.frame(620),undefined);
      }else{
        const change={};
        if(reason==='dead')change.state={players:[{...owner,hp:0}]};
        if(reason==='rejoin')change.scopeChange={epoch:2};
        // The publisher clears the witness tracker on a camera-mode switch.
        if(reason==='camera')s.view.reset();
        if(reason==='observer')change.scopeChange={povId:'p1'};
        if(reason==='flash')change.state={players:[{...owner,flashUntil:250}]};
        if(reason==='pause')change.state={paused:true};
        if(reason==='reset')change.scopeChange={receivedAt:1700};
        if(reason==='revival')change.state={creeps:[living]};
        s.frame(reason==='stall'?170:32,change);
      }
      assert.deepEqual(s.transfers,[]);
    });
});
