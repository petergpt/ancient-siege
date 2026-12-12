// A rolling torsion engine keeps the siege unit's footprint, low hull, crew
// and tall throwing arm legible between the infantry ranks. Both teams' crews
// use the same bolt phase. Their wheels turn only with visible displacement.
import * as T from 'three';
import {siegeCrewSculpt} from './siege-crew-sculpt.js';

const AXLE_RADIUS=.325;
// The quilted loading tray and faced rear boards retain the cart's old low
// footprint. Tag 4 stays rigid and contributes no witness-eligible faces.
function finishCarriage(s,tag,dire,far){
  const timber=dire?'#775047':'#94734c',endgrain=dire?'#95705b':'#ab8c61';
  const iron=dire?'#4a4247':'#465951',bindings=dire?'#b48463':'#b5a075';
  const cloth=dire?'#874d41':'#457567';
  // Laid boards sit proud of the old rear deck. A dark joint separates each
  // plank. Their ends vary with the bevel of the stone cart's rear apron.
  // At distance these fittings need only their outward faces. The old chassis
  // already contains the base and inner faces, and still writes its full depth.
  function rearFace(color,x,y,z,w,h){
    const a=[x-w/2,y-h/2,z],b=[x+w/2,y-h/2,z],c=[x+w/2,y+h/2,z],d=[x-w/2,y+h/2,z];
    const inside=[x,y,z-.1];
    s.clothFace(color,a,b,c,false,inside);
    s.clothFace(color,a,c,d,false,inside);
  }
  for(let i=0;i<3;i++){
    const x=(i-1)*.322,z=.642-.047*Math.abs(i-1);
    const colour=i===1?endgrain:timber;
    if(far)rearFace(colour,x,.696,z+.0365,.313,.174);
    else s.box(colour,x,.696,z,.313,.174,.073,0,0,(i-1)*.015);
  }
  for(const hand of [-1,1]){
    if(far)rearFace(iron,hand*.392,.712,.652,.068,.226);
    else{
      s.box(iron,hand*.392,.712,.615,.068,.226,.072,-.10,0,hand*.045);
      s.box(bindings,hand*.392,.739,.656,.038,.035,.016);
    }
  }
  // A leather sling returns a load from beside the seated crew. Its lip
  // hides the first small part of the fresh stone. The cup remains unobstructed.
  const back=[-.164,1.012,.66];
  s.clothFace(cloth,[-.31,1.105,.59],back,[-.048,1.105,.60]);
  s.clothFace(iron,[-.31,1.105,.59],[-.058,1.071,.36],back);
  s.clothFace(cloth,[-.058,1.071,.36],[-.048,1.105,.60],back);
  if(!far){
    s.rod(bindings,[-.31,1.112,.59],[-.048,1.112,.60],.032,4);
    // Facings and wheel nails are broad enough to break the rear panel into
    // timber, oxidised fittings and cloth at escort distance.
    for(const side of [-1,1]){
      s.clothFace(cloth,[side*.35,.845,.704],[side*.20,.836,.711],[side*.25,.634,.69]);
      s.clothFace(bindings,[side*.25,.634,.692],[side*.195,.803,.712],[side*.237,.807,.712]);
    }
  }
  tag(4);
}
export function siegeBody(part,e,far){
  const dire=e.team===1,wood=dire?'#694c46':'#8c7855',rail=dire?'#493641':'#49625d';
  const rim=dire?'#ad8171':'#a6a98a',trim=dire?'#cb9979':'#ccb989';
  const cloth=dire?'#8b473a':'#4e7c6d',skin=dire?'#925442':'#78875e';
  const stone=dire?'#8d6559':'#969a84',tags=[];
  const mesh=part('siege-engine-'+e.team+'-'+Number(far),s=>{
    const tag=id=>{while(tags.length<s.vertices.length/11)tags.push(id);};
    if(far){
      // The far hull, yokes and one spoke share the near rig's silhouette;
      // omit the inner axle faces, fasteners and second wheel band.
      s.wedge(wood,0,.66,.025,1.22,.52,1.6,0,Math.PI/4,0,4);
      s.box(rail,0,.817,.016,1.15,.113,1.39);
      for(const side of [-1,1]){
        const x=side*.36;
        s.clothFace(rail,[x,.84,-.51],[x,1.15,-.09],[x,.84,.5]);
        s.wedge(dire?rim:rail,side*.45,.822,-.665,.176,.245,.36,-.38,0,-side*.22,4);
      }
      tag(0);
      for(const z of [-.50,.50]){
        for(const side of [-1,1]){
          const x=side*.65,face=x+side*.077;
          s.cyl(wood,x,AXLE_RADIUS,z,.65,.146,.65,0,0,Math.PI/2,6);
          s.clothFace(rail,[face,AXLE_RADIUS-.26,z-.043],[face,AXLE_RADIUS+.267,z+.038],[face,AXLE_RADIUS+.22,z+.105]);
          s.clothFace(rim,[face,AXLE_RADIUS-.09,z],[face,AXLE_RADIUS,z+.088],[face,AXLE_RADIUS+.09,z]);
        }
        tag(z<0?5:6);
      }
      s.rod(wood,[0,1.,-.476],[0,1.426,.601],.162,4);
      s.wedge(rail,0,1.438,.607,.345,.157,.382,.32,Math.PI/4,0,4);tag(7);
      s.ball(stone,0,1.49,.614,.259,.218,.263);tag(10);
      s.ball(cloth,-.31,1.058,.373,.357,.381,.297);tag(0);
      siegeCrewSculpt(s,tag,dire,true);
      s.rod(wood,[.354,.874,.511],[.354,1.49,.54],.052,4);tag(0);
      s.clothFace(cloth,[.355,1.47,.544],[.37,1.45,.847],[.359,1.296,.568]);tag(9);
      finishCarriage(s,tag,dire,true);
      return;
    }
    const sides=far?6:10;
    s.wedge(wood,0,.65,.02,1.22,.53,1.59,0,Math.PI/4,0,4);
    s.box(rail,0,.815,.016,1.12,.125,1.36);
    s.box(wood,0,.899,.072,.97,.065,1.20);
    for(const side of [-1,1]){
      s.rod(rail,[side*.46,.80,-.49],[side*.291,1.125,-.085],.131,5);
      s.rod(wood,[side*.46,.82,.46],[side*.291,1.125,-.085],.116,5);
      s.box(rim,side*.53,.707,-.029,.082,.105,1.36,.047);
      if(dire){
        s.wedge(rail,side*.423,.797,-.66,.235,.27,.45,-.23,side*.25,-side*.20,4);
        s.cone(trim,side*.46,.928,-.74,.099,.279,.103,-.81,0,-side*.20,4);
      }else{
        s.wedge(rail,side*.474,.798,-.63,.169,.221,.46,-.32,side*.26,-side*.27,5);
        s.wedge(rim,side*.466,.910,-.761,.140,.169,.281,-.53,side*.20,-side*.34,5);
      }
      s.wedge(cloth,side*.514,.712,-.39,.071,.299,.277,0,0,side*.13,5);
      if(!far){
        s.rod(trim,[side*.51,.68,-.56],[side*.51,.75,-.29],.028,4);
        s.box(wood,side*.421,.51,.10,.156,.132,1.48);
        s.rod(rim,[side*.48,.52,-.52],[side*.48,.85,-.38],.055,4);
      }
    }
    for(const z of [-.50,.50])s.rod(rail,[-.693,AXLE_RADIUS,z],[.693,AXLE_RADIUS,z],.094,5);
    s.rod(rim,[-.384,1.121,-.09],[.384,1.121,-.09],.126,6);tag(0);
    for(const z of [-.50,.50]){
      for(const side of [-1,1]){
        const x=side*.651;
        s.cyl(wood,x,AXLE_RADIUS,z,.64,.143,.64,0,0,Math.PI/2,sides);
        s.cyl(rail,x+side*.004,AXLE_RADIUS,z,.65,.099,.65,0,0,Math.PI/2,sides);
        s.cyl(rim,x+side*.088,AXLE_RADIUS,z,.166,.086,.166,0,0,Math.PI/2,6);
        const face=x+side*.077;
        for(let j=0;j<(far?2:3);j++){
          const angle=j*Math.PI/(far?2:3)+.22,dy=Math.cos(angle)*.27,dz=Math.sin(angle)*.27;
          s.rod(rail,[face,AXLE_RADIUS+dy,z+dz],[face,AXLE_RADIUS-dy,z-dz],far?.043:.038,4);
        }
      }
      tag(z<0?5:6);
    }
    s.rod(wood,[0,1.00,-.476],[0,1.418,.578],.151,far?5:8);
    s.wedge(rail,0,1.438,.607,.346,.162,.378,.32,Math.PI/4,0,6);
    tag(7);
    s.ball(stone,0,1.493,.618,.269,.223,.267);tag(10);
    // The crew sits astride the rear rail, separate from the thrower's arc.
    s.ball(cloth,-.312,1.052,.369,.338,.378,.283);
    for(const side of [-1,1]){
      s.rod(skin,[-.312+side*.133,1.07,.376],[-.312+side*.164,.916,.242],.115,5);
      s.rod(rail,[-.312+side*.164,.918,.24],[-.311+side*.164,.814,.238],.115,5);
    }
    tag(0);
    siegeCrewSculpt(s,tag,dire,false);
    // The brake flag's clipped and forked hems remain visible from behind.
    s.rod(wood,[.354,.863,.512],[.354,1.50,.54],.051,5);tag(0);
    s.clothFace(cloth,[.355,1.47,.544],[.370,1.45,.847],[.359,1.296,.568]);
    if(dire)s.clothFace(rim,[.370,1.45,.847],[.367,1.389,.79],[.359,1.296,.568]);
    tag(9);
    finishCarriage(s,tag,dire,false);
  });
  if(tags.length){
    mesh.geometry.setAttribute('waveBone',new T.Uint8BufferAttribute(tags,1));
    mesh.geometry.userData.siegeEngine=true;
  }
  return mesh;
}
export function writeSiegePose(pool,index,actor,e,dx,dz,time,reducedMotion=false){
  actor.wheelPhase=((actor.wheelPhase??0)+Math.min(.65,Math.hypot(dx,dz))/AXLE_RADIUS)%(Math.PI*2);
  const age=Number.isFinite(e.lastFired)&&e.lastFired<=time?time-e.lastFired:Infinity;
  const recover=Math.max(0,Math.min(1,age/1.16)),release=1-recover*recover*(3-2*recover);
  const arm=release*1.73,crew=reducedMotion?0:release*.38;
  pool.geometry.attributes.waveFeet.setXYZW(index,Math.sin(actor.wheelPhase),Math.cos(actor.wheelPhase),Math.sin(crew),Math.cos(crew));
  pool.geometry.attributes.waveArm.setXYZW(index,Math.sin(arm),Math.cos(arm),Math.sin(actor.wheelPhase*.5)*.055,age>=.87?1:0);
}
