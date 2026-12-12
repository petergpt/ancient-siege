import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {preparedFinishColor} from '../client/prepare-graphics.js';
import {createFinishColorWitness} from '../client/finish-color-witness.js';

function fixture() {
  const copies = [], draws = [], read = [];
  const gl = {ANY_SAMPLES_PASSED:1, QUERY_RESULT_AVAILABLE:2, QUERY_RESULT:3,
    drawingBufferWidth:720, drawingBufferHeight:450, lost:false, ready:true, result:true,
    isContextLost(){return this.lost;}, createQuery:()=>({}), deleteQuery(){},
    beginQuery(target,q){assert.equal(target,this.ANY_SAMPLES_PASSED);assert(q);this.active=q;},
    endQuery(){assert(this.active);this.active=null;},
    getQueryParameter(q,key){assert(q);read.push(key);return key===this.QUERY_RESULT_AVAILABLE?this.ready:this.result;}
  };
  const r = {
    autoClear:true, current:null, scissorTest:false, scissor:new T.Vector4(2,4,5,7),
    outputColorSpace:T.SRGBColorSpace, toneMapping:T.ACESFilmicToneMapping, toneMappingExposure:1.1,
    getContext:()=>gl,getRenderTarget(){return this.current;},
    getDrawingBufferSize(v){return v.set(gl.drawingBufferWidth,gl.drawingBufferHeight);},
    copyFramebufferToTexture(texture,xy){
      assert.equal(texture.image.width,1);assert.equal(texture.image.height,1);
      assert.equal(texture.colorSpace,T.NoColorSpace);
      copies.push({type:texture.type,xy:xy.toArray()});
    },
    getScissorTest(){return this.scissorTest;},setScissorTest(v){this.scissorTest=v;},
    setScissor(v){this.scissor.copy(v);},getScissor(v){return v.copy(this.scissor);},
    state:{scissor(v){r.scissor.copy(v);}},
    render(scene){
      assert(gl.active);assert.equal(this.autoClear,false);assert(this.scissorTest);
      const [quad]=scene.children;quad.onBeforeRender(); assert.equal(quad.material.colorWrite,false);
      assert.equal(quad.material.depthWrite,false);assert.equal(quad.material.depthFunc,T.EqualDepth);
      draws.push({held:quad.material.depthTest,overhead:quad.material.uniforms.overhead.value,xy:this.scissor.toArray()});
    }
  };
  const world = new T.WebGLRenderTarget(720,450,{type:T.HalfFloatType});
  return {gl,r,world,witness:createFinishColorWitness(r),copies,draws,read};
}

test('color witness samples the same texel before and after metal and in the final framebuffer',()=>{
  for(const mode of ['first person','overhead byte','overhead float']){
    const {gl,r,world,witness,copies,draws,read}=fixture();
    const isOverhead=mode.startsWith('overhead'),camera={name:isOverhead?'Local overhead camera':''};
    if(isOverhead)r.current=world;
    if(mode==='overhead byte')world.texture.type=T.UnsignedByteType;
    assert(witness.before(355,227,camera));assert(witness.after());
    r.current=null;
    assert(witness.finish(camera,!isOverhead));
    assert.deepEqual(copies.map(c=>c.xy),Array(3).fill([355,227]));
    const sourceType=isOverhead?world.texture.type:T.UnsignedByteType;
    assert.deepEqual(copies.map(c=>c.type),[sourceType,sourceType,T.UnsignedByteType]);
    assert.deepEqual(draws,[{held:!isOverhead,overhead:isOverhead,xy:[355,227,1,1]}]);
    assert.deepEqual(r.scissor.toArray(),[2,4,5,7]);assert(r.autoClear);assert(!r.scissorTest);
    assert(witness.passed());assert(!witness.passed());
    assert.deepEqual(read,[gl.QUERY_RESULT_AVAILABLE,gl.QUERY_RESULT]);
    witness.dispose();
  }
});

test('overhead display bytes are compared directly and require the exact output attachment',()=>{
  const {r,world,witness,copies,draws}=fixture(),camera={name:'Local overhead camera'};
  r.current=world;
  world.texture.type=T.UnsignedByteType;
  world.texture.colorSpace=T.SRGBColorSpace;
  assert(!witness.before(10,10,camera));
  world.isXRRenderTarget=true;
  world.texture.internalFormat='RGBA8';
  assert(!witness.before(10,10,camera));
  world.depthTexture=new T.DepthTexture(720,450,T.UnsignedIntType);
  world.depthTexture.name='Local overhead submitted depth';
  assert(witness.before(10,10,camera));assert(witness.after());
  r.current=null;
  assert(witness.finish(camera,false));
  assert.equal(draws[0].overhead,false,'a second ACES transformation would change the observed color');
  assert.deepEqual(copies.map(c=>c.type),Array(3).fill(T.UnsignedByteType));
  assert(witness.passed());witness.dispose();world.dispose();
});

test('failed, stale, unsubmitted, resized and unresolved texels cannot authorize a handoff',()=>{
  const {gl,r,world,witness,copies,read}=fixture();
  const fp={name:''},oh={name:'Local overhead camera'};
  assert(!witness.before(-1,0,fp));assert(!witness.before(0,450,fp));
  assert(!witness.before(.5,1,fp));assert(!witness.before(10,10,oh));
  r.current=world;assert(!witness.before(10,10,fp));
  world.texture.type=T.FloatType;assert(!witness.before(10,10,oh));assert(!copies.length);
  r.current=null;assert(witness.before(10,10,fp));
  assert(!witness.finish(fp,true));assert(!witness.passed());
  assert(witness.before(10,10,fp));r.current=world;assert(!witness.after());
  r.current=null;assert(witness.before(10,10,fp));assert(witness.after());gl.drawingBufferWidth=640;
  assert(!witness.finish(fp,true));assert(!witness.passed());
  assert(witness.before(10,10,fp));assert(witness.after());assert(witness.finish(fp,true));
  gl.ready=false;assert(!witness.passed());gl.ready=true;assert(!witness.passed());
  assert.deepEqual(read,[gl.QUERY_RESULT_AVAILABLE]);
  assert(witness.before(10,10,fp));assert(witness.after());assert(witness.finish(fp,true));
  gl.result=false;assert(!witness.passed());
  assert(witness.before(10,10,fp));assert(witness.after());assert(witness.finish(fp,true));
  witness.reset();assert(!witness.passed());gl.lost=true;assert(!witness.before(10,10,fp));
  witness.dispose();world.dispose();
});

test('warmup retains the exact shader without a receipt, framebuffer texture or query',()=>{
  const pool=new T.EventDispatcher();
  const warm=preparedFinishColor(pool);
  assert.equal(preparedFinishColor(pool),warm);
  for(const key of ['beforeMetal','afterMetal','finalColor'])assert.equal(warm.material.uniforms[key].value,null);
  let compare;
  const {r,witness}=fixture();
  r.render=scene=>{compare=scene.children[0];};
  assert(witness.before(1,2,{}));assert(witness.after());assert(witness.finish({},false));
  assert.equal(compare.material.vertexShader,warm.material.vertexShader);
  assert.equal(compare.material.fragmentShader,warm.material.fragmentShader);
  assert.equal(compare.material.glslVersion,warm.material.glslVersion);
  assert.equal(compare.geometry.attributes.position.count,warm.geometry.attributes.position.count);
  let released=0;
  warm.material.addEventListener('dispose',()=>released++);
  warm.geometry.addEventListener('dispose',()=>released++);
  pool.dispatchEvent({type:'dispose'});assert.equal(released,2);
  witness.dispose();
});

test('optional driver failures leave the prior scissor and normal scene usable',()=>{
  const {r,witness}=fixture();
  assert(witness.before(4,5,{}));assert(witness.after());
  r.render=()=>{throw Error('driver unavailable');};
  assert.equal(witness.finish({},true),false);
  assert.deepEqual(r.scissor.toArray(),[2,4,5,7]);assert(r.autoClear);assert(!r.scissorTest);
  assert(!witness.passed());assert(!witness.before(4,5,{}));
  witness.dispose();
});
