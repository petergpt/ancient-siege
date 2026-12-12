// Two 7.42 Roshan enclosures and the four stair mouths at the rune forks.
// Coordinates of the stairs are projected from the pinned Oldgrowth capture.
// The registered terrain, blocked rock cells and objective entities own gameplay.
import * as T from 'three';
import {heightAt, LANDMARKS, OBSTACLES, rng} from '../game/map.js';
import {northRuneSite,northRuneStone} from './north-river-water.js';
import {fieldAperture} from './field-views.js';

const TAU = Math.PI * 2;
const slate = ['#393f4c', '#55546a', '#4f5663', '#494855'];
const chalk = ['#c9c9c1', '#b3adbe', '#b9b4cf', '#b7c3bd'];
const forkStairs = [
  { x:-21.12, z:-31.37, radiant:false, width:4.1 },
  { x:-38.24, z:-10.82, radiant:true, width:4.3 },
  { x:29.58, z:16.47, radiant:false, width:4.2 },
  { x:16.93, z:35.60, radiant:true, width:4.45 }
];

export function pitStoneTone(o) {
  return (o.id.startsWith('pit-top-') ? slate : chalk)[o.index % 4];
}

export function riverBasins(low=false) {
  const root = new T.Group(), color = new T.Color(), random = rng(7421942);
  root.name = 'Roshan enclosures and rune forks';
  const material = new T.MeshLambertMaterial({vertexColors:true, side:T.DoubleSide, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1});
  // Red stores stone albedo, green/blue store the scanned surface normals.
  // The neutral texel covers a slow transfer and a failed optional download.
  const neutral=new T.DataTexture(new Uint8Array([150,128,128,255]),1,1);
  neutral.needsUpdate=true;
  const stoneMap={value:neutral};
  root.userData.bankMineral=stoneMap;
  let retired=false;
  new T.TextureLoader().load(new URL('../assets/materials/river-slate.webp',import.meta.url).href,texture=>{
    if(retired){texture.dispose();return}
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.anisotropy=2;
    stoneMap.value=texture;
  },undefined,()=>{});
  material.addEventListener('dispose',()=>{
    retired=true;
    if(stoneMap.value!==neutral)stoneMap.value.dispose();
    neutral.dispose();
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.basinMineral=stoneMap;
    shader.vertexShader = 'varying vec3 basinPoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n basinPoint=position;');
    shader.fragmentShader = 'varying vec3 basinPoint;uniform sampler2D basinMineral;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `
      #include <color_fragment>
      vec3 n=normalize(cross(dFdx(basinPoint),dFdy(basinPoint)));
      vec3 an=abs(n);
      vec2 uv=an.y>.69?basinPoint.xz:vec2(an.x>an.z?basinPoint.z:basinPoint.x,basinPoint.y);
      vec2 uvRock=mat2(.91,.416,-.416,.91)*uv*.52;
      vec3 grain=texture2D(basinMineral,uvRock).rgb;
      float relief=dot((grain.gb-.5)*2.,vec2(-.37,.61));
      diffuseColor.rgb*=clamp(.59+grain.r*.76+relief*.41,.42,1.72);
    `);
  };

  function patch(name, draw, finish=material, pond=false) {
    const xyz = [], shades = [], water=[];
    function triangle(a,b,c,tint,light=1) {
      color.set(tint).multiplyScalar(light);
      for (const p of [a,b,c]) {
        xyz.push(...p);
        shades.push(color.r,color.g,color.b);
        if(pond)water.push(0);
      }
    }
    function gradient(a,b,c,paint){
      [a,b,c].forEach((p,i)=>{
        color.set(paint[i]);xyz.push(...p);shades.push(color.r,color.g,color.b);water.push(1);
      });
    }
    draw(triangle,gradient);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(shades,3));
    if(pond)geo.setAttribute('pondSurface',new T.Uint8BufferAttribute(water,1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new T.Mesh(geo,finish);
    mesh.name = name;
    root.add(mesh);
  }

  if (northRuneSite) patch('Northern rune cutwater', triangle => {
    northRuneStone(triangle, heightAt(northRuneSite.x, northRuneSite.z), low);
  });

  // The basin and floating leaves identify the site even when empty.
  // fieldSignal() alone supplies the pink collectible blossom.
  const waterFinish=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  waterFinish.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float pondSurface; varying float waterWeight; varying vec3 poolPoint;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwaterWeight=pondSurface;poolPoint=position;');
    shader.fragmentShader='varying float waterWeight; varying vec3 poolPoint;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float phase=poolPoint.x*7.4+poolPoint.z*2.8+1.4*sin(poolPoint.z*2.7);
        float detail=1.-smoothstep(.35,1.25,fwidth(phase));
        float tilting=.52*sin(phase)+.28*sin(poolPoint.z*4.3-poolPoint.x*2.1);
        vec3 eyeDir=normalize(cameraPosition-poolPoint);
        float reflected=.05+.28*pow(1.-clamp(eyeDir.y+.10*tilting*detail,0.,1.),2.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.31,.42,.41),reflected*waterWeight);
        diffuseColor.rgb+=waterWeight*detail*vec3(.013,.020,.015)*tilting;
      `);
  };
  material.addEventListener('dispose',()=>waterFinish.dispose());
  for(const site of LANDMARKS.filter(s=>s.kind==='lotus')){
    const floor=heightAt(site.x,site.z);
    const point=(angle,radius,lift)=>[site.x+Math.cos(angle)*radius,floor+lift,site.z+Math.sin(angle)*radius];
    const turn=TAU/12,north=site.side==='top';
    patch(site.name+' carved bank', triangle=>{
      const chalk=north?['#859294','#8e929a','#7f8e95']:['#b3ac97','#c2b7a0','#ada78d'];
      for(let i=0;i<12;i++){
        const centre=(i+.5)*turn+.14,left=centre-turn*.487,right=centre+turn*.487;

        const corners=[point(left,2.29,.155),point(left,2.68,.082),point(centre-.19,2.75,.074),
          point(centre+.19,2.73,.074),point(right,2.68,.082),point(right,2.29,.155)];
        const spine=point(centre,2.43,.177),tip=point(centre,2.08,.143);
        const stone=chalk[i%chalk.length];
        for(let j=0;j<5;j++){
          const a=corners[j],b=corners[j+1];
          triangle(a,spine,b,stone,j===1?.92:1);
          const loA=[a[0],floor+.012,a[2]],loB=[b[0],floor+.012,b[2]];
          triangle(a,b,loB,'#737a6f');triangle(a,loB,loA,'#6b736a');
        }
        triangle(corners[0],tip,spine,stone,.90);
        triangle(spine,tip,corners[5],stone,1.06);
        const shoulder=point(centre,2.04,.112);
        triangle(corners[0],shoulder,tip,'#567466');
        triangle(tip,shoulder,corners[5],'#637d6c');
        // Worn jade veins slope into the cutwater; no raised curb at the path.
        for(const sign of [-1,1]){
          triangle(point(centre+sign*.026,2.22,.158),point(centre+sign*.136,2.48,.173),
            point(centre+sign*.154,2.51,.169),north?'#586e76':'#777f6f');
        }
      }
    });
    patch(site.name+' lotus water', (triangle,gradient)=>{
      const waterTint=north?['#3f6064','#405f64','#4a696f']:['#3f6f67','#416e64','#50786b'];
      const origin=[site.x,floor+.132,site.z];
      for(let i=0;i<24;i++){
        const a=i*TAU/24+.14,b=(i+1)*TAU/24+.14;
        const l=point(a,1.66,.132),r=point(b,1.66,.132),ll=point(a,2.48,.132),rr=point(b,2.48,.132);
        const near=waterTint[Math.floor(i/4)%3],next=waterTint[Math.floor(((i+1)%24)/4)%3];
        const shore=north?'#788e8a':'#809b83';
        gradient(origin,l,r,[north?'#324e53':'#33594e',near,next]);
        gradient(l,ll,r,[near,shore,next]);gradient(ll,rr,r,[shore,shore,next]);
      }
      // Shallow nested wake arcs and notched pads give the low-angle water
      // a scale without introducing another pink or gold pickup shape.
      for(const [u,w,radius,angle] of [[-1.15,-.71,.48,.42],[-.58,-1.37,.32,1.5],[-1.57,-.10,.23,-.35],
          [1.3,.51,.43,-1.95],[.91,1.38,.35,-1.2],[1.69,-.02,.24,-.68]]){
        const at=(phi,r,h)=>[site.x+u+Math.cos(phi)*r,floor+h,site.z+w+Math.sin(phi)*r*.89];
        for(let i=0;i<9;i++){
          const a=angle+.19+i*(TAU-.5)/9,b=angle+.19+(i+1)*(TAU-.5)/9;
          const center=at(angle+1,.035,.139),l=at(a,radius,.15),r=at(b,radius,.15);
          triangle(center,l,r,(i===1||i===5)?'#789477':i<5?'#688b6c':'#52795f');
          if(i===1||i===5)triangle(center,r,at(b+.035,radius*.78,.152),'#8ca480');
        }
        for(let i=0;i<6;i++){
          const a=angle+1+i*.37,b=a+.37;
          triangle(at(a,radius+.056,.134),at(b,radius+.071,.134),at(a,radius+.083,.134),'#82a79a');
        }
      }
    },waterFinish,true);
  }

  // Reface each polygon chord with an inclined parting plane and a broad cut
  // face. The material follows the cover wall up to its registered upper rim.
  function dressedFace(o, face, north, triangle) {
    const a=face*TAU/24-o.yaw,b=a+TAU/24;
    function stone(u,h) {
      const r=o.r*1.0001;
      return [o.x+r*((1-u)*Math.cos(a)+u*Math.cos(b)),o.y+o.h*h,
        o.z+r*((1-u)*Math.sin(a)+u*Math.sin(b))];
    }
    const row=t=>.46+.26*Math.sin(t*1.26+o.index*2.4)+.05*Math.cos(t*3.);
    const left=.015,right=.985,hL=row(a),hR=row(b);
    if(o.r<.52) {
      const a=stone(left,.01),b=stone(right,.01),c=stone(left,.998),d=stone(right,.998);
      const tint=north?'#686a78':'#c4c3bc',light=.87+.16*Math.sin(face*.71+o.index*2.7);
      triangle(a,b,c,tint,light);triangle(c,b,d,tint,light);
      return;
    }
    const lowerL=stone(left,.012),lowerR=stone(right,.012),edgeL=stone(left,hL),edgeR=stone(right,hR);
    const lipL=stone(left,hL+.016),lipR=stone(right,hR+.016);
    const highL=stone(left,.998),highR=stone(right,.998);
    const faceShade=.86+.15*Math.sin((face>>1)*1.4+o.index*.62);
    const lower=north?'#595766':'#b4b6ba',upper=north?'#737c91':'#d6d0da';
    triangle(lowerL,lowerR,edgeL,lower,faceShade);triangle(edgeL,lowerR,edgeR,lower,faceShade*.98);
    triangle(edgeL,edgeR,lipR,north?'#4c4047':'#9092a2');triangle(edgeL,lipR,lipL,north?'#4c4047':'#9092a2');
    triangle(lipL,lipR,highL,upper,faceShade);triangle(highL,lipR,highR,upper,faceShade*.98);
    if(face%4===o.index%4) {
      const l=stone(.12,.52),u=stone(.86,.91),k=stone(.47,.76);
      triangle(l,k,u,north?'#635566':'#e2dddb',1.04);
    }
  }

  // A shallow, many-sided rock at a rubble margin. Clip exposed crests
  // below surveyed pit sightlines, including the low readings across the lip.
  function splinter(x,z,angle,long,wide,tall,tone,cut,triangle) {
    const y=heightAt(x,z), h=Math.min(tall,fieldAperture(x,z,long+wide)-y-.16);
    if (h<.027) return;
    const dx=Math.cos(angle), dz=Math.sin(angle);
    const p=(u,v,rise)=> {
      const px=x+long*u*dx-wide*v*dz, pz=z+long*u*dz+wide*v*dx;
      return [px,heightAt(px,pz)+rise,pz];
    };
    const ends=[p(-1,.14,.012),p(-.67,-.57,.016),p(.54,-.82,.015),p(1,.2,.018),p(.33,.85,.016),p(-.6,.64,.012)];
    const peak=p(-.32,-.15,h), shoulder=p(.61,.04,h*.60);
    triangle(ends[0],peak,ends[1],tone,.78);triangle(ends[1],peak,ends[2],tone,.89);
    triangle(ends[2],peak,shoulder,cut);triangle(ends[2],shoulder,ends[3],cut,.92);
    triangle(ends[3],shoulder,ends[4],tone,.76);triangle(ends[4],shoulder,peak,tone,.70);
    triangle(ends[4],peak,ends[5],tone,.83);triangle(ends[5],peak,ends[0],cut,1.03);
  }

  // Root the twig fans and trailing plants at the toe of the rock. The open
  // space over and between the registered cover cells stays clear at eye height.
  function rimGrowth(o,north,triangle) {
    const shoots=north?2:4,angle=random()*TAU;
    for(let j=0;j<shoots;j++){
      const dir=angle+j*2.4+random()*.55,dx=Math.cos(dir),dz=Math.sin(dir);
      const reach=(north?.35:.49)+random()*.32;
      const x=o.x+dx*o.r*.96,z=o.z+dz*o.r*.96;
      const floor=heightAt(x,z);
      if(fieldAperture(x,z,reach+.2)<floor+.48)continue;
      const at=(t,side=0,lift=0)=>{
        const px=x+dx*reach*t-dz*side,pz=z+dz*reach*t+dx*side;
        return [px,heightAt(px,pz)+.04+.61*t-.52*t*t+lift,pz];
      };
      const bark=north?'#66534a':'#6c7052';
      for(let i=0;i<4;i++){
        const t=i/4,end=t+.25,w=(1.2-t)*.024;
        triangle(at(t,-w),at(t,w),at(end),bark,.91);
        for(const sign of [-1,1]) {
          const k=t+.11,span=reach*(.28-.14*t),tip=at(k+.12,span*sign,north?.12:.045);
          const base=at(k),spine=at(k+.07,span*.58*sign,.055);
          if(north)triangle(base,at(k,.017),tip,bark,.80);
          else {
            const leaf=['#516848','#698456','#809765'][(i+j)%3];
            triangle(base,at(k+.01,span*.5*sign),tip,leaf,.87);
            triangle(base,tip,spine,leaf,1.08);
          }
        }
      }
    }
  }

  for (const pit of LANDMARKS.filter(s=>s.kind==='pit')) {
    const north=pit.side==='top', exit=(north?140:305)*Math.PI/180;
    const axis=[Math.sin(exit),-Math.cos(exit)];
    patch(pit.name+' lip', triangle=>{
      for (const o of OBSTACLES) {
        if (!o.id.startsWith(pit.id+'-cliff-') || o.id==='pit-top-cliff-106-206') continue;
        for (let face=0;face<24;face++) dressedFace(o,face,north,triangle);
        if(o.r>=.52 || o.index%3===0)rimGrowth(o,north,triangle);
      }
      // Fan the rim fragments down into the hollow. Leave the two openings
      // at their actual nav bearings and keep the boss' attack floor clear.
      for (let j=0;j<80;j++) {
        const angle=exit+(.48+random()*(TAU/2-.48))*(j%2?1:-1);
        const r=3.72+2.15*random(),x=pit.x+Math.sin(angle)*r,z=pit.z-Math.cos(angle)*r;
        const length=.22+random()*.48,width=.09+random()*.19;
        splinter(x,z,angle-.6,length,width,.08+random()*.17,
          north?'#444a59':'#bdbab2',north?'#777686':'#d7d5e0',triangle);
      }
      // The northern opening has oxide-rich bands, the southern opening has
      // cold pale quartz. Broken slivers flank the actual walkable threshold.
      for (const sign of [-1,1]) for (let bed=0;bed<3;bed++) {
        const length=3.6+bed*1.36+random()*.57, offset=2.2+.8*random(), count=3+Math.floor(random()*5);
        for (let j=0;j<count;j++) {
          const t=length+(random()-.5)*1.36,side=sign*(offset+(random()-.5)*.88);
          const x=pit.x+axis[0]*t-axis[1]*side,z=pit.z+axis[1]*t+axis[0]*side;
          splinter(x,z,exit+sign*(random()-.4)*1.75,.16+random()*.33,.07+random()*.12,.035+random()*.095,
            north?'#57494a':'#909d99',north?'#786757':'#afbab3',triangle);
        }
      }
    });
  }
  for (const [i,stair] of forkStairs.entries()) {
    const {x,z,width,radiant}=stair, dir=(radiant?1:-1)*Math.SQRT1_2;
    patch((radiant?'Radiant':'Dire')+' river stairs '+(i<2?'north':'south'), triangle=>{
      // Fractured slab faces follow the 3.08 m surveyed rise. Neighbouring
      // treads differ by centimetres at the nose, retaining the ramp profile.
      function p(run,across,lift) {
        const px=x+dir*(run+across),pz=z+dir*(across-run);
        return [px,heightAt(px,pz)+lift,pz];
      }
      const stones=radiant?['#a4a28b','#b9b5a2','#a8a993','#a5a396']:['#626c74','#70747a','#696d75','#6d6e78'];
      const face=radiant?'#6c7264':'#444c52';
      for (let row=0;row<13;row++) {
        const lo=-3.0+row*.49,hi=lo+.46;
        const left=-width*.5+.055*Math.sin(row*.92),right=width*.5+.06*Math.cos(row*.81);
        const seam=width*(row%2?.16:-.16)+.18*(random()-.5);
        for (const [l,r] of [[left,seam-.021],[seam+.021,right]]) {
          const tint=stones[Math.floor(random()*stones.length)], nick=.045+.095*random();
          // A narrow break and a chamfer at each front corner catch daylight.
          const ring=[p(lo,l+nick,.035),p(lo,r-.05,.035),p(lo+.05,r,.038),
            p(hi-nick,r,.085),p(hi,r-nick,.09),p(hi,l+nick,.09),p(hi-nick,l,.083),p(lo+.06,l,.034)];
          const centre=p((lo+hi)*.5,(l+r)*.5,.068);
          // Water-dark stone lends the submerged end a visibly different
          // material. Salt-streaked edge stones carry up the bank.
          const wetStone=radiant?'#67867b':'#516b74';
          const waterline=centre[1]<.76;
          const band=row===1 || row===6 || row===11;
          for (let k=0;k<ring.length;k++) {
            const a=ring[k],b=ring[(k+1)%ring.length],base=[a[0],a[1]-.084,a[2]],end=[b[0],b[1]-.084,b[2]];
            const edge=k===3||k===4;
            const top=band&&edge?(radiant?'#baa987':'#a08c79'):waterline?wetStone:tint;
            triangle(a,b,centre,top,edge?1.08:1);
            triangle(a,base,b,face);triangle(b,base,end,face,.95);
          }
        }
      }
      for (const sign of [-1,1]) for (let j=0;j<9;j++) {
        const v=p(-2.6+j*.77,(width*.5+.19)*sign,0);
        splinter(v[0],v[2],-.79,.30+random()*.14,.16,.12+random()*.10,
          face,radiant?'#c0bdaa':'#92929a',triangle);
      }
    });
  }
  return root;
}
