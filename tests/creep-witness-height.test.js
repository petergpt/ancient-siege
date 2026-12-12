import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createAwardBatch} from '../client/award-batch.js';
import {createCreepDefeatView, selectWitnessHeight} from '../client/creep-defeat-view.js';

test('a clear ordinary torso keeps its pixel and makes no second test', () => {
  for (const unit of ['ranged', 'melee', 'siege']) {
    const probes = [];
    assert.equal(selectWitnessHeight(unit, h => { probes.push(h); return true; }), .8);
    assert.deepEqual(probes, [.8]);
  }
});

test('only the ranged torso can try one fixed upper pixel after the first ray is blocked', () => {
  for (const unit of ['ranged', 'melee', 'siege']) {
    for (const upperClear of [false, true]) {
      const probes = [];
      const chosen = selectWitnessHeight(unit, h => {
        probes.push(h);
        return h === 1.25 && upperClear;
      });
      assert.deepEqual(probes, unit === 'ranged' ? [.8, 1.25] : [.8]);
      assert.equal(chosen, unit === 'ranged' && upperClear ? 1.25 : null);
    }
  }
});

// Use production projection, current cover, tracker and rig. Only the results
// of the two physical pixel queries are substituted here.
function scene(t, {worldPass = true, heldPass = true, capacity = 1} = {}) {
  const pixels = [];
  let queryCount = 0;
  const gl = {
    QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2, isContextLost: () => false,
    createQuery: () => ({pass: ++queryCount % 2 ? worldPass : heldPass}),
    getQueryParameter: (q, key) => key === 1 || (typeof q.pass==='function'?q.pass():q.pass),
    beginQuery() {}, endQuery() {}, deleteQuery() {}
  };
  const renderer = {
    getContext: () => gl, getDrawingBufferSize: size => size.set(720,450),
    state: {scissor: p => pixels.push(p.toArray().slice(0,2))},
    getScissorTest: () => false, getScissor() {}, setScissor() {}, setScissorTest() {},
    render: root => root.traverseVisible(mesh => {
      if (mesh.isMesh) { mesh.onBeforeRender(); mesh.onAfterRender(); }
    })
  };
  const world = new T.Scene();
  const camera = new T.PerspectiveCamera(70,720/450,.1,100);
  camera.position.set(0,101.75,4);
  camera.updateMatrixWorld();
  const source = new T.BufferGeometry();
  source.setAttribute('position', new T.Float32BufferAttribute([-.3,.6,0, .3,.6,0, 0,1.4,0], 3));
  source.setIndex([0,1,2]);
  source.setAttribute('waveBone', new T.Float32BufferAttribute([0,0,0], 1));
  source.setAttribute('waveFeet', new T.InstancedBufferAttribute(new Float32Array(4*capacity), 4));
  const arms = new Float32Array(4*capacity);
  arms[0] = 1;
  source.setAttribute('waveArm', new T.InstancedBufferAttribute(arms, 4));
  const mat = new T.MeshLambertMaterial();
  mat.onBeforeCompile = () => {};
  const pool = new T.InstancedMesh(source,mat,capacity);
  pool.setMatrixAt(0,new T.Matrix4().makeTranslation(0,100,0));
  const view = createCreepDefeatView(renderer,world);
  t.after(() => {view.dispose(); pool.dispose(); mat.dispose(); source.dispose();});
  return {camera, view, world, pool, pixels};
}

const caster = {id:'caster',kind:'creep',type:'ranged',team:1,x:0,y:100,z:0,hp:6};
const lowBlocker = {id:'front',kind:'creep',type:'melee',team:1,x:0,y:99.75,z:2,hp:45};
const highBlocker = {...lowBlocker,y:101.46};
const scope = {ownerId:'p0',povId:'p0',epoch:1,receivedAt:1000};
function packet(tick,creeps,receipts=[],events=[]) {
  return {matchId:'test',observerId:'p0',phase:'live',time:tick/64,tick,creeps,events,
    structures:[],field:[],effects:[],players:[{id:'p0',team:0,hp:100,deaths:0,engagementReceipts:receipts}]};
}
function pixel(camera,height,matrix) {
  const p = new T.Vector3(0,height,0).applyMatrix4(matrix).project(camera);
  return [Math.floor((p.x*.5+.5)*720),Math.floor((p.y*.5+.5)*450)];
}
function previous({view,camera,pool}, blockers) {
  view.start(packet(100,[caster,...blockers]),scope,camera,1000);
  view.offer(caster,pool,0);
  view.worldDrawn(camera);
  view.finish(camera,true,1001);
}
function terminal({view,camera}, blockers=[], scopePatch={}) {
  const receipt = {kind:'creep',unitId:caster.id,unit:'ranged',at:101/64};
  view.start(packet(101,blockers,[receipt]),{...scope,receivedAt:1016,...scopePatch},camera,1017);
}

test('the previous world and held queries use the same upper pixel; the collapsed rig reprojects that local height', t => {
  const s = scene(t);
  previous(s,[lowBlocker]);
  const matrix = new T.Matrix4().makeTranslation(0,100,0);
  const upper = pixel(s.camera,1.25,matrix);
  assert.notDeepEqual(upper,pixel(s.camera,.8,matrix));
  assert.deepEqual(s.pixels,[upper,upper]);
  terminal(s);
  assert.equal(s.world.children.length,1);
  s.view.worldDrawn(s.camera);
  s.view.finish(s.camera,true,1018);
  const posed = s.world.children[0].children[0].matrixWorld;
  const chosen = pixel(s.camera,1.25,posed);
  assert.notDeepEqual(chosen,pixel(s.camera,.8,posed));
  assert.deepEqual(s.pixels.slice(2),[chosen,chosen]);
});

test('upper proof cannot bypass current cover, failed world/held depth or a changed eye', t => {
  for (const [options,blockers,scopePatch] of [
    [{},[highBlocker],{}], [{worldPass:false},[],{}], [{heldPass:false},[],{}], [{},[],{povId:'p1'}]
  ]) {
    const s = scene(t,options);
    previous(s,[lowBlocker]);
    assert.equal(s.pixels.length,2);
    terminal(s,blockers,scopePatch);
    assert.equal(s.world.children.length,0);
  }
});

test('an upper-only defeat witness does not qualify a later nonlethal hit for a living flinch', t => {
  for (const [blockers,flinches] of [[[lowBlocker],false],[[],true]]) {
    const s = scene(t);
    previous(s,blockers);
    const hit = {id:9,type:'hit',actor:'p0',target:caster.id,tick:101,t:101/64,amount:1};
    s.view.start(packet(102,[caster],[],[hit]),{...scope,receivedAt:1032},s.camera,1033);
    s.view.offer(caster,s.pool,0);
    assert.equal(s.pool.geometry.getAttribute('waveArm').getX(0)>1,flinches);
  }
});

test('eight ordinary witnesses keep their slots when an upper-only caster is closer to center', t => {
  const s = scene(t,{capacity:9});
  const regular = [-4,-3,-2,-1,1,2,3,4].map(x => ({...caster,id:'melee'+x,type:'melee',x}));
  s.view.start(packet(100,[caster,lowBlocker,...regular]),scope,s.camera,1000);
  s.view.offer(caster,s.pool,0);
  const expected = regular.map((unit,i) => {
    const matrix = new T.Matrix4().makeTranslation(unit.x,100,0);
    s.pool.setMatrixAt(i+1,matrix);
    s.view.offer(unit,s.pool,i+1);
    return pixel(s.camera,.8,matrix).join(',');
  });
  s.view.worldDrawn(s.camera);
  s.view.finish(s.camera,true,1001);
  assert.equal(s.pixels.length,16);
  assert.deepEqual(s.pixels.slice(0,8).map(p => p.join(',')).sort(),expected.sort());
  assert.deepEqual(s.pixels.slice(0,8),s.pixels.slice(8));
  terminal(s);
  assert.equal(s.world.children.length,0);
});

test('an upper-only caster retains its submitted rotated world matrix when the living pool moves', t => {
  const s = scene(t);
  const instance = new T.Matrix4().makeRotationZ(.1).setPosition(0,100,0);
  s.pool.setMatrixAt(0,instance);
  s.pool.getMatrixAt(0,instance); // the draw uses the Float32 instance buffer
  s.pool.position.x = .16;
  s.pool.updateWorldMatrix(true,false);
  const captured = new T.Matrix4().multiplyMatrices(s.pool.matrixWorld,instance);
  previous(s,[lowBlocker]);
  assert.deepEqual(s.pixels[0],pixel(s.camera,1.25,captured));
  s.pool.position.x = 8;
  s.pool.updateWorldMatrix(true,false);
  terminal(s);
  assert.equal(s.world.children.length,1);
  assert.deepEqual(s.world.children[0].matrix.elements,captured.elements);
});

function signedAmountCanvas(t){
  const text={measureText:()=>({width:72,actualBoundingBoxAscent:60,actualBoundingBoxDescent:8}),strokeText(){},fillText(){}};
  const before=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>text})}});
  t.after(()=>before?Object.defineProperty(globalThis,'document',before):delete globalThis.document);
}

test('a witnessed paid infantry fall has a bounded private lease, unpaid bodies retain the short lease', t => {
  signedAmountCanvas(t);
  for(const paid of [false,true]){
    const s=scene(t);
    previous(s,[]);
    terminal(s,[],{creepFinishFor:r=>paid?{...r,creditId:42,delta:30}:null});
    const effect=s.world.getObjectByName('Lane creep defeat');
    assert.ok(effect);
    const mesh=effect.children[0].children[0];
    assert.equal(mesh.material.transparent,true);
    assert.equal(mesh.material.depthWrite,false);
    const duration=paid?620:160, born=1017;
    const step=age=>{
      const now=born+age,tick=101+Math.floor(age*64/1000);
      s.view.worldDrawn(s.camera);s.view.finish(s.camera,true,now-1);
      s.view.start(packet(tick,[]),{...scope,receivedAt:now},s.camera,now);
    };
    for(let age=16;age<duration;age+=16){
      step(age);
      assert.equal(s.world.getObjectByName('Lane creep defeat'),effect);
      const remaining=1-age/duration;
      const expected=paid ? Math.min(1,remaining/.30) : .78*remaining;
      assert.ok(Math.abs(mesh.material.opacity-expected)<1e-6, `opacity at ${age} ms`);
    }
    assert.ok(mesh.material.opacity<.1);
    step(duration);
    assert.equal(s.world.getObjectByName('Lane creep defeat'),undefined);
  }
});

test('overhead retention rechecks the owner eye at admission and every posed draw',t=>{
  for(const disappear of ['terminal','next']){
    const s=scene(t);
    previous(s,[]);
    const receipt={kind:'creep',unitId:caster.id,unit:'ranged',at:101/64};
    const current=(tick,allowed)=>{
      const now=1000+(tick-100)*16;
      s.view.start(packet(tick,[],[receipt]),{...scope,receivedAt:now},s.camera,now,null,null,false,
        (point,id)=>allowed&&id===caster.id&&Number.isFinite(point.y));
      s.view.worldDrawn(s.camera);s.view.finish(s.camera,false,now+1);
    };
    current(101,disappear!=='terminal');
    assert.equal(s.world.children.length,disappear==='terminal'?0:1);
    current(102,false);
    assert.equal(s.world.children.length,0);
    current(103,true);
    assert.equal(s.world.children.length,0,'reopening sight cannot replay a used receipt');
  }
});

// E7597B p0's authenticated finishing receipt on the staged 15530 authority fork.
// The renderer fixture supplies a clear test pixel and independent rejection controls.
test('paid siege keeps its verified coin after the carriage stops painting; unpaid and obstructed cases expire',t=>{
  signedAmountCanvas(t);
  const id='c:1:mid:8:0',creditId=239166,at=241.90625;
  const siege={...caster,id,type:'siege'};
  const receipt={kind:'creep',unitId:id,unit:'siege',finisher:'p0',delta:50,teamAward:0,at,creditId};
  for(const control of ['clear','unpaid','covered','world-depth','held-depth','eye']){
    let age=0;
    const s=scene(t,{worldPass:()=>control!=='world-depth'||age<400,heldPass:()=>control!=='held-depth'||age<400});
    s.pool.material.defines={SIEGE_ENGINE:1};
    const batch=createAwardBatch();
    const before=packet(15529,[siege]);before.time=at-1/64;
    s.view.start(before,scope,s.camera,1000);
    s.view.offer(siege,s.pool,0);s.view.worldDrawn(s.camera);s.view.finish(s.camera,true,1001);
    if(control!=='unpaid')batch.add([{id:creditId,kind:'creep',role:'finish',unitId:id,unit:'siege',delta:50,at}]);
    let settled,settledPixel;
    const ages=[0,50,100,150,159,160,200,250,300,350,400,450,500,550,600,619,620];
    for(age of ages){
      const now=1017+age,deltaTicks=Math.floor(age*64/1000);
      const state=packet(15530+deltaTicks,control==='covered'&&age===400?[lowBlocker]:[],[receipt]);
      state.time=at+deltaTicks/64;
      s.view.start(state,{...scope,receivedAt:now,creepFinishFor:batch.creepFinishFor,
        povId:control==='eye'&&age===400?'p1':scope.povId},s.camera,now);
      const e=s.world.getObjectByName('Lane creep defeat');
      const failed=control==='unpaid'?age>=160:control==='clear'?age>=620:age>=400;
      assert.equal(Boolean(e),!failed,control+' at '+age);
      const probesBefore=s.pixels.length;
      s.view.worldDrawn(s.camera);s.view.finish(s.camera,true,now);
      if(!e)continue;
      assert.equal(s.pixels.length,probesBefore+2,'both depth passes continue');
      const body=e.children[0].children[0],gold=e.getObjectByName('Witnessed creep gold');
      assert.equal(Boolean(gold?.visible),control!=='unpaid');
      assert.equal(Boolean(gold?.getObjectByName('Personal +50')),control!=='unpaid');
      assert.equal(body.visible,age<160);
      assert.equal(body.material.opacity,.78*Math.max(0,1-age/160));
      if(age===160){settled=body.matrixWorld.toArray();settledPixel=s.pixels.at(-1);}
      if(age>=160){
        assert.deepEqual(body.matrixWorld.toArray(),settled);
        assert.deepEqual(s.pixels.slice(-2),[settledPixel,settledPixel]);
      }
      batch.present();
    }
  }
});
