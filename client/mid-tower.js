// Hand-modelled mid guardians. +Z is the local firing face. Both renderers use
// these same carved sections and the native building's destruction/shield state.
import * as T from 'three';
import {outerStoneUV} from './outer-masonry.js';

export const midOuter = b => b.type === 'tower' && b.tier === 1 && b.lane === 'mid';

export function midTowerFaces(team,sideLane=false) {
  const faces = [];
  const angle = team ? -.82 : Math.PI - .82;
  const placed = ([x,y,z]) => [x*Math.cos(angle)+z*Math.sin(angle), y, -x*Math.sin(angle)+z*Math.cos(angle)];
  function face(a,b,c,color) {
    faces.push([placed(a),placed(b),placed(c),color]);
  }
  // Each station is a horizontal section of a sculpted volume. Offsetting and
  // varying successive ellipses makes the wings sweep and the skull hunch.
  function loft(stations, sides, turn, colors) {
    const rings = stations.map(([x,y,z,rx,rz]) => Array.from({length:sides},(_,i) => {
      const a = turn + i*2*Math.PI/sides;
      return [x+rx*Math.cos(a),y,z+rz*Math.sin(a)];
    }));
    for(let j=1;j<rings.length;j++){
      const lo=rings[j-1],hi=rings[j],color=colors[Math.min(j-1,colors.length-1)];
      for(let i=0;i<sides;i++){
        const n=(i+1)%sides;
        face(lo[i],hi[i],lo[n],color);
        face(lo[n],hi[i],hi[n],color);
      }
    }
    const top=rings.at(-1),center=stations.at(-1).slice(0,3);
    for(let i=0;i<sides;i++)face(top[i],center,top[(i+1)%sides],colors.at(-1));
  }
  function course(y,h,bottom,top,color,n=10) {
    loft([[0,y,0,bottom,bottom],[0,y+h,0,top,top]],n,Math.PI/n,[color]);
  }
  if(sideLane){
    // The waist is solid on a grazing standing-height shot across the
    // Radiant top road. Stone drums meet the measured 1.18 m cover radius.
    const mortar=team?'#53474e':'#969780',key=team?'#7e605c':'#c6b691';
    const courses=team?['#65585d','#6d5d60','#594e56']:['#d2cab1','#bfbea4','#d7cfb7'];
    course(.50,2.80,1.18,1.18,mortar,40);
    for(let j=0;j<5;j++){
      const y=.57+j*.52,rad=1.184;
      // The slim engraved bed and vertical joints are visible on the rear
      // wall as the wave advances past its own tower.
      for(let i=0;i<10;i++){
        const a=(i+.5*(j%2))*.2*Math.PI+.016,b=a+.2*Math.PI-.034;
        const ribbon=(t,k,h)=>[Math.cos(t)*k,h,Math.sin(t)*k];
        for(let q=0;q<4;q++){
          const lo=a+(b-a)*q/4,hi=a+(b-a)*(q+1)/4,col=courses[(i*3+j+i%2)%3];
          face(ribbon(lo,rad,y),ribbon(lo,rad,y+.46),ribbon(hi,rad,y),col);
          face(ribbon(hi,rad,y),ribbon(lo,rad,y+.46),ribbon(hi,rad,y+.46),col);
        }
      }
    }
    course(3.09,.075,1.19,1.20,key,40);
  }
  if(!team){
    const ivory='#e4dfc7', sun='#f5ebcf', shade='#bcbca5', patina='#9a916f',
      gold='#cbaa70',jade='#668f84',light='#b3f3dd';
    course(.06,.21,1.47,1.48,shade);course(.27,.12,1.48,1.38,ivory);
    course(.39,.09,1.27,1.34,patina);course(.48,.16,1.34,1.19,sun);
    loft([[0,.63,0,1.12,1.12],[0,1.03,-.025,1.07,1.04],[0,1.74,-.12,.89,.86],
      [0,2.58,-.18,.89,.88],[0,3.29,-.20,.94,.89],[0,3.85,-.13,.77,.74],
      [0,4.13,-.10,.54,.64]],12,.12,[shade,'#cec7ac','#d4ccb6',ivory,'#c4c3ac',shade]);
    // Paired swept folds, over a darker undercut: the light stone crest is
    // carried by two arms, clear of the shield band around the narrow waist.
    for(const hand of [-1,1]){
      for(let k=0;k<3;k++){
        const z=.33-k*.32,x=hand*(.45+k*.07),h=k*.22;
        loft([[x,.70+k*.14,z,.40,.20],[hand*.82,1.26+k*.10,z,.28,.19],
          [hand*.90,2.25,z-.03,.21,.16],[hand*.90,3.02+h,z-.12,.23,.16],
          [hand*1.09,3.86+h,z-.22,.22,.15],[hand*1.15,4.43+h,z-.37,.18,.12],
          [hand*.94,5.00+h,z-.46,.13,.09],[hand*.73,5.23+h,z-.52,.018,.015]],
          6,.3,[patina,shade,ivory,shade,ivory,ivory,sun]);
      }
    }
    // Floating lamp enclosed by the two shells: a broad luminous collar remains
    // visible at eye height even when the upper crest blends with foliage.
    loft([[0,3.52,-.08,.41,.53],[0,3.90,-.04,.62,.67],[0,4.14,.03,.67,.68],
      [0,4.52,.10,.46,.52],[0,4.69,.08,.38,.42]],12,.13,[jade,'#87c4b5',light,jade]);
    loft([[0,4.54,.02,.50,.60],[0,4.83,.05,.75,.75],[0,5.13,.13,.65,.86],
      [0,5.45,.04,.45,.65],[0,5.86,-.12,.31,.47],[0,6.34,-.30,.17,.26],
      [0,6.78,-.57,.018,.018]],10,.16,[gold,ivory,sun,ivory,ivory,sun]);
    for(const sign of [-1,1]){
      loft([[sign*.48,4.64,-.18,.29,.43],[sign*.59,5.01,-.18,.27,.48],
        [sign*.60,5.36,-.29,.26,.44],[sign*.61,5.77,-.46,.18,.33],
        [sign*.56,6.15,-.67,.025,.035]],7,.24,[jade,ivory,ivory,sun]);
    }
  }else{
    const basalt='#51474d', deep='#39323b', rim='#786467', ash='#86767a',
      coal='#2c2933',red='#ab5146',ember='#ffae6c';
    course(.06,.24,1.46,1.38,basalt,7);course(.30,.26,1.39,1.18,rim,7);
    loft([[0,.5,0,1.15,1.13],[0,1.19,-.04,1.03,1.00],[0,2.18,-.20,.87,.84],
      [0,3.03,-.31,.96,.92],[0,3.72,-.29,1.00,.90],[0,4.44,-.20,.80,.80],
      [0,4.93,-.16,.72,.66]],8,.25,[rim,basalt,deep,basalt,rim,deep]);
    // Exposed red fissure behind overlapping shale plates. No bloom or animated
    // light competes with the actual shield transition or tower shot.
    loft([[0,2.56,.50,.10,.12],[0,3.17,.57,.32,.16],[0,3.96,.57,.27,.16],
      [0,4.56,.63,.40,.21],[0,4.82,.65,.41,.18]],6,.15,[red,red,'#db7050',ember]);
    for(const sign of [-1,1]){
      for(let k=0;k<3;k++){
        const z=.48-k*.43, bias=k*.10;
        loft([[sign*.43,.53+bias,z,.43,.31],[sign*.74,1.09+bias,z,.35,.27],
          [sign*.75,1.85+bias,z-.02,.21,.20],[sign*.78,2.68+bias,z-.06,.26,.22],
          [sign*.97,3.23+bias,z-.07,.23,.23],[sign*1.10,3.57+bias,z-.16,.025,.025]],
          5,.18,[basalt,rim,basalt,rim,ash]);
      }
      // Shoulder carapace and backward-swept hooked brow, viewed as a dark
      // aperture from the water. In side profile it leans out over the plinth.
      loft([[sign*.46,3.16,-.05,.37,.64],[sign*.69,3.74,-.17,.51,.79],
        [sign*.79,4.14,-.27,.48,.78],[sign*.88,4.58,-.52,.32,.54],
        [sign*.82,4.92,-.90,.11,.25],[sign*.70,5.03,-1.12,.024,.024]],6,.16,[deep,rim,basalt,rim,ash]);
      loft([[sign*.38,4.14,.16,.43,.50],[sign*.56,4.65,.28,.50,.59],
        [sign*.62,5.09,.39,.49,.70],[sign*.58,5.57,.23,.53,.71],
        [sign*.60,5.89,-.10,.38,.61],[sign*.64,6.26,-.41,.25,.45],
        [sign*.68,6.58,-.79,.12,.22],[sign*.65,6.74,-1.02,.025,.03]],7,.24,
        [basalt,deep,rim,basalt,coal,rim,ash]);
    }
    loft([[0,4.35,.33,.45,.41],[0,4.64,.53,.69,.60],[0,4.85,.70,.67,.67],
      [0,4.98,.70,.52,.59]],7,.19,[deep,basalt,rim]);
    loft([[0,4.96,.56,.44,.38],[0,5.05,.52,.41,.43],
      [0,5.18,.43,.23,.34]],7,.19,['#df784d',ember]);
    loft([[0,5.13,.40,.56,.64],[0,5.31,.57,.72,.80],[0,5.58,.49,.78,.72],
      [0,5.91,.14,.58,.54],[0,6.24,-.19,.36,.40],[0,6.40,-.43,.09,.16]],
      7,.19,[deep,basalt,rim,basalt,coal]);
  }
  return faces;
}
export function midTowerMesh(team,sideLane=false) {
  const faces=midTowerFaces(team,sideLane),geometry=buildingMesh(faces),uv=[];
  for(const face of faces){
    const tile=outerStoneUV(team,face);
    uv.push(...(tile?tile.flat():[0,-1,0,-1,0,-1]));
  }
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  return geometry;
}

export function buildingMesh(faces) {
  const positions=[],colors=[],color=new T.Color();
  for(const [a,b,c,tone] of faces){
    color.set(tone);
    for(const p of [a,b,c]){positions.push(...p);colors.push(color.r,color.g,color.b);}
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}
