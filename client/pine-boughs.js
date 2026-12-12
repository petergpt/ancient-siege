// Paint the existing opaque pine surfaces. The two panels are an underside
// branch whorl and its hanging outer sprays. The original colour, depth and
// lighting paths remain available while the optional pigment sheet is absent.
export function pineMaterial(base,paint,ready){
  const material=base.clone();
  material.customProgramCacheKey=()=>'tiered-pine-boughs-'+base.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    base.onBeforeCompile.call(this,shader,renderer);
    shader.uniforms.pineRubbing=paint;shader.uniforms.pineReady=ready;
    shader.vertexShader='varying vec3 pinePoint;varying vec3 pineFace;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      pinePoint=position;
      float crownPhase=fract(sin(dot(instanceMatrix[3].xz,vec2(.171,.484)))*423.71);
      // Thin dead spurs share the original forest cone batch.
      pineFace=vec3(normal.y,crownPhase,step(1.75,length(instanceMatrix[0].xyz)));
    `);
    shader.fragmentShader='uniform sampler2D pineRubbing;uniform float pineReady;varying vec3 pinePoint;varying vec3 pineFace;\n'+shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      float beneath=1.-smoothstep(-.45,.05,pineFace.x);
      vec3 needlePigment=vec3(0.);
      if(pineReady>.5 && pineFace.z>.5){
        // Project underside wood around its actual crown centre. Angular
        // coordinates wrap the outer face from tip to skirt without UV seams.
        float a=6.2831853*pineFace.y;
        mat2 turn=mat2(cos(a),-sin(a),sin(a),cos(a));
        vec2 capUV=clamp(.5+turn*pinePoint.xz,vec2(.004),vec2(.996));
        float u=fract(atan(pinePoint.z,pinePoint.x)*.31830989+.5+pineFace.y);
        vec2 coatUV=vec2(.503+.494*u,clamp(pinePoint.y+.5,.003,.997));
        vec2 uv=mix(coatUV,vec2(.002+.496*capUV.x,capUV.y),step(.5,beneath));
        vec3 ink=texture2D(pineRubbing,uv).rgb;
        vec3 dye=clamp(diffuseColor.rgb/vec3(.079,.172,.10),vec3(.57),vec3(1.7));
        needlePigment=ink*ink*dye;
        diffuseColor.rgb=needlePigment*mix(1.47,1.18,beneath);
      }
    `).replace('#include <opaque_fragment>',`
      #if NUM_HEMI_LIGHTS > 0
      // Small amounts of overhead light transmit through a needle cluster.
      // The deep interior stays shaded and follows the actual day/night sky.
      outgoingLight+=hemisphereLights[0].skyColor*needlePigment*beneath*.16;
      #endif
      #include <opaque_fragment>
    `);
  };
  return material;
}
