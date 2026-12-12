import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {createOverheadView} from '../client/overhead-view.js';

function renderPair(colorSpace=T.SRGBColorSpace){
  let target=null,width=1280;
  const scene=new T.Scene(),passes=[];
  const renderer={outputColorSpace:colorSpace,toneMapping:T.ACESFilmicToneMapping,
    extensions:{has:key=>key==='EXT_color_buffer_float'},getDrawingBufferSize:size=>size.set(width,720),
    getRenderTarget:()=>target,setRenderTarget:value=>{target=value;},clear(){},
    render(world,camera){passes.push({target,world,camera});}};
  const overhead=createOverheadView(renderer);
  function draw(){
    passes.length=0;
    overhead.draw(scene,null,{},false,0,()=>passes.push({target}),true);
    const [world,visible,copy]=passes;
    assert.equal(world.target,visible.target);
    assert(world.target.depthTexture.isDepthTexture);
    assert.equal(copy.target,null);
    const blit=copy.world.children[0].material;
    assert.equal(blit.uniforms.picture.value,world.target.texture);
    assert.equal(blit.uniforms.insideVeil.value,1);
    return {buffer:world.target,blit};
  }
  return {draw,dispose:overhead.dispose,resize:w=>{width=w;}};
}

test('the overhead color copy retains submitted depth and never re-encodes display bytes',()=>{
  const view=renderPair();
  try{
    const {buffer,blit}=view.draw();
    assert.equal(buffer.texture.colorSpace,T.SRGBColorSpace);
    assert.equal(buffer.texture.internalFormat,'RGBA8');
    assert.equal(buffer.texture.type,T.UnsignedByteType);
    assert.equal(blit.toneMapped,false);
    assert.doesNotMatch(blit.fragmentShader,/tonemapping_fragment|colorspace_fragment/);
    view.resize(1440);
    const next=view.draw();
    assert.equal(next.buffer.width,1440);assert.equal(next.buffer,buffer);
  }finally{view.dispose();}
});

test('other output spaces retain the linear target and shader conversion',()=>{
  const view=renderPair(T.LinearSRGBColorSpace);
  try{
    const {buffer,blit}=view.draw();
    assert.equal(buffer.texture.type,T.HalfFloatType);
    assert.equal(blit.toneMapped,true);
    assert.match(blit.fragmentShader,/tonemapping_fragment/);
    assert.match(blit.fragmentShader,/colorspace_fragment/);
  }finally{view.dispose();}
});

test('the installed Three renderer reuses first-person world program keys on the overhead color pass',async()=>{
  // The release bundle includes the renderer but omits Three's src tree.
  const bundle=import.meta.resolve('three'),core=new URL('./three.core.js',bundle).href;
  const source=(await readFile(new URL(bundle),'utf8')).replaceAll("'./three.core.js'",JSON.stringify(core));
  const module=Buffer.from(source+'\nexport {WebGLPrograms, WebGLLights};').toString('base64');
  const {WebGLPrograms,WebGLLights}=await import('data:text/javascript;base64,'+module);
  const extensions={has:()=>false},maps={get:()=>null};
  let target=null;
  const renderer={getRenderTarget:()=>target,toneMapping:T.ACESFilmicToneMapping,outputColorSpace:T.SRGBColorSpace,
    state:{buffers:{depth:{getReversed:()=>false}}},shadowMap:{enabled:false,type:T.PCFShadowMap}};
  const programs=WebGLPrograms(renderer,maps,maps,extensions,{precision:'highp',vertexTextures:true},{},{numPlanes:0,numIntersection:0});
  const lights=WebGLLights(extensions);lights.setup([new T.HemisphereLight(),new T.DirectionalLight()]);
  const scene=new T.Scene();scene.fog=new T.FogExp2(0x334455,.01);
  const view=renderPair(),linear=new T.WebGLRenderTarget(12,12),geometry=new T.BoxGeometry();
  try{
    const {buffer}=view.draw();
    for(const material of [new T.MeshStandardMaterial(),new T.MeshBasicMaterial(),new T.MeshLambertMaterial()]){
      const mesh=new T.Mesh(geometry,material);
      const key=t=>{target=t;return programs.getProgramCacheKey(programs.getParameters(material,lights.state,[],scene,mesh));};
      assert.notEqual(key(null),key(linear));
      assert.equal(key(null),key(buffer));
      material.dispose();
    }
  }finally{view.dispose();linear.dispose();geometry.dispose();}
});
