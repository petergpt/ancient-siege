// Only the showcase and the roster use this finish. Clone the shared field
// materials once per stage so changing sides never changes a live match.
export function portraitLight() {
  const finishes=new Map()
  const warm={value:0}
  function finish(original) {
    if(!original.isMeshLambertMaterial&&!original.isMeshStandardMaterial)return original
    if(finishes.has(original))return finishes.get(original)
    const m=original.clone()
    m.onBeforeCompile=shader=>{
      shader.uniforms.emberSide=warm
      shader.fragmentShader='uniform float emberSide;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        // Warm light on the sunward edges, a cool reflection on the cape.
        vec3 eye=normalize(vViewPosition);
        float edge=pow(1.0-clamp(dot(eye,normal),0.0,1.0),3.0);
        float sun=smoothstep(-0.55,0.8,dot(normal,normalize(vec3(-1.,0.7,0.))));
        vec3 bounce=mix(vec3(0.035,0.52,0.50),vec3(0.8,0.14,0.045),emberSide);
        outgoingLight=outgoingLight*vec3(0.95,1.0,1.04)+
          edge*mix(bounce,vec3(1.35,0.82,0.32),sun)*0.82;
        #include <opaque_fragment>
      `)
    }
    finishes.set(original,m)
    return m
  }
  return {
    dress(group,team) {
      warm.value=team
      group.traverse(o=>{
        if(o.isMesh)o.material=Array.isArray(o.material)?o.material.map(finish):finish(o.material)
      })
    },
    dispose(){for(const m of finishes.values())m.dispose();finishes.clear()}
  }
}
