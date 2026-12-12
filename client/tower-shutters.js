// Two opposed segmented collars retract into a tower's crown and foot.
// Animated instance transforms keep the whole battlefield in one draw.
import * as T from 'three';
import {BUILDINGS,heightAt} from '../game/map.js';
import {createOuterShieldArt} from './outer-shield-art.js';
import {towerFoundations} from './tower-foundations.js';

const sectors=6;
const seconds=.32;
const closed=new T.Color('#88d8dd'),open=new T.Color('#ffc674'),struck=new T.Color('#fff4ca');

function advanceFraction(current,target,dt){
  return current+Math.sign(target-current)*Math.min(Math.abs(target-current),dt/seconds);
}
function ease(fraction){
  return fraction*fraction*(3-2*fraction);
}

function panel(){
  // A shallow curved armour panel with a cut-out centre and broad lip.
  const xyz=[],indices=[],panelUV=[];
  function strip(u0,u1,v0,v1){
    const first=xyz.length/3;
    for(const v of [v0,v1])for(let i=0;i<=3;i++){
      const a=(u0+(u1-u0)*i/3-.5)*Math.PI*2/sectors*.98;
      xyz.push(Math.sin(a),v,Math.cos(a));panelUV.push(u0+(u1-u0)*i/3,v);
    }
    for(let i=0;i<3;i++){
      const a=first+i;indices.push(a,a+1,a+4,a+1,a+5,a+4);
    }
  }
  strip(0,1,0,.13);strip(0,1,.9,1);strip(.04,.1,.13,.9);strip(.9,.96,.13,.9);
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));geometry.setAttribute('shieldCourse',new T.Float32BufferAttribute(panelUV,2));geometry.setIndex(indices);return geometry;
}

export function towerShutters(root,projectShadows){
  const towers=BUILDINGS.filter(b=>b.type==='tower').map(b=>({...b,floor:heightAt(b.x,b.z),fraction:0,alive:true}));
  const geometry=panel(),material=new T.MeshBasicMaterial({side:T.DoubleSide,fog:true});
  // Cast metal surrounds the same cyan energy channel at every tier. Only
  // colour changes with distance. The openings and moving edges stay physical.
  const finish=new Float32Array(towers.length*2*sectors);
  for(let i=0;i<towers.length;i++){
    const b=towers[i];
    finish.fill(b.team?-1:1,i*2*sectors,(i+1)*2*sectors);
  }
  geometry.setAttribute('rampFinish',new T.InstancedBufferAttribute(finish,1));
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float rampFinish; attribute vec2 shieldCourse; varying vec4 shieldInlay; varying vec2 shieldFace;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`#include <project_vertex>
      shieldInlay=vec4(shieldCourse,rampFinish,smoothstep(1.18,1.66,length(instanceMatrix[1].xyz)));
      vec3 radial=mat3(instanceMatrix)*vec3(position.x,0.,position.z);
      shieldFace=vec2(-mvPosition.z,dot(radial.xz,vec2(-.475,-.394)));`);
    shader.fragmentShader='varying vec4 shieldInlay; varying vec2 shieldFace;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      vec2 q=shieldInlay.xy, aa=clamp(fwidth(q),vec2(.001),vec2(.10));
      float side=min(q.x,1.-q.x), end=min(q.y,1.-q.y);
      float hoop=step(end,mix(.13,.10,step(.5,q.y)));
      float band=end*mix(7.6923,10.,step(.5,q.y));
      float face=mix((side-.04)/.06,band,hoop);
      float edge=abs(face-.5);
      float bevel=1.-smoothstep(.28,.49,edge);
      float lit=.72+.28*shieldFace.y;
      vec3 brass=shieldInlay.z>0.?vec3(.52,.292,.084):vec3(.42,.157,.061);
      vec3 plate=shieldInlay.z>0.?vec3(.023,.060,.071):vec3(.064,.039,.051);
      // A rolled lip, two punched pins and an enamel diamond. The two
      // housings remain distinguishable even when lit from behind.
      float edgeWidth=mix(aa.x/.06,aa.y*9.,hoop);
      float stud=1.-smoothstep(.013,.023+aa.x,abs(side-.085)+abs(face-.5)*.063);
      float facet=abs(q.x-.5)+abs(face-.5)*.175;
      float bezel=1.-smoothstep(.069,.085+aa.x,facet);
      float gem=1.-smoothstep(.026,.049+aa.x,facet);
      float fillet=smoothstep(.17,.33,edge)*(1.-smoothstep(.36,.49,edge));
      float trim=max(fillet,hoop*max(stud,bezel));
      vec3 metal=mix(plate,brass,trim)*lit*(.38+.85*bevel+.43*face);
      float wire=1.-smoothstep(.068,.15+min(.24,edgeWidth)*.65,edge);
      wire=mix(wire,gem,hoop*bezel);
      wire*=1.-hoop*stud;
      vec3 current=diffuseColor.rgb*vec3(.72,1.14,1.28);
      vec3 lock=mix(metal,current,max(wire*.79,gem*hoop));
      // At distance the two luminous strokes resolve into a single line.
      // Opening and damage still use the authoritative amber and white cues.
      float rangeFade=max(smoothstep(13.,30.,shieldFace.x),smoothstep(.32,.85,edgeWidth));
      lock=mix(lock,current*.49,rangeFade);
      diffuseColor.rgb=mix(diffuseColor.rgb,lock,shieldInlay.w*(1.-smoothstep(.26,.52,diffuseColor.r)));`);
  };
  const mesh=new T.InstancedMesh(geometry,material,towers.length*2*sectors);
  mesh.name='Tower shield shutters';mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);root.add(mesh);
  const crest=createOuterShieldArt(root,towers);
  const foundations=towerFoundations(root,towers);
  const pose=new T.Object3D(),tint=new T.Color(),gone=new T.Matrix4().makeScale(0,0,0);
  let lastTime=null,lastRows=null,lastReduced=false;
  return {update(time,rows,reducedMotion=false){
    const reset=lastTime===null || time<lastTime || time-lastTime>1;
    const dt=reset?seconds:Math.min(seconds,Math.max(0,time-lastTime));
    const received=lastRows!==rows;
    if(!received && !reset && dt===0 && reducedMotion===lastReduced)return;
    lastRows=rows;lastTime=time;lastReduced=reducedMotion;
    let dirty=false,lifeChanged=false;
    for(let i=0;i<towers.length;i++){
      const tower=towers[i];
      if(received){
        const row=rows?.find(b=>b.id===tower.id);
        const alive=(row?.hp??1)>0;
        if(tower.alive!==alive)lifeChanged=true;
        tower.open=Boolean(row?.shieldOpen);tower.alive=alive;
        tower.crestVisible=typeof row?.shieldOpen==='boolean' && Number.isFinite(row.hp) && row.hp>0;
        if(!reset && row && Number.isFinite(tower.hp) && row.hp<tower.hp)tower.strike=time;
        tower.hp=row?.hp;
      }
      const target=tower.open?1:0;
      tower.fraction=reset||reducedMotion?target:advanceFraction(tower.fraction,target,dt);
      const u=ease(tower.fraction);
      if(tower.tier===1){
        // A newly observed tower starts at its received setting. Both mechanisms
        // then follow the same clock. Reduced motion seats the crest immediately.
        const previous=tower.crestFraction;
        let fraction=null;
        if(tower.crestVisible){
          fraction=previous==null || reset || reducedMotion?target:advanceFraction(previous,target,dt);
        }
        if(fraction!==previous){
          crest.pose(i,fraction===null?0:ease(fraction),fraction!==null);
          tower.crestFraction=fraction;
        }
      }
      const flash=tower.strike!=null && !reset?Math.max(0,1-(time-tower.strike)/.2):0;
      if(reset)tower.strike=null;
      if(tower.lastU===u && tower.lastAlive===tower.alive && tower.lastFlash===flash)continue;
      tower.lastU=u;tower.lastAlive=tower.alive;tower.lastFlash=flash;dirty=true;
      tint.copy(closed).lerp(open,u).lerp(struck,flash);
      const panelHeight=1.67*(1-u*.83);
      for(let side=0;side<2;side++)for(let sector=0;sector<sectors;sector++){
        const index=(i*2+side)*sectors+sector;
        const y=tower.floor+(side?3.95-panelHeight:.53);
        pose.position.set(tower.x,y,tower.z);pose.rotation.y=sector*2*Math.PI/sectors;
        pose.scale.set(1.62,panelHeight,1.62);pose.updateMatrix();
        mesh.setMatrixAt(index,tower.alive?pose.matrix:gone);mesh.setColorAt(index,tint);
      }
    }
    if(lifeChanged){
      foundations.update();
      projectShadows?.(towers);
    }
    if(dirty){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;}
  },dispose(){foundations.dispose();crest.dispose();mesh.removeFromParent();mesh.dispose();geometry.dispose();material.dispose();}};
}
