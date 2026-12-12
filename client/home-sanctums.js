// Four static landmarks share the same original sculpture in both renderers.
// The Ancient's usable socket and the fountain's buy volume are drawn separately.
import * as T from 'three';
import {ancientDamagePose} from './ancient-fracture.js';
import {ancientGrit,direClawCrest,dressAncientCourt,dressAncientFace} from './dire-ancient-court.js';
import {CORE_CENTERS,FOUNTAIN_EMITTERS,FOUNTAINS,heightAt,rng,walkableGround} from '../game/map.js';

// A short masonry return joins the clipped corner of the court to the furnace.
// Coordinates run across and into the rejected footprint from cell (267,265).
function direFountainApron(face, at, floor) {
  const cornerX=6848/83-at.x, cornerZ=-6208/83-at.z;
  const point=(across,into,y)=>[
    cornerX+(across+into)*Math.SQRT1_2, y-floor,
    cornerZ+(across-into)*Math.SQRT1_2
  ];
  // Narrow the back course into the round drum and splay the two outside ends.
  function block(left,right,front,back,top,pigment) {
    const outline=[
      [left+.12,front], [right-.075,front], [right,front+.14],
      [right,back-.09], [right-.09,back], [left+.07,back],
      [left,back-.085], [left,front+.19]
    ];
    const rings=[[],[],[],[],[]];
    for(const [x,z] of outline){
      const insetX=x+(.5*(left+right)-x)*.075, insetZ=z+(.5*(front+back)-z)*.09;
      const crown=top+.024*(z-front);
      rings[0].push(point(insetX,z+.01,4.48));
      rings[1].push(point(insetX,insetZ,crown-.20));
      rings[2].push(point(x,z,crown-.17));
      rings[3].push(point(x,z,crown-.09));
      rings[4].push(point(insetX,insetZ,crown));
    }
    const courses=['#4c4851','#3d373e','#574e53','#71666b'];
    for(let i=0;i<outline.length;i++){
      const j=(i+1)%outline.length;
      for(let level=0;level<courses.length;level++){
        const lo=rings[level],hi=rings[level+1],color=courses[level];
        face(lo[i],lo[j],hi[i],color);face(lo[j],hi[j],hi[i],color);
      }
    }
    const cap=rings[4];
    for(let i=1;i<cap.length-1;i++)face(cap[0],cap[i],cap[i+1],pigment);
  }
  block(-1.73,-1.13,.28,1.46,5.43,'#615b63');
  block(-1.105,.04,.055,1.46,5.32,'#5c585e');
  block(.065,1.08,.06,1.46,5.33,'#645e63');
  block(1.105,1.94,.23,1.46,5.44,'#615a60');
  // A cast cramp binds the two centre coping stones across their bed joint.
  const cramp=[[-.21,.62],[-.16,.40],[.05,.47],[.26,.39],[.31,.60],[.05,.55]];
  const metal=cramp.map(([x,z])=>point(x,z,5.349+.024*(z-.06)));
  const hub=point(.05,.505,5.363+.024*.445);
  for(let i=0;i<metal.length;i++)face(metal[i],metal[(i+1)%metal.length],hub,i%2?'#624b43':'#73594c');
  block(-1.65,-.67,1.49,3.05,4.98,'#635b60');
  block(-.645,.62,1.49,3.05,5.03,'#60555a');
  block(.645,1.71,1.49,3.05,5.01,'#696062');
  block(-1.80,-.25,3.08,4.96,5.01,'#5e565a');
  block(-.225,1.20,3.08,4.96,5.04,'#655b5e');
}

export function homeSanctums(reduced=false){
  return buildHomeSanctums(reduced,()=>false).next().value;
}

export function* buildHomeSanctums(reduced,due) {
  const root=new T.Group(),tone=new T.Color(),damage=[];
  root.name='Ancients and fountain shrines';
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const grit=reduced?null:ancientGrit();
  if(grit)material.addEventListener('dispose',()=>grit.dispose());
  material.onBeforeCompile=shader=>{
    shader.uniforms.ancientStoneGrit={value:grit};
    shader.vertexShader='attribute float brilliance;varying float litPart; varying vec3 carvingPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n litPart=brilliance;carvingPoint=position;');
    shader.fragmentShader='uniform sampler2D ancientStoneGrit; varying float litPart; varying vec3 carvingPoint;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      float fault=sin(dot(carvingPoint,vec3(12.1,21.3,8.6))+1.8*sin(carvingPoint.y*6.4+carvingPoint.x*3.2));
      float stoneHeight=0.0;
      if(litPart<-.5){
        vec3 plane=abs(cross(dFdx(carvingPoint),dFdy(carvingPoint)));
        vec2 uv=plane.y>max(plane.x,plane.z)?carvingPoint.xz:(plane.x>plane.z?carvingPoint.zy:carvingPoint.xy);
        uv=mat2(.91,.40,-.40,.91)*uv;
        vec2 flecks=texture2D(ancientStoneGrit,uv*.83).rg;
        vec2 scale=texture2D(ancientStoneGrit,uv*.19+vec2(.3,.7)).rg;
        diffuseColor.rgb *= .75+.33*flecks.r+.20*scale.r;
        stoneHeight=(flecks.g-.5)*.006+(scale.g-.5)*.018;
      }else diffuseColor.rgb *= .965 + .065*fault;
    `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      if(litPart<-.5){
        vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition),r1=cross(dy,normal),r2=cross(normal,dx);
        float det=dot(dx,r1);
        normal=normalize(abs(det)*normal-sign(det)*(r1*dFdx(stoneHeight)+r2*dFdy(stoneHeight)));
      }
    `).replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb*max(0.0,litPart);');
  };

  // Software uses the stock shrine fragment shader, with flat pigment for the court.
  if(reduced)material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float brilliance;varying float litPart; varying vec3 carvingPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n litPart=max(0.0,brilliance);carvingPoint=brilliance<0.0?vec3(0.0):position;');
    shader.fragmentShader='varying float litPart; varying vec3 carvingPoint;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      float fault=sin(dot(carvingPoint,vec3(12.1,21.3,8.6))+1.8*sin(carvingPoint.y*6.4+carvingPoint.x*3.2));
      diffuseColor.rgb *= .965 + .065*fault;
    `).replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb*litPart;');
  };

  for(let team=0;team<2;team++)for(const ancient of [true,false]){
    if(due())yield 'shrines';
    const at=(ancient?CORE_CENTERS:FOUNTAIN_EMITTERS)[team],floor=heightAt(at.x,at.z);
    const xyz=[],colors=[],lights=[],pieces=[],random=rng(1906+team*71+Number(ancient));
    function cutFace(a,b,c,col,light=0,shade=1){face(a,b,c,col,-1,shade);}
    function face(a,b,c,col,light=0,shade=1) {
      tone.set(col).multiplyScalar(shade);
      for(const p of [a,b,c]){xyz.push(...p);colors.push(tone.r,tone.g,tone.b);lights.push(light);}
    }
    // Radial sections can lean inward, splay, then taper. Each section keeps
    // its carved cross-section rather than extruding vertical cylinders.
    function body(turn,rings,n,inks,glows=[],finish=null,breakAt=null) {
      const profiles=rings.map(([offset,y,radial,span,shift=0])=>Array.from({length:n},(_,i)=>{
        const q=i*2*Math.PI/n+.16;
        const r=offset+radial*Math.cos(q),t=shift+span*Math.sin(q);
        return [Math.cos(turn)*r-Math.sin(turn)*t,y,Math.sin(turn)*r+Math.cos(turn)*t];
      }));
      let pieceStart=0;
      for(let j=1;j<profiles.length;j++){
        if(breakAt!==null&&j===breakAt+1)pieceStart=xyz.length/3;
        const prior=profiles[j-1],next=profiles[j],col=inks[Math.min(j-1,inks.length-1)],glow=glows[j-1]||0;
        for(let i=0;i<n;i++){
          const k=(i+1)%n,shade=.92+.08*Math.cos(i*2.7+j*.45);
          if(finish) dressAncientFace(cutFace,prior[i],next[i],prior[k],next[k],i,j,finish,reduced);
          else {face(prior[i],next[i],prior[k],col,glow,shade);face(prior[k],next[i],next[k],col,glow,shade);}
        }
      }
      const ring=profiles.at(-1),last=rings.at(-1);
      const centre=[last[0]*Math.cos(turn)-(last[4]||0)*Math.sin(turn),last[1],last[0]*Math.sin(turn)+(last[4]||0)*Math.cos(turn)];
      for(let i=0;i<n;i++)face(ring[(i+1)%n],centre,ring[i],inks.at(-1),glows.at(-1)||0);
      if(breakAt!==null)pieces.push({rim:profiles[breakAt],angle:turn,spans:[[pieceStart,xyz.length/3]]});
    }
    function tuft(cx,cy,cz,r,ink,tip,n=7,onGround=false){
      // Each lower rim follows its own height samples. This embeds the shrub
      // on a slope even if the coarse terrain crosses a steep terrace here.
      const toPoint=(x,y,z)=>{
        const ground=onGround?heightAt(at.x+x,at.z+z)-floor:cy;
        return [x,ground+y,z];
      };
      const low=[],high=[];
      for(let i=0;i<n;i++){
        const a=(i+.13)*2*Math.PI/n,rr=r*(.85+.22*random()),dx=Math.cos(a)*rr,dz=Math.sin(a)*rr;
        low.push(toPoint(cx+dx, onGround?-.30*r : -.15*r, cz+dz));
        high.push(toPoint(cx+dx*.74, r*(.20+.28*random()),cz+dz*.74));
      }
      const bottom=toPoint(cx,-.48*r,cz),crown=toPoint(cx-r*.08,r*.66,cz+r*.07);
      for(let i=0;i<n;i++){
        const k=(i+1)%n,L=low[i],R=low[k],U=high[i],V=high[k];
        face(bottom,L,R,ink,.16);
        face(L,U,R,ink,.16);face(R,U,V,tip,.12,.87);
        face(U,crown,V,tip,.12,.86+.16*random());
      }
    }
    const dark=team?'#3c363f':'#787960',stone=team?'#514c55':'#b3aa8a',edge=team?'#6d646a':'#dfd2b0';
    const gold=team?'#955f49':'#a88b59',deep=team?'#282b35':'#5f756c';
    const power=team?'#ff823e':ancient?'#a2f3df':'#9cdbf6';
    const light=team?'#ffd09c':'#e6fff2';
    // Sink the bottom course to the actual terrace, even when the surveyed
    // height breaks between the front and the back of the emitter.
    for(let i=0;i<12;i++){
      const footing=(j,upper)=>{
        const a=.16+j*2*Math.PI/12,x=Math.cos(a)*1.98,z=Math.sin(a)*1.98;
        return [x,upper?-.16:Math.min(-.2,heightAt(at.x+x,at.z+z)-floor-.12),z];
      };
      const a=footing(i,false),b=footing(i+1,false),c=footing(i,true),d=footing(i+1,true);
      face(a,c,b,dark);face(b,c,d,dark);
    }
    body(0,[[0,-.18,1.98,1.98],[0,.21,2.04,2.04],[0,.37,1.89,1.89],[0,.54,1.91,1.91],
      [0,.62,1.73,1.73],[0,.86,1.70,1.70],[0,.93,1.83,1.83]],12,[dark,edge,stone,gold,dark,edge],[],team&&ancient?'foot':null);

    if(ancient){
      // Keep the major solid close to the registered two-metre Ancient radius.
      body(0,[[0,.91,1.79,1.79],[0,1.16,1.82,1.82],[0,1.76,1.58,1.58],[0,1.92,1.73,1.73],
        [0,2.04,1.69,1.69],[0,2.25,1.42,1.42]],12,[dark,stone,edge,gold,dark],[],team?'shaft':null);
      for(let i=0;i<(team?6:7);i++){
        const angle=i*2*Math.PI/(team?6:7)+.34,step=i%2?.73:1;
        if(team){
          body(angle,[[1.16,.65,.67,.57],[1.37,1.83,.61,.50],[1.54,2.40,.58,.54],
            [1.42,3.30,.47,.43,.07],[1.57,4.32*step,.49,.42,.15],[1.44,5.60*step,.35,.24,.20],
            [1.19,6.30*step,.22,.13,.33],[.94,6.94*step,.015,.03,.41]],6,
            [deep,stone,dark,deep,stone,dark,edge],[],'claw',2);
          direClawCrest(cutFace,angle,reduced);
          const sparkStart=xyz.length/3;
          body(angle,[[1.56,2.32,.13,.095],[1.73,2.72,.09,.058],[1.69,3.01,.015,.02]],4,['#b94628',power],[.31,.73]);
          pieces.at(-1).spans.push([sparkStart,xyz.length/3]);
        }else{
          body(angle,[[1.09,.74,.63,.51],[1.39,1.74,.43,.44],[1.54,2.45,.44,.40],
            [1.51,3.12,.36,.33],[1.65,3.94*step,.25,.23,.15],[1.43,4.83*step,.17,.17,.29],
            [1.22,5.35*step,.032,.044,.38]],7,[dark,stone,gold,stone,edge,stone],[],null,2);
          const leavesStart=xyz.length/3;
          // The pale flowering canopy rims the arch while leaving the central
          // crystal and the forward-facing socket visible from the court.
          const leaves=['#6a6851','#7e705e','#7f8260'];
          for(let j=0;j<7;j++){
            const r=1.50+(random()-.5)*.43,s=(random()-.5)*1.30,
              ox=Math.cos(angle)*r-Math.sin(angle)*s,oz=Math.sin(angle)*r+Math.cos(angle)*s;
            const h=(3.46+random()*.79)*step;
            tuft(ox,h,oz,.30+random()*.19,leaves[j%3],j%2?'#c399a0':'#c5a2a5');
            for(let b=0;b<3;b++)tuft(ox+(random()-.5)*.42,h+.18+random()*.12,oz+(random()-.5)*.42,
              .105+random()*.07,'#bd909b',b%2?'#efc5c9':'#e7acb6',5);
          }
          pieces.at(-1).spans.push([leavesStart,xyz.length/3]);
        }
      }
      if(team){
        body(.81,[[0,1.78,1.34,1.34],[0,2.25,1.25,1.25],[0,2.58,.84,.84],[0,2.69,.50,.50]],13,
          ['#c3482e','#eb6d32','#ffb361'],[.5,.71,.95]);
        body(-1.5,[[0,2.64,.55,.53],[0,3.20,.42,.42],[.14,4.38,.23,.24],[.24,5.24,.03,.02]],6,[power,'#e85a33','#bd462e'],[.7,.52,.34],null,0);
      }else{
        body(.60,[[0,2.18,.44,.4],[0,3.01,.91,.91],[.09,4.33,.95,.86],
          [.16,5.15,.64,.62],[.22,6.86,.03,.03]],7,['#54aeb3','#67c8c1',power,'#b8eedb'],[.22,.34,.65,.45],null,1);
      }
    }else{
      // The 7.42 overhead shows a blue source in the Radiant garden and a
      // furnace enclosed in black stone on Dire's offset fountain plateau.
      body(0,[[0,.89,1.71,1.71],[0,1.03,1.62,1.62],[0,1.24,1.81,1.81],[0,1.33,1.70,1.70],
        [0,1.17,1.21,1.21],[0,1.13,.18,.18]],16,[stone,edge,gold,dark,power],[0,0,0,0,.52]);
      for(let i=0;i<6;i++){
        const angle=i*Math.PI/3;
        if(team)body(angle,[[1.14,.75,.4,.45],[1.34,1.48,.46,.46],[1.63,2.35,.34,.27],
          [1.49,2.98+(i%2)*.29,.19,.12],[1.31,3.46+(i%2)*.38,.025,.025]],7,[dark,stone,dark,edge]);
        else body(angle,[[1.20,.77,.36,.38],[1.41,1.37,.39,.33],[1.61,1.67,.23,.26],
          [1.48,1.92,.15,.15],[1.26,2.02,.034,.055]],7,[dark,gold,edge,stone]);
      }
      if(team){
        for(let i=0;i<5;i++)body(i*1.257,[[.63,1.14,.27,.26],[.67,1.57,.22,.20],[.39,2.14,.16,.12],
          [.49,2.74+(i%3)*.27,.026,.018]],5,['#d55427',power,'#ffc172'],[.76,.64,.53]);
      }else{
        // Three worn bronze rails cradle a luminous spring above the bowl.
        for(let i=0;i<3;i++)body(i*2.094,[[.88,1.15,.15,.17],[1.02,1.64,.15,.13],
          [.86,2.28,.125,.11],[.49,2.77,.065,.07],[.16,2.84,.043,.045]],6,[gold,edge,gold,'#c4a879']);
        body(.3,[[0,1.24,.13,.13],[0,1.55,.27,.27],[.045,1.98,.21,.21],[0,2.14,.48,.48],
          [0,2.42,.58,.58],[0,2.71,.46,.46],[0,2.89,.15,.15]],10,['#4c87ac','#62b5d8','#8bcbeb',power,'#bddff0',light],[.42,.61,.40,.57,.58,.53]);
      }
    }
    if(!ancient){
      // Work into the existing steep, non-walkable backdrop of the spring.
      // The ring faces the buying court and stays open towards the spawn pads.
      const sx=FOUNTAINS[team].x-at.x,sz=FOUNTAINS[team].z-at.z,approach=Math.atan2(sz,sx);
      for(let k=0;k<190;k++){
        const ang=approach+Math.PI+(random()-.5)*Math.PI*1.31,dist=3.2+random()*9.4;
        const x=Math.cos(ang)*dist,z=Math.sin(ang)*dist,wx=at.x+x,wz=at.z+z;
        if(walkableGround(wx,wz) || Math.hypot(heightAt(wx+.45,wz)-heightAt(wx-.45,wz),heightAt(wx,wz+.45)-heightAt(wx,wz-.45))>1.12)continue;
        const y=heightAt(wx,wz)-floor,r=(team?.27:.37)+random()*.69;
        if(team){
          const rock=['#4b4850','#635963','#514a50'][k%3];
          tuft(x,y+.04,z,r,deep,rock,6,true);
          if(k%4===0)for(let i=0;i<5;i++)tuft(x+(random()-.5)*.57,y+.13+random()*.08,z+(random()-.5)*.57,
            .14+random()*.16,'#5a3b3d',i%2?'#874d46':'#9a584e',5,true);
        }else{
          const foliage=['#617851','#78905a','#606e48','#7c8056'];
          for(let i=0;i<4;i++)tuft(x+(random()-.5)*r*1.4,y+.11+random()*.16,z+(random()-.5)*r*1.4,
            r*(.46+random()*.42),'#4a5941',foliage[(i+k)%4],7,true);
          if(k%5===0)for(let i=0;i<7;i++)tuft(x+(random()-.5)*r,y+.30+random()*.2,z+(random()-.5)*r,
            .18+random()*.15,'#9c797e',i%2?'#d4a5af':'#e9c5c3',5,true);
        }
      }
    }
    if(team&&!ancient)direFountainApron(cutFace,at,floor);
    if(team&&ancient)dressAncientCourt(cutFace,at,floor,reduced);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geo.setAttribute('brilliance',new T.Float32BufferAttribute(lights,1));geo.computeVertexNormals();geo.computeBoundingSphere();
    const mesh=new T.Mesh(geo,material);mesh.name=(team?'Dire ':'Radiant ')+(ancient?'Ancient':'fountain');
    mesh.position.set(at.x,floor,at.z);root.add(mesh);
    if(ancient)damage[team]=ancientDamagePose(mesh,pieces,team);
  }
  root.updateAncients=(sockets,now,reduced)=>{
    for(let team=0;team<damage.length;team++){
      const socket=sockets?.find(s=>s.team===team);
      damage[team].update(socket,now,reduced);
    }
  };
  root.disposeAncients=()=>{for(const pose of damage)pose.dispose();};
  return root;
}
