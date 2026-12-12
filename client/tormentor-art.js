// The ground sockets, rotating shell, inner prism and public charge dial keep
// separate transforms. All six shell windows look into the same moving heart.
const TAU = 2 * Math.PI;
const mix = (a,b,t) => a.map((v,i) => v + (b[i]-v)*t);
const polar = (a,r,h) => [Math.sin(a)*r,h,Math.cos(a)*r];

function quad(s,tint,a,b,c,d) {
  s.clothFace(tint,a,b,c,true);
  s.clothFace(tint,a,c,d,true);
}

function anchors(s) {
  const top=['#748489','#667586','#64767c','#827d86'];
  const base=['#3d4851','#434b5b','#35444b','#4a4a57'];
  // Each shoe rests directly on the ground. Its inward lip catches the light
  // over a recessed well. Wide joints separate the individual stone blocks.
  for(let i=0;i<8;i++) {
    const a=i*TAU/8+.1,b=(i+1)*TAU/8+.047;
    const h=.17+.026*(i%3),r=1.17-.024*(i%2);
    const toeA=polar(a,r,.0),toeB=polar(b,r,.0);
    const edgeA=polar(a,r+.026,h-.055),edgeB=polar(b,r+.026,h-.055);
    const crownA=polar(a,r-.066,h),crownB=polar(b,r-.066,h);
    const innerA=polar(a,.64,h-.033),innerB=polar(b,.64,h-.033);
    quad(s,base[i%4],toeA,toeB,edgeB,edgeA);
    quad(s,'#899494',edgeA,edgeB,crownB,crownA);
    quad(s,top[i%4],crownA,crownB,innerB,innerA);
    quad(s,base[i%4],innerA,innerB,polar(b,.61,.02),polar(a,.61,.02));
    // Short mineral inlays follow the cut top of each socket.
    const inlay=(t,f)=>mix(mix(innerA,crownA,t),mix(innerB,crownB,t),f)
      .map((v,axis)=>axis===1?v+.002:v);
    const patina=i%3?'#597c87':'#779b9c';
    quad(s,patina,inlay(.25,.36),inlay(.28,.42),inlay(.71,.61),inlay(.68,.55));
    quad(s,patina,inlay(.65,.41),inlay(.66,.47),inlay(.38,.60),inlay(.37,.54));
    if(i%2) {
      const angle=(a+b)/2;
      const at=(y,r,u)=>[
        Math.sin(angle)*r+Math.cos(angle)*u,y,
        Math.cos(angle)*r-Math.sin(angle)*u
      ];
      // Tapered talons give the floating mass a visible point of attachment.
      const l=at(h,1.10,-.18),r0=at(h,1.10,.18),back=at(h,.70,0);
      const lw=at(.53,1.00,-.14),rw=at(.53,1.00,.14),ridge=at(.59,1.11,0);
      const tip=at(1.17,.80,-.025);
      quad(s,'#53636e',l,lw,ridge,at(h,1.16,0));
      quad(s,'#78818d',at(h,1.16,0),ridge,rw,r0);
      quad(s,'#343f4e',back,r0,rw,lw);
      const front=at(h,1.16,0);
      const bevel=(u,v)=>mix(mix(l,front,u),mix(lw,ridge,u),v);
      quad(s,'#99a09b',bevel(.0,.32),bevel(1,.32),bevel(1,.41),bevel(.0,.44));
      s.clothFace('#a3a1a2',lw,tip,ridge,true);
      s.clothFace('#626b7d',ridge,tip,rw,true);
      s.clothFace('#404a58',rw,tip,lw,true);
    }
  }
  s.cyl('#343d51',0,.059,0,1.19,.09,1.19,0,0,0,12);
  s.wedge('#4f687b',0,.136,0,.58,.12,.58,0,.25,0,6);
}

// View a cube down its body diagonal. Three upper and three lower faces meet
// at the two points. Each broad bevel surrounds an open, recessed window.
function prismPoint(x,y,z) {
  const k=.60;
  return [k*(x-z)*.707107,k*(x+y+z)*.577350,k*(-x+2*y-z)*.408248];
}

function casing(s) {
  const corners=[
    [[1,1,1],[1,1,-1],[1,-1,-1],[1,-1,1]],
    [[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]],
    [[-1,1,1],[-1,-1,1],[1,-1,1],[1,1,1]],
    [[-1,-1,-1],[-1,1,-1],[-1,1,1],[-1,-1,1]],
    [[1,-1,1],[1,-1,-1],[-1,-1,-1],[-1,-1,1]],
    [[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,-1]]
  ];
  const edges=['#929ba7','#b7bcc3','#808899','#7a8290'];
  const enamel=['#426578','#50667e','#766d88','#366378','#555a73','#6b607d'];
  for(const [face,vertices] of corners.entries()) {
    const outer=vertices.map(p=>prismPoint(...p));
    const center=outer.reduce((sum,p)=>sum.map((v,j)=>v+.25*p[j]),[0,0,0]);
    function contour(keep,lift) {
      return outer.map(p=>mix(center,p,keep).map((v,j)=>v+center[j]*lift));
    }
    const chamfer=contour(.88,.038),glass=contour(.71,.038),inset=contour(.64,-.074);
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      quad(s,edges[(i+face)%4],outer[i],outer[j],chamfer[j],chamfer[i]);
      quad(s,enamel[face],chamfer[i],chamfer[j],glass[j],glass[i]);
      if(i%2===face%2) {
        const mark=(u,v)=>mix(mix(chamfer[i],chamfer[j],u),mix(glass[i],glass[j],u),v)
          .map((c,k)=>c+center[k]*.003);
        quad(s,'#848e9e',mark(.22,.25),mark(.35,.25),mark(.32,.51),mark(.20,.51));
      }
      quad(s,i%2?'#465461':'#a3b8c0',glass[i],glass[j],inset[j],inset[i]);
    }
    // The two remaining corners hold cleanly separated inlaid plates. Their
    // open diagonal makes the brighter, independently pulsing core visible.
    for(const i of [0,2]) {
      const p=inset[i],l=mix(p,inset[(i+3)%4],.53),r=mix(p,inset[(i+1)%4],.39);
      s.clothFace(i?'#416276':'#77929e',p,l,r,true);
      s.clothFace('#8fb2b9',l,mix(l,r,.48),mix(l,p,.09),true);
    }
  }
  // Short shield scales extend the shootable middle body's silhouette. Gaps
  // between the four sets leave the amber charge sectors readable from a lip.
  for(let i=0;i<4;i++) {
    const a=i*TAU/4+.28;
    const p=(u,r,h)=>[Math.sin(a)*r+Math.cos(a)*u,h,Math.cos(a)*r-Math.sin(a)*u];
    const lo=p(0,.92,-.42),l=p(-.26,1.03,.00),tip=p(-.06,.99,.45),r=p(.24,1.03,.05),ridge=p(0,1.22,.08);
    s.clothFace('#547087',lo,l,ridge,true);
    s.clothFace('#8696a8',l,tip,ridge,true);
    s.clothFace('#9c9daf',tip,r,ridge,true);
    s.clothFace('#505975',r,lo,ridge,true);
    s.clothFace('#42505d',lo,r,tip,true);
    s.clothFace('#384654',lo,tip,l,true);
  }
}

function prismHeart(s) {
  // Cold light comes from planes of different values. The centre remains
  // legible when the orbit rocks and when the legal charge opens the ring.
  const top=[0,.82,0],bottom=[0,-.80,0];
  const side=['#85d4df','#75c3d2','#689aaf','#b6e4e3','#78bdc6','#72a1c1'];
  const light=['#ceeeeb','#9bdbde','#86becb','#a7e7e6','#99c9da','#bae4e1'];
  for(let i=0;i<6;i++) {
    const a=i*TAU/6+.13,b=(i+1)*TAU/6+.13;
    const l=polar(a,.68,.10),r=polar(b,.68,.10);
    const lowL=polar(a+.09,.47,-.33),lowR=polar(b+.09,.47,-.33);
    s.clothFace(light[i],top,l,r,true);
    s.clothFace(side[i],l,lowL,r,true);
    s.clothFace(side[(i+2)%6],r,lowL,lowR,true);
    s.clothFace('#4b7c98',bottom,lowR,lowL,true);
  }
}

export function buildTormentor(group,part,solid,unlit,makeChargeRing) {
  const base=part('chasm-tormentor-anchors',anchors,solid);
  base.name='Tormentor stone anchors';
  const orbit=part('chasm-tormentor-casing',casing,solid);
  orbit.name='Tormentor bevelled shell';
  const heart=part('chasm-tormentor-glass',prismHeart,unlit);
  heart.name='Tormentor prism';
  orbit.position.y=2.09;
  heart.position.y=2.13;
  const charge=makeChargeRing();
  charge.position.y=2.22;
  group.add(base,orbit,heart,charge);
  Object.assign(group.userData,{base,orbit,heart,charge});
  return group;
}
