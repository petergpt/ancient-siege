// The four lane silhouettes share a metre-scale skeleton facing local -Z.
// Sections and relief panels are baked into the actor's existing indexed mesh.
import {Color} from 'three';
import {casterArm,casterHood,casterHabit} from './cast-garments.js';
import {laneFace} from './cast-faces.js';
import {cleaverFaces,embossedHelm,hornSheath,shieldFace,shoulderLames} from './cast-armour.js';

const radiant={skin:'#87996b',jaw:'#647a55',cloth:'#18a1ae',undercloth:'#147689',shadow:'#163754',welt:'#69eedc',iron:'#416061',plate:'#8ba69b',underplate:'#678781',rim:'#d4bd84',light:'#e0d9ad',dark:'#313e3b',wood:'#64503b',crystal:'#4affdf'};
const dire={skin:'#aa6047',jaw:'#703e38',cloth:'#d9412e',undercloth:'#a3212b',shadow:'#4e1932',welt:'#ff973d',iron:'#443e4c',plate:'#8c787d',underplate:'#605666',rim:'#ba8266',light:'#e5c39c',dark:'#302c34',wood:'#533638',crystal:'#ff842e'};
const pigment=new Map();
function rgb(tone){
  if(!pigment.has(tone))pigment.set(tone,new Color(tone));
  return pigment.get(tone);
}

const finishKeys=[radiant,dire].map(p=>{
  const keys=new Map();
  for(const [finish,colors] of [[1,[p.iron,p.plate,p.rim,p.underplate]],[2,[p.cloth,p.shadow,p.welt,p.undercloth]],[3,[p.crystal]]]){
    for(const color of colors){
      const c=rgb(color);keys.set(toneKey(c.r,c.g,c.b),finish);
    }
  }
  return keys;
});
function toneKey(r,g,b){return (Math.round(r*255)<<16)|(Math.round(g*255)<<8)|Math.round(b*255);}
export function castFinishes(geometry,team){
  const color=geometry.getAttribute('color'),out=new Uint8Array(color.count),keys=finishKeys[team];
  for(let i=0;i<out.length;i++)out[i]=keys.get(toneKey(color.getX(i),color.getY(i),color.getZ(i)))??0;
  return out;
}

function carved(s){
  function tri(a,b,c,tone,inside){
    const ab=b.map((v,i)=>v-a[i]),ac=c.map((v,i)=>v-a[i]);
    let nx=ab[1]*ac[2]-ab[2]*ac[1],ny=ab[2]*ac[0]-ab[0]*ac[2],nz=ab[0]*ac[1]-ab[1]*ac[0];
    const size=Math.hypot(nx,ny,nz);
    if(size<1e-8)return;
    if(nx*(a[0]-inside[0])+ny*(a[1]-inside[1])+nz*(a[2]-inside[2])<0){[b,c]=[c,b];nx=-nx;ny=-ny;nz=-nz;}
    const begin=s.vertices.length/11,col=rgb(tone),ax=Math.abs(nx),ay=Math.abs(ny),az=Math.abs(nz);
    for(const v of [a,b,c]){
      const u=ax>ay&&ax>az?v[2]:v[0],w=ay>ax&&ay>az?v[2]:v[1];
      s.vertices.push(...v,nx/size,ny/size,nz/size,col.r,col.g,col.b,u*4.2,w*4.2);
    }
    s.indices.push(begin,begin+1,begin+2);
  }
  function section(rows,sides,tones,angle=Math.PI*.5){
    const rings=rows.map(([x,y,z,rx,rz])=>Array.from({length:sides},(_,i)=>{
      const a=angle+i*2*Math.PI/sides;return [x+Math.cos(a)*rx,y,z+Math.sin(a)*rz];
    }));
    for(let j=1;j<rows.length;j++){
      const lo=rings[j-1],hi=rings[j],inside=rows[j].slice(0,3).map((v,i)=>(v+rows[j-1][i])*.5);
      const tone=tones[Math.min(j-1,tones.length-1)];
      for(let i=0;i<sides;i++){const n=(i+1)%sides;tri(lo[i],hi[i],lo[n],tone,inside);tri(lo[n],hi[i],hi[n],tone,inside);}
    }
    for(const j of [0,rows.length-1]){
      const ring=rings[j],center=rows[j].slice(0,3),inside=rows[j===0?1:j-1].slice(0,3);
      for(let i=0;i<sides;i++)tri(ring[i],ring[(i+1)%sides],center,tones[j===0?0:tones.length-1],inside);
    }
  }
  // Polygon vertices follow the perimeter. The raised, offset ridge gives
  // shields and shoulder lames a bent silhouette from the escort side.
  function panel(points,peak,back,front,edge){
    const inside=peak.map((v,i)=>(v+back[i])*.5);
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length];
      tri(a,b,peak,Array.isArray(front)?front[i%front.length]:front,inside);
      tri(b,a,back,edge,inside);
    }
  }
  return {section,panel};
}

// A swept crest on the shield line and luminous cowl vanes on the caster
// survive the LOD switch. These sections inherit the existing bone tags.
function waveInsignia(s,ranged,d,p,panel){
  for(const side of [-1,1]){
    const x=v=>v*side;
    if(ranged){
      panel([[x(.095),1.168,.036],[x(.18),1.26,-.038],[x(.366),1.555,.112],
        [x(.287),1.237,.122],[x(.194),1.116,.156]],
        [x(.202),1.289,-.068],[x(.198),1.272,.126],[p.rim,p.crystal,p.cloth,p.iron,p.welt],p.shadow);
    }else{
      panel([[0,1.301,-.197],[x(.096),1.25,-.067],[x(.113),1.28,.078],
        [x(.086),1.365,.219],[0,1.438,.15],[0,1.382,-.168]],
        [x(.076),1.378,.019],[0,1.311,.008],[p.rim,p.undercloth,p.shadow,p.cloth,p.welt,p.rim],p.shadow);
    }
  }
}
function staffFocus(s,p){
  s.ring(p.rim,.335,1.389,-.248,.348,.348,.485,0,0,.4,12);
  s.ball(p.crystal,.335,1.401,-.25,.195,.258,.186);
  s.cone(p.crystal,.335,1.568,-.25,.095,.142,.097,0,0,0,5);
}
function distantCast(s,e,tag){
  const d=e.team===1,r=e.type==='ranged',p=d?dire:radiant,{section,panel}=carved(s);
  const face=r?-.10:-.144;
  section([[0,.51,.035,r?.158:.198,.148],[0,.91,.03,r?.212:.258,.180],[0,1.031,.025,.153,.122]],5,[r?p.undercloth:p.underplate,p.iron]);
  if(r){
    section([[0,.232,.127,.171,.105],[0,.52,.080,.224,.142],[0,.73,.06,.17,.119]],5,[p.shadow,p.undercloth]);
    panel([[0,1.02,.196],[-.19,.89,.178],[-.212,.27,.218],[-.11,.178,.237],[0,.53,.23],[.13,.189,.236],[.195,.29,.206],[.171,.93,.161]],[0,.72,.248],[0,.74,.119],p.undercloth,p.welt);
  }
  s.ball(p.skin,0,1.13,face,.353,.303,.315);
  s.box(p.crystal,0,1.137,face-.131,.158,.024,.051);
  if(r){
    section([[0,1.014,.048,.197,.152],[0,1.22,.039,.203,.194],[d?-.127:.069,1.462,.154,.015,.02]],5,[p.shadow,p.cloth]);
    for(const side of [-1,1])s.rod(p.welt,[0,1.27,-.119],[side*.163,1.12,-.164],.047,3);
  }else{
    s.wedge(p.plate,0,1.228,-.08,.39,.146,.343,0,Math.PI/4,0,5);
    for(const side of [-1,1])section([[side*.13,1.219,.01,.077,.09],[side*(d?.265:.150),1.328,.087,.064,.065],[side*(d?.365:.196),d?1.407:1.446,.144,.011,.012]],4,[p.rim,p.light]);
  }
  waveInsignia(s,r,d,p,panel);
  tag(0);
  for(const side of [-1,1]){
    s.rod(p.jaw,[side*.132,.617,.035],[side*.17,.14,.036],r?.149:.19,4);
    s.box(p.iron,side*.17,.076,-.052,.185,.134,.262);tag(side<0?1:2);
  }
  for(const side of [-1,1]){
    s.rod(p.plate,[side*.197,.949,.019],[side*.325,r?.766:.712,-.19],r?.142:.177,4);
    if(side<0&&!r){
      const at=(u,y,t)=>[-.310+u*.79+t*.49,y-.012,-.165+u*.46-t*.86];
      const shape=d?[[-.215,.92],[-.11,1.082],[.14,1.047],[.210,.864],[.08,.491],[-.13,.552]]:[[-.205,.965],[0,1.123],[.20,.972],[.159,.702],[0,.475],[-.158,.697]];
      panel(shape.map(([x,y])=>at(x,y,.044)),at(.01,.81,.145),at(0,.81,-.060),[p.undercloth,p.rim,p.undercloth,p.shadow,p.undercloth,p.rim],p.underplate);
    }else if(side>0&&r){
      s.rod(p.wood,[.337,.175,-.145],[.334,1.323,-.245],.073,4);
      for(const sign of [-1,1])section([[.336+sign*.018,1.25,-.246,.045,.051],[.336+sign*(d?.145:.11),1.389,-.24,.048,.049],[.336+sign*(d?.125:.050),d?1.532:1.51,-.245,.011,.012]],3,[p.rim,p.light]);
      s.ball(p.crystal,.335,1.387,-.242,.113,.251,.112);
    }else if(side>0){
      const shape=d?[[-.24,.73],[-.46,.80],[-.82,.865],[-.78,.667],[-.67,.622],[-.66,.696],[-.46,.704]]:[[-.24,.72],[-.438,.78],[-.805,.976],[-.756,.843],[-.53,.717]];
      panel(shape.map(([z,y])=>[.300,y,z]),[.272,.773,-.53],[.352,.758,-.538],d?[p.plate,p.rim,p.light]:[p.rim,p.light],p.iron);
    }
    if(side>0&&r)staffFocus(s,p);
    tag(side<0?3:4);
  }
}

// Both LODs carry the same three points. Facets in the shoulder fans
// and the divided pennant keep the crown legible from behind and above.
function vanguardMantle(s,p){
  const {panel}=carved(s),sun='#ffe68f',brass='#d68c38',bronze='#8b5227';
  for(const side of [-1,1]){
    const at=(x,y,z)=>[side*x,y,z];
    panel([at(.08,1.08,.14),at(.38,1.25,.15),at(.40,.67,.29),
      at(.31,.22,.40),at(.04,.42,.35)],at(.21,.82,.39),at(.15,.76,.16),
      [sun,p.cloth,p.undercloth,p.cloth,p.shadow],p.undercloth);
    panel([at(.12,1.04,.10),at(.29,1.27,.02),at(.60,1.57,.16),
      at(.55,1.10,.21),at(.40,.94,.19)],at(.36,1.18,-.18),at(.35,1.17,.33),
      [brass,sun,brass,bronze,brass],[sun,brass,sun,brass,bronze]);
    panel([at(.15,1.12,.22),at(.54,1.47,.21),at(.44,1.11,.30),at(.30,1.01,.30)],
      at(.35,1.19,.38),at(.35,1.18,.15),[p.welt,p.cloth,p.shadow,p.cloth],p.shadow);
    panel([at(.30,1.22,-.125),at(.55,1.47,.075),at(.47,1.15,-.09),at(.32,1.06,-.17)],
      at(.40,1.22,-.18),at(.39,1.20,.06),[p.welt,p.cloth,p.undercloth,p.crystal],p.shadow);
  }
  panel([[0,1.76,.13],[.17,1.42,.14],[0,1.11,.16],[-.17,1.42,.14]],
    [0,1.44,-.20],[0,1.39,.41],[sun,brass,bronze,brass],[sun,brass,bronze,sun]);
  for(const side of [-1,1]){
    const z=side===1?.39:-.195;
    panel([[0,1.63,z],[.085,1.43,z],[0,1.24,z],[-.085,1.43,z]],
      [0,1.43,z+side*.08],[0,1.43,z-side*.12],[p.welt,p.cloth,p.crystal,p.crystal],brass);
  }
}
export function castSculpt(s,e,far,tag){
  if(e.vanguard){vanguardMantle(s,e.team===1?dire:radiant);tag(0);}
  if(far){distantCast(s,e,tag);return;}
  const d=e.team===1,r=e.type==='ranged',p=d?dire:radiant,n=9;
  const {section,panel}=carved(s);
  const profile=(rows,tones,sides=n)=>section(rows,sides,tones);
  const hx=r?.015:0,face=r?-.097:-.145;
  const span=r?.204:.259;
  // A long divided habit gives the staff bearer a light silhouette. The
  // shorter escort carries the weight of the cuirass between its front legs.
  profile([[0,.52,.043,span*.73,.132],[0,.67,.052,span*.93,.171],[0,.81,.042,span,.175],[0,.98,.027,span*.99,.172],[0,1.062,.023,span*.7,.125]],[p.iron,p.shadow,r?p.cloth:p.plate,p.iron]);
  if(r){
    casterHabit(s,d,p);
  }else{
    profile([[0,.572,.036,.211,.163],[0,.616,.039,.24,.192],[0,.666,.044,.235,.181]],[p.dark,p.rim]);
    panel([[-.16,.935,-.111],[0,1.00,-.166],[.175,.926,-.125],[.14,.736,-.14],[0,.672,-.146],[-.145,.742,-.142]],
      [0,.835,-.227],[0,.835,-.08],[p.plate,p.plate,p.iron,p.rim,p.plate],p.iron);
    for(const sign of [-1,1]){
      panel([[sign*.015,.972,-.180],[sign*.133,.967,-.124],[sign*.204,.912,-.101],
        [sign*.150,.838,-.162],[sign*.047,.823,-.207]],[sign*.101,.894,-.222],
        [sign*.096,.887,-.119],[p.plate,p.rim,p.iron,p.plate,p.plate],p.iron);
      s.rod(p.rim,[sign*.038,.778,-.210],[sign*.138,.812,-.176],.017,4);
    }
    for(const hand of [-1,1])s.rod(p.rim,[hand*.142,.742,-.151],[hand*.021,.689,-.157],.020,4);
    panel([[-.181,.951,.134],[0,.998,.168],[.19,.949,.135],[.14,.714,.158],[0,.62,.169],[-.143,.716,.151]],
      [0,.827,.244],[0,.836,.137],[p.plate,p.plate,p.shadow,p.rim,p.iron],p.iron);
  }
  const headY=r?1.147:1.117;
  laneFace(s,e.team,r,hx,headY,face);
  if(r){
    casterHood(s,d,p);
  }else{
    embossedHelm(s,d,face);
    for(const side of [-1,1])hornSheath(s,side,d);
  }
  waveInsignia(s,r,d,p,panel);
  tag(0);
  for(const side of [-1,1]){
    const hip=side*.132,knee=side*.154,foot=side*.17;
    s.rod(p.jaw,[hip,.620,.044],[knee,.344,-.061],r?.143:.192,6);
    s.rod(p.skin,[knee,.356,-.050],[foot,.130,.033],r?.132:.155,6);
    if(!far)s.wedge(p.iron,knee,.321,-.061,.153,.151,.151,-.32,Math.PI/4,0,5);
    // The first station is a level sole with a shortened heel and an armoured toe.
    profile([[foot,.009,-.055,.102,.132],[foot,.048,-.049,.110,.151],[foot,.129,-.021,.101,.122],[foot,.155,.024,.082,.08]],[p.dark,p.iron,d?p.rim:p.plate],7);
    tag(side<0?1:2);
  }
  for(const side of [-1,1]){
    if(r){
      casterArm(s,side,d,p);
    }else{
      const shoulder=[side*.216,.945,-.003],elbow=[side*.315,.752,.029],palm=[side*.331,.712,-.211];
      s.rod(p.skin,shoulder,elbow,.177,6);s.rod(p.iron,elbow,palm,.15,6);
      s.ball(p.skin,...palm,.13,.121,.145);
      const cuff=elbow.map((v,i)=>v*.24+palm[i]*.76);
      s.rod(p.rim,cuff,cuff.map((v,i)=>v+(palm[i]-elbow[i])*.10),.154,5);
      shoulderLames(s,side,d);
      if(d)s.cone(p.rim,side*.335,1.040,.086,.078,.194,.079,.61,0,-side*.77,4);
      else s.wedge(p.plate,side*.331,1.006,.076,.121,.081,.167,.02,side*.19,-side*.44,4);
    }
    if(side<0&&!r){
      // Broad relief, not just a rim: the shield reads in front, side, and behind.
      const shield=(u,y,t)=>[-.310+u*.79+t*.49,y-.012,-.165+u*.46-t*.86];
      const outline=d?[[-.18,1.01],[-.105,1.083],[.09,1.061],[.211,.921],[.177,.643],[.08,.489],[-.10,.536],[-.217,.712]]:
        [[-.208,.974],[-.095,1.033],[0,1.123],[.10,1.034],[.199,.976],[.155,.696],[0,.471],[-.15,.687]];
      panel(outline.map(([x,y])=>shield(x,y,.038)),shield(.014,.814,.042),shield(0,.809,-.073),p.iron,p.dark);
      shieldFace(s,shield,d,outline);
    }else if(side>0&&!r){
      // The cleaver's broad face points laterally; both tools remain visible at guard.
      const x=.325;
      s.rod(p.wood,[x,.705,-.118],[x,.755,-.317],.065,5);
      s.box(p.rim,x,.762,-.338,.151,.042,.065,-.14);
      const silhouette=d?[[-.311,.736],[-.43,.789],[-.728,.866],[-.828,.827],[-.766,.657],[-.675,.621],[-.664,.689],[-.529,.677],[-.446,.721]]:
        [[-.321,.731],[-.433,.780],[-.660,.884],[-.805,.976],[-.766,.856],[-.653,.774],[-.498,.716]];
      cleaverFaces(s,silhouette,x,d,panel);
    }else if(side>0&&r){
      const start=[.337,.175,-.145],mid=[.323,.777,-.215],tip=[.335,1.305,-.247];
      s.rod(p.wood,start,mid,.071,7);s.rod(p.wood,mid,tip,.066,7);
      s.wedge(p.rim,.336,.256,-.151,.086,.07,.084,0,0,0,5);
      for(const h of [.59,.819,1.267])s.wedge(p.rim,.328,h,-.143-.068*h,.090,.055,.09,0,0,0,5);
      for(const sign of [-1,1]){
        profile([[.337+sign*.04,1.245,-.246,.051,.048],[.337+sign*.123,1.337,-.243,.052,.049],
          [.337+sign*(d?.168:.106),1.456,-.236,.034,.042],[.337+sign*(d?.125:.055),d?1.531:1.51,-.251,.012,.014]],[p.rim,d?p.iron:p.rim,p.light],5);
      }
      profile([[.337,1.279,-.244,.022,.022],[.337,1.369,-.246,.067,.069],[.337,1.462,-.244,.036,.039],[.337,1.489,-.246,.008,.008]],[p.welt,p.crystal,p.light],6);
    }
    if(side>0&&r)staffFocus(s,p);
    tag(side<0?3:4);
  }
}
