// Four source-registered base passages share one translucent field draw.
import * as T from 'three';
import {DEFENDER_GATES,heightAt} from '../game/map.js';

export function defenderFields(root){
  const positions=[],tex=[],sides=[],indices=[];
  for(const gate of DEFENDER_GATES){
    const p=gate.middle,n=positions.length/3,ground=heightAt(p.x,p.z);
    for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]){
      const d=(u-.5)*gate.width;
      positions.push(p.x+(gate.alongX?d:0),ground+.06+v*2.6,p.z+(gate.alongX?0:d));
      tex.push(u,v);sides.push(gate.team);
    }
    indices.push(n,n+1,n+2,n+2,n+1,n+3);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
  geometry.setAttribute('faction',new T.Float32BufferAttribute(sides,1));geometry.setIndex(indices);
  const material=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,
    uniforms:{time:{value:0},observer:{value:-1}},
    vertexShader:'attribute float faction;varying float team;varying vec2 local;void main(){team=faction;local=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float time,observer;varying float team;varying vec2 local;
    void main(){
      float locked=step(.5,abs(observer-team))*step(-.5,observer);
      vec3 col=mix(vec3(.20,.80,.63),vec3(.95,.51,.22),team);
      float edge=1.-smoothstep(.008,.041,min(local.x,1.-local.x));
      float band=1.-smoothstep(.012,.075,abs(fract(local.y*6.-time*.43)-.5));
      float hatching=1.-smoothstep(.018,.058,abs(fract(local.x*8.+local.y*4.)-.5));
      gl_FragColor=vec4(col,.041+edge*.49+band*.13+locked*(.065+hatching*.20));
      #include <colorspace_fragment>
    }`});
  const mesh=new T.Mesh(geometry,material);mesh.name='Defender gate fields';root.add(mesh);
  return {update(time,team){material.uniforms.time.value=time;material.uniforms.observer.value=team??-1;},
    dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();}};
}
