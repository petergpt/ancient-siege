import {Vector3,Vector4} from 'three'

// Thin only foreground crowns in a small circle around the local hero.
// The same projection works while panning, on either renderer and at any
// pixel ratio. Leave physical sight, terrain, trunks and other players alone.
export function createCanopyWindow(...materials){
  const focus={value:new Vector4(0,0,0,0)},point=new Vector3(),limit=new Vector3()
  for(const material of new Set(materials)){
    const previous=material.onBeforeCompile,key=material.customProgramCacheKey()
    material.customProgramCacheKey=()=>key+'/overhead-crown'
    material.onBeforeCompile=function(shader,renderer){
      previous.call(this,shader,renderer)
      shader.uniforms.crownFocus=focus
      shader.fragmentShader='uniform vec4 crownFocus;\n'+shader.fragmentShader.replace(/void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/,start=>start+`
        if(crownFocus.z>0. && gl_FragCoord.z<crownFocus.w){
          float r=distance(gl_FragCoord.xy,crownFocus.xy)/crownFocus.z;
          // Fixed screen-space stipple softens the edge without blending
          // or letting discarded leaves write a false foreground depth.
          float grain=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
          if(r<.62 || smoothstep(.62,1.,r)<grain)discard;
        }
      `)
    }
  }
  return function frame(camera,owner,width,height){
    focus.value.z=0
    if(!owner)return
    point.set(owner.x,owner.y+.94,owner.z).applyMatrix4(camera.matrixWorldInverse)
    if(!(point.z<0))return
    const scale=height*.5*camera.projectionMatrix.elements[5]/-point.z
    // Only cut leaves in front of the hero, never the backdrop.
    limit.copy(point)
    limit.z+=.45
    limit.applyMatrix4(camera.projectionMatrix)
    point.applyMatrix4(camera.projectionMatrix)
    focus.value.set((point.x+1)*width*.5,(point.y+1)*height*.5,2.15*scale,(limit.z+1)*.5)
  }
}
