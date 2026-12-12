// Keep the source pixel on the GPU. The only value the owner presentation reads
// is whether this draw changed that pixel and the final picture kept its color.
import * as T from 'three';

function oneTexel(type) {
  const texture = new T.FramebufferTexture(1, 1);
  texture.type = type;
  return texture;
}

export function finishColorProgram() {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
  const uniforms = {
    beforeMetal: {value:null}, afterMetal: {value:null},
    finalColor: {value:null},
    overhead: {value:false}, toneMappingExposure: {value:1}
  };
  const material = new T.RawShaderMaterial({
    glslVersion:T.GLSL3, uniforms, colorWrite:false, depthWrite:false, depthFunc:T.EqualDepth,
    blending:T.NoBlending, toneMapped:false,
    vertexShader:'in vec3 position; void main() { gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader:`
      precision highp float;
      precision highp sampler2D;
      uniform sampler2D beforeMetal, afterMetal, finalColor;
      uniform bool overhead;
      out vec4 proof;
      #include <tonemapping_pars_fragment>
      #include <colorspace_pars_fragment>
      vec3 screenColor(sampler2D image) {
        vec4 color = texelFetch(image, ivec2(0), 0);
        if (overhead) color = sRGBTransferOETF(vec4(ACESFilmicToneMapping(color.rgb), 1.));
        return clamp(color.rgb, 0., 1.);
      }
      float difference(vec3 a, vec3 b) {
        vec3 d = abs(a-b);
        return max(max(d.r,d.g),d.b);
      }
      void main() {
        vec3 metal = screenColor(afterMetal);
        vec3 shown = texelFetch(finalColor, ivec2(0), 0).rgb;
        if (difference(screenColor(beforeMetal),metal) < 16./255. ||
            difference(metal,shown) > 3./255.) discard;
        proof = vec4(1.);
      }`
  });
  const quad = new T.Mesh(geometry, material);
  quad.frustumCulled = false;
  return quad;
}

export function createFinishColorWitness(renderer) {
  const gl = renderer.getContext();
  const size = new T.Vector2(), position = new T.Vector2();
  const pixel = new T.Vector4(), previousScissor = new T.Vector4();
  const quad = finishColorProgram(), scene = new T.Scene();
  const {geometry,material} = quad, {uniforms} = material;
  uniforms.finalColor.value = oneTexel(T.UnsignedByteType);
  quad.onBeforeRender = () => renderer.state.scissor(pixel);
  scene.add(quad);
  let stage = 'idle', target = null, query = null;

  function reset() {
    stage = 'idle';
    target = null;
  }
  function before(x, y, camera) {
    reset();
    renderer.getDrawingBufferSize(size);
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= size.x ||
        y < 0 || y >= size.y || gl.isContextLost()) return false;
    target = renderer.getRenderTarget();
    const overhead = camera?.name === 'Local overhead camera';
    if (overhead !== Boolean(target)) return false;
    // The display target already contains screen bytes. Only the linear
    // fallback needs the same ACES/sRGB conversion as its final blit.
    const display = overhead && target.isXRRenderTarget === true &&
        target.texture.colorSpace === T.SRGBColorSpace && target.texture.internalFormat === 'RGBA8' &&
        target.texture.type === T.UnsignedByteType && target.depthTexture?.name === 'Local overhead submitted depth';
    if (overhead && (target.width !== size.x || target.height !== size.y || target.samples ||
        target.texture.format !== T.RGBAFormat || (!display && target.texture.colorSpace !== T.NoColorSpace) ||
        ![T.HalfFloatType,T.UnsignedByteType].includes(target.texture.type) ||
        renderer.outputColorSpace !== T.SRGBColorSpace || renderer.toneMapping !== T.ACESFilmicToneMapping)) return false;

    const type = target?.texture.type ?? T.UnsignedByteType;
    if (uniforms.beforeMetal.value?.type !== type) {
      for (const sampler of [uniforms.beforeMetal, uniforms.afterMetal]) {
        sampler.value?.dispose();
        sampler.value = oneTexel(type);
      }
    }
    uniforms.overhead.value = overhead && !display;
    uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    position.set(x,y);
    pixel.set(x,y,1,1);
    renderer.copyFramebufferToTexture(uniforms.beforeMetal.value, position);
    stage = 'before';
    return true;
  }
  function after() {
    if (stage !== 'before' || renderer.getRenderTarget() !== target) { reset(); return false; }
    renderer.copyFramebufferToTexture(uniforms.afterMetal.value, position);
    stage = 'after';
    return true;
  }
  function finish(camera, hasHeld) {
    // The real world and equipment draws have finished in the display buffer.
    if (stage !== 'after' || renderer.getRenderTarget() || gl.isContextLost() ||
        gl.drawingBufferWidth !== size.x || gl.drawingBufferHeight !== size.y) { reset(); return false; }
    query ??= gl.createQuery();
    if (!query) { reset(); return false; }
    renderer.copyFramebufferToTexture(uniforms.finalColor.value, position);
    material.depthTest = hasHeld;
    const scissorTest = renderer.getScissorTest(), autoClear = renderer.autoClear;
    renderer.getScissor(previousScissor);
    renderer.autoClear = false;
    let began = false;
    try {
      renderer.setScissorTest(true);
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, query);
      began = true;
      renderer.render(scene, camera);
      stage = 'queried';
    } finally {
      if (began) gl.endQuery(gl.ANY_SAMPLES_PASSED);
      renderer.setScissor(previousScissor);
      renderer.setScissorTest(scissorTest);
      renderer.autoClear = autoClear;
    }
    return true;
  }
  function passed() {
    if (stage !== 'queried') return false;
    reset();
    if (gl.isContextLost() || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return false;
    const result = gl.getQueryParameter(query, gl.QUERY_RESULT);
    return result === true || result === 1;
  }
  function dispose() {
    reset();
    if (query && !gl.isContextLost()) gl.deleteQuery(query);
    query = null;
    geometry.dispose();
    material.dispose();
    for (const sampler of [uniforms.beforeMetal, uniforms.afterMetal, uniforms.finalColor]) sampler.value?.dispose();
  }
  // A failed optional proof cannot prevent the ordinary coin, fall or HUD draw.
  let disabled = false;
  function optional(stageCall) {
    return (...args) => {
      if (disabled) return false;
      try { return stageCall(...args); }
      catch { reset(); disabled = true; return false; }
    };
  }
  return {before:optional(before), after:optional(after), finish:optional(finish), passed:optional(passed), reset, dispose};
}
