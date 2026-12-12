// The northern pair shares painted anatomy and relative blend shapes. Each
// living mesh has its own pose weights.
import * as T from 'three';


const TAU=Math.PI*2, clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));

const vec=(x,y,z)=>new T.Vector3(x,y,z);
const neck=vec(0,1.07,-.40);
const tailBase=vec(0,.98,.57);
const firstLeg=4;
const limbs=[];
for(const hind of [false,true])for(const side of [-1,1]){
  const hip=vec(side*(hind?.296:.286),hind?.87:.94,hind?.42:-.37);
  const knee=vec(side*(hind?.333:.327),hind?.54:.57,hind?.26:-.25);
  const ankle=vec(side*(hind?.355:.358),hind?.25:.218,hind?.56:-.375);
  const paw=vec(side*.371,.055,hind?.423:-.414);
  const at=firstLeg+limbs.length*4;
  limbs.push({hind,side,at,hip,knee,ankle,paw});
}
const coats=[
  {saddle:'#51564e',guard:'#807c64',flank:'#a79973',ruff:'#d1bd8f',cream:'#e0cfab',mask:'#493f37',leg:'#b8a27e'},
  {saddle:'#515956',guard:'#77796d',flank:'#969989',ruff:'#bbbca4',cream:'#d9cfb2',mask:'#423f3b',leg:'#afa997'}
];
const color=new T.Color();
function sculpt(s,coat){
  const index=[],weight=[],A=new T.Vector3(),B=new T.Vector3(),N=new T.Vector3();
  const tailSide=coat===coats[0]?1:-1;
  const palette=Object.fromEntries(Object.entries(coat).map(([key,v])=>[key,new T.Color(v)]));
  function tag(bone,second=bone,t=0){index.push(bone,second,0,0);weight.push(1-t,t,0,0);}
  function solid(bone,draw){const first=s.vertices.length/11;draw();for(let i=first;i<s.vertices.length/11;i++)tag(bone);}
  // Loft a connected surface. For the trunk and brush, sections advance along
  // z; for limbs, along y. Broad shoulder/head planes share smoothed normals.
  function loft(rows,n,upright,pigment){
    const loops=[];
    for(const row of rows){
      const [x,y,z,rx,rv]=row,line=[];
      for(let i=0;i<n;i++){
        const t=i*TAU/n,sn=Math.sin(t),cs=Math.cos(t);
        line.push(vec(x+sn*rx,upright?y:y+cs*rv,upright?z+cs*rv:z));
      }
      loops.push(line);
    }
    const offset=s.vertices.length/11;
    for(let j=0;j<rows.length;j++)for(let i=0;i<=n;i++){
      const k=i%n,point=loops[j][k],prev=loops[j][(k+n-1)%n],next=loops[j][(k+1)%n];
      A.subVectors(next,prev);B.subVectors(loops[Math.min(j+1,rows.length-1)][k],loops[Math.max(j-1,0)][k]);
      N.crossVectors(A,B).normalize();
      const radial=vec(point.x-rows[j][0],upright?0:point.y-rows[j][1],upright?point.z-rows[j][2]:0);
      if(N.dot(radial)<0)N.negate();
      const r=rows[j],rgb=pigment(point,Math.cos(i*TAU/n),j,i);
      color.set(rgb);
      s.vertices.push(point.x,point.y,point.z,N.x,N.y,N.z,color.r,color.g,color.b,
        (upright?-point.y:point.z)*1.85,i/n*2.5);
      tag(r[5],r[6]??r[5],r[7]??0);
    }
    const reverse=upright?rows[1][1]<rows[0][1]:rows[1][2]>rows[0][2];
    for(let j=0;j<rows.length-1;j++)for(let i=0;i<n;i++){
      const a=offset+j*(n+1)+i,b=a+1,c=a+n+1,d=c+1;
      // Verify the face points in the same direction as its stored normal.
      if(reverse)s.indices.push(a,c,b,b,c,d);else s.indices.push(a,b,c,b,d,c);
    }
    // End faces use their own normals and a central vertex. Their narrow tips
    // stay closed as the eye moves around the animal.
    for(const j of [0,rows.length-1]){
      const r=rows[j],first=s.vertices.length/11,axis=(j?1:-1)*(upright?Math.sign(rows.at(-1)[1]-rows[0][1]):Math.sign(rows.at(-1)[2]-rows[0][2]));
      for(const q of [vec(r[0],r[1],r[2]),...loops[j]]){
        color.set(pigment(q,0,j,0));s.vertices.push(q.x,q.y,q.z,0,upright?axis:0,upright?0:axis,color.r,color.g,color.b,q.x*2,q.z*2);tag(r[5],r[6]??r[5],r[7]??0);
      }
      for(let i=0;i<n;i++){const a=first+1+i,b=first+1+(i+1)%n;if((j===0)===reverse)s.indices.push(first,a,b);else s.indices.push(first,b,a);}
    }
  }
  const mix=new T.Color();
  function coatAt(p,up,j,i){
    const fleck=.10*Math.sin(p.x*38+p.z*17)+.055*Math.cos(p.z*32-p.y*24);
    const saddle=clamp((up-.18+.18*Math.cos((p.z-.13)*7)+fleck)*1.4);
    const belly=clamp((-.35-up)*1.35);
    // Buff guard hairs on the turning faces of the scapula and haunch. Leave
    // the top of the saddle dark and break the color before the tucked waist.
    const shoulder=clamp(1-Math.abs(p.z+.29+(p.y-1)*.43)/.23);
    const hip=clamp(1-Math.abs(p.z-.42-(p.y-1)*.36)/.21);
    const guard=clamp((Math.abs(p.x)-.18)*4)*Math.max(shoulder,hip*.83);
    return mix.copy(palette.flank).lerp(palette.saddle,saddle).lerp(palette.cream,belly)
      .lerp(palette.guard,.12+.055*Math.sin(i*8+j*.8)).lerp(palette.ruff,guard*.75);
  }
  // High withers and a deep forechest taper into the unsupported flank.
  // The rear mass sits over the hocks and narrows under the tail root.
  loft([[0,.925,-.61,.18,.19,0],[0,.956,-.49,.370,.365,0],[0,.980,-.36,.475,.464,0],
    [0,.967,-.21,.472,.428,0],[0,.952,-.035,.374,.333,0],[0,.952,.13,.278,.243,0],
    [0,.937,.29,.372,.303,0],[0,.925,.43,.426,.348,0],[0,.896,.56,.394,.312,0],
    [0,.868,.66,.269,.211,0],[0,.868,.72,.135,.133,0]],24,false,coatAt);
  // The swept cheek ruff joins the throat seamlessly at the shoulder; the long
  // stop and low nasal bridge give the head a canine profile even end-on.
  function headAt(p,up,j,i){
    const x=Math.abs(p.x);
    const cheek=clamp((x-.11)*6.8+.16-up*.9),throat=clamp(-up*1.6+.15);
    const brow=clamp((up-.26)*1.8);
    return mix.copy(palette.flank).lerp(palette.guard,brow).lerp(palette.cream,Math.max(cheek*.85,throat))
      .lerp(palette.saddle,clamp((.12-x)*5)*clamp((p.z+.97)*4)*brow*.58);
  }
  loft([[0,1.076,-1.015,.101,.055,1],[0,1.087,-.975,.146,.084,1],[0,1.106,-.914,.167,.097,1],
    [0,1.139,-.846,.185,.107,1],[0,1.163,-.804,.195,.119,1],[0,1.199,-.746,.213,.154,1],
    [0,1.211,-.666,.247,.186,1],[0,1.18,-.57,.292,.225,1],[0,1.126,-.465,.342,.256,1,0,.20],
    [0,1.078,-.34,.338,.245,0,1,.25]],24,false,headAt);
  function tuft(bone,a,b,tip,ridge,outer,inner){
    solid(bone,()=>{s.clothFace(outer,a,ridge,tip);s.clothFace(inner,ridge,b,tip);});
  }
  solid(1,()=>{
    s.round('#373833',0,1.091,-1.015,.207,.102,.084,-.16);
    s.round('#938472',0,1.121,-1.047,.092,.018,.016);
    for(const side of [-1,1]){
      s.round('#242925',side*.064,1.091,-1.045,.037,.023,.019);
      s.rod('#554b40',[side*.089,1.032,-.993],[side*.161,1.051,-.852],.021,6);
      s.round(coat.cream,side*.143,1.052,-.924,.044,.062,.151,-.05,side*.20);
      // The two orbital planes angle forward. The ochre iris and pupil sit
      // within a dark socket, beneath a broken buff eyebrow.
      s.round(coat.mask,side*.153,1.237,-.801,.105,.074,.078,-.09,-side*.46,-side*.16);
      s.round('#b39a65',side*.167,1.24,-.825,.064,.043,.045,0,-side*.46);
      s.round('#222922',side*.176,1.241,-.843,.026,.032,.018);
      s.rod(coat.ruff,[side*.093,1.277,-.809],[side*.191,1.271,-.748],.036,7);
      s.rod(coat.guard,[side*.174,1.211,-.785],[side*.212,1.17,-.678],.028,6);
    }
  });
  for(const side of [-1,1]){
    const x=v=>side*v;
    // The listening ear grows out of the cheek and angles back towards the
    // withers, staying above the lowered foraging neck. The ridge belongs to
    // the pinna itself; light catches the buff face under a dark guard-hair tip.
    loft([[x(.155),1.272,-.652,.112,.096,1],[x(.202),1.361,-.610,.120,.085,1],
      [x(.249),1.467,-.555,.091,.066,1],[x(.302),1.559,-.505,.040,.031,1],[x(.321),1.598,-.486,.009,.010,1]],12,true,
      (p,forward)=>forward>.25?palette.guard:palette.saddle);
    tuft(1,[x(.098),1.328,-.699],[x(.272),1.357,-.666],[x(.300),1.560,-.530],[x(.199),1.410,-.661],coat.mask,coat.flank);
    tuft(1,[x(.115),1.340,-.705],[x(.239),1.362,-.691],[x(.276),1.515,-.577],[x(.192),1.389,-.688],coat.leg,coat.mask);
    // Two ridged rows sweep from behind each ear onto the shoulder. Stepped
    // tips fold downward and back with the muzzle instead of ringing the neck.
    for(const [z,y,spread,length] of [[-.686,1.225,.213,.124],[-.61,1.181,.251,.161],
      [-.537,1.136,.286,.176],[-.49,1.064,.302,.141]]){
      tuft(1,[x(spread-.053),y+.074,z-.056],[x(spread-.037),y-.079,z-.055],
        [x(spread+length*.70),y-.133,z+length],[x(spread+.049),y-.008,z+.03],coat.ruff,coat.leg);
    }
    for(const [z,y,width] of [[-.385,1.159,.399],[-.254,1.125,.416],[.292,1.104,.344],[.436,1.073,.398]]){
      tuft(0,[x(width-.065),y+.085,z-.091],[x(width+.005),y-.06,z-.043],
        [x(width+.058),y-.145,z+.128],[x(width+.042),y+.004,z+.021],coat.flank,coat.guard);
    }
  }
  const brush=[[.025,1.025,.541,.119,.122,2],[.096,1.006,.64,.149,.161,2],
    [.206,.941,.731,.165,.187,2,3,.14],[.315,.848,.80,.155,.195,2,3,.55],
    [.375,.738,.856,.137,.17,3],[.410,.646,.907,.096,.12,3],
    [.438,.594,.935,.046,.062,3],[.455,.568,.947,.012,.020,3]];
  for(const row of brush)row[0]*=tailSide;
  loft(brush,18,false,(p,up,j)=>j>=6?palette.cream:j===5?palette.ruff:
    mix.copy(palette.guard).lerp(palette.saddle,clamp(up*.62)).lerp(palette.ruff,clamp(-up*.94)));
  for(const leg of limbs){
    const {at,hip,knee,ankle,paw,side,hind}=leg;
    function layer(a,b,t,w,d,bone,second=bone,blend=0){
      return [a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t,w,d,bone,second,blend];
    }
    const shoulder=hind?.157:.166;
    const rows=[layer(hip,knee,-.28,.076,.11,0,at,.52),layer(hip,knee,-.06,shoulder,hind?.20:.184,at,0,.2),
      layer(hip,knee,.28,shoulder*.94,hind?.177:.142,at),layer(hip,knee,.68,hind?.119:.080,hind?.13:.088,at),
      layer(hip,knee,1,.082,hind?.096:.083,at,at+1,.5),layer(knee,ankle,.33,hind?.091:.068,hind?.105:.071,at+1),
      layer(knee,ankle,.76,hind?.061:.049,hind?.074:.059,at+1),layer(knee,ankle,1,.058,.064,at+1,at+2,.5),
      layer(ankle,paw,.45,.045,.059,at+2),layer(ankle,paw,.81,.049,.053,at+2),layer(ankle,paw,1,.063,.065,at+2,at+3,.5)];
    loft(rows,14,true,(p,up,j)=>mix.copy(j<3?palette.flank:palette.leg).lerp(palette.saddle,j<4?clamp(up*.6+.18):clamp(up*.24)).lerp(palette.cream,clamp((.40-p.y)*1.3)));
    solid(at+3,()=>{
      s.round(coat.leg,paw.x,paw.y+.018,paw.z-.034,.238,.145,.217);
      for(let k=-1;k<=1;k++){
        const z=paw.z-.108+(Math.abs(k)*.019);
        s.round(coat.leg,paw.x+k*.065,paw.y-.007,z,.101,.088,.119);
        s.round('#5a5548',paw.x+k*.065,paw.y-.027,z-.049,.028,.026,.034);
      }
    });
  }
  return {index,weight,tailSide};
}

// The four leg channels follow distance already travelled. Reach and lift are
// independent so the supporting pair can stay down through the swing.
const gaitLength = .76;
const shapeNames = ['forage', 'brace', 'leftReach', 'rightReach', 'leftLift', 'rightLift', 'breath'];
function preparePoses(geometry, regions) {
  const position = geometry.getAttribute('position');
  const arrays = shapeNames.map(() => new Float32Array(position.count * 3));
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const write = (shape, dx, dy, dz, weight) => {
      const target = arrays[shape], at = i * 3;
      target[at] += dx * weight;
      target[at + 1] += dy * weight;
      target[at + 2] += dz * weight;
    };
    for (let j = 0; j < 2; j++) {
      const weight = regions.weight[i * 4 + j];
      if (weight === 0) continue;
      const bone = regions.index[i * 4 + j];
      if (bone >= firstLeg) {
        const limb = limbs[Math.floor((bone - firstLeg) / 4)];
        const low = clamp((limb.hip.y - y) / (limb.hip.y - limb.paw.y));
        const joint = Math.sin(Math.PI * low);
        const diagonal = (limb.side > 0) === limb.hind ? 0 : 1;
        write(0, 0, -.035 * (1-low), 0, weight);
        write(1, 0, -.058 * (1-low), -.032 * (1-low), weight);
        write(2 + diagonal, 0, 0, gaitLength * .25 * low, weight);
        write(4 + diagonal, 0, .158 * low, (limb.hind ? 1 : -1) * .075 * joint, weight);
      } else if (bone === 1) {
        // Nose to the litter at rest. On engagement the head moves out of the
        // shoulder line, the two pale cheek planes separate and the ears pull back.
        const ry = y - neck.y, rz = z - neck.z;
        const nod = -.63, ear = clamp((y - 1.30) / .245);
        write(0, Math.sign(x)*ear*.049, (Math.cos(nod)-1)*ry-Math.sin(nod)*rz-.036,
          Math.sin(nod)*ry+(Math.cos(nod)-1)*rz, weight);
        const cheek = clamp((Math.abs(x)-.085)/.15)*clamp((1.36-y)/.20);
        write(1, Math.sign(x)*(.043*cheek+.012*ear), .048-.054*ear, -.047+.125*ear, weight);
        write(6, .055*clamp((neck.z-z)/.52)+Math.sign(x)*ear*.041,
          .018-ear*.016, .014+ear*.055, weight);
      } else if (bone === 2 || bone === 3) {
        const length = clamp((z-tailBase.z)/.54);
        write(0, regions.tailSide*.055*length, -.085*length, -.03*length, weight);
        write(1, -.03*length, .33*length, -.10*length, weight);
        write(6, -regions.tailSide*.17*length, .043*length, -.018*length, weight);
      } else {
        const shoulder = clamp((.37-z)/.9);
        write(0, 0, -.035*shoulder, 0, weight);
        write(1, Math.sign(x)*.018*shoulder, -.058*shoulder, -.032*shoulder, weight);
        write(6, x*.028, .011*shoulder, 0, weight);
      }
    }
  }
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = arrays.map((array,index) => {
    const attr = new T.Float32BufferAttribute(array,3);
    attr.name = shapeNames[index];
    return attr;
  });
  // The whole moving animal stays in the original public medium shot cylinder.
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0,.8,0),1.46);
}

export function makeMediumInhabitant(group, part, variant, material) {
  let regions;
  const mesh = part('north-medium-prowler-'+variant, sculptor => {
    regions = sculpt(sculptor,coats[variant]);
  }, material);
  if (regions) preparePoses(mesh.geometry,regions);
  mesh.updateMorphTargets();
  mesh.name = 'Northern prowler';
  group.userData.mediumInhabitant = mesh;
  group.userData.prowlerOffset = variant * .37;
  group.add(mesh);
}

export function poseMediumInhabitant(actor, row, viewId, time, dx, dz, clear, reduced) {
  const pose = actor.mesh.userData.mediumInhabitant.morphTargetInfluences;
  const continuous = clear && actor.prowlerView === viewId && actor.prowlerClear &&
    time >= actor.prowlerAt && time - actor.prowlerAt <= .26 && Math.hypot(dx,dz) < .65;
  actor.prowlerClear = clear;
  actor.prowlerView = viewId;
  actor.prowlerAt = time;
  if (!continuous) {
    actor.prowlerTravel = 0;
    actor.prowlerLastMove = -Infinity;
  }
  pose.fill(0);
  // Idle anatomy communicates a foraging animal. Only the visible delivered
  // engaged state lifts the muzzle. Nothing here predicts a bite or its target.
  const engaged = clear && row.state === 'engaged';
  pose[0] = engaged ? 0 : 1;
  pose[1] = engaged ? 1 : 0;
  if (!clear) return;
  pose[6] = reduced ? .25 : .5 + .5 * Math.sin(time*2.3+actor.mesh.userData.prowlerOffset);
  const step = continuous ? Math.hypot(dx,dz) : 0;
  if (step > .00015) {
    actor.prowlerTravel = (actor.prowlerTravel + step) % gaitLength;
    actor.prowlerLastMove = time;
  }
  const weight = clamp(1 - (time-actor.prowlerLastMove)/.10);
  for (let diagonal = 0; diagonal < 2; diagonal++) {
    const phase = (actor.mesh.userData.prowlerOffset + actor.prowlerTravel/gaitLength + diagonal*.5) % 1;
    const swing = clamp((phase-.5)*2);
    const reach = phase < .5 ? 4*phase-1 : 1-2*swing*swing*(3-2*swing);
    pose[2+diagonal] = weight * reach * (reduced ? .6 : 1);
    pose[4+diagonal] = weight * Math.sin(Math.PI*swing) * (reduced ? .45 : 1);
  }
}
