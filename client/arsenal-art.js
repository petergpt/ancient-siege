function inlayFace(s,colour,points){
  for(let i=1;i+1<points.length;i++)s.clothFace(colour,points[0],points[i],points[i+1],true,[0,0,0]);
}

// Five cut leaves on the Rampart arms. Callers place the same stamp on a
// magazine well or a striker plate in the existing part's local coordinates.
export function rampartStamp(face){
  face('#ffdf83',[[0,.52],[.125,.28],[0,-.085],[-.125,.28]]);
  for(const side of [-1,1]){
    face(side<0?'#ffda76':'#efac39',[[.48*side,.49],[.344*side,.095],[.075*side,-.13],[.185*side,.288]]);
    face('#ffda76',[[.355*side,-.08],[.065*side,-.215],[.042*side,-.47],[.263*side,-.29]]);
  }
}

// Inlays belong to the moving slide, including when the last round holds it
// open. Only the side facing the right-handed player needs the long inset.
export function slideInlays(s,heavy){
  const x=heavy?-.03035:-.02535,front=heavy?-.195:-.136;
  function side(colour,depth,outline){
    inlayFace(s,colour,outline.map(([z,y])=>[x-depth,y,z]));
  }
  const navy='#203e52';
  side(navy,0,[[front,.017],[front-.009,.029],[front-.002,.038],[-.049,.038],[-.037,.030],[-.049,.017]]);
  side(heavy?'#ffd065':'#26c9c1',.00035,[[front+.003,.026],[front+.009,.035],[-.059,.035],[-.051,.026]]);
  side('#a2bfcc',.00035,[[front+.014,.020],[front+.022,.023],[-.059,.023],[-.054,.020]]);
  for(let i=0;i<3;i++){
    const z=front+.017+i*.009;
    side(navy,.00065,[[z,.024],[z-.004,.037],[z,.037],[z+.004,.024]]);
  }
  const rear=(tone,d,outline)=>inlayFace(s,tone,outline.map(([a,b])=>[a,.030+b,.0255+d]));
  rear(navy,.00025,[[-.015,-.007],[-.012,-.010],[.012,-.010],[.015,-.007],[.015,.007],[.012,.010],[-.012,.010],[-.015,.007]]);
  rampartStamp((tone,points)=>rear(tone,.0006,points.map(([a,b])=>[a*.014,b*.014])));
}

// Long guns share a receiver, but their handguards have different widths and
// profiles. This replaces their old rectangular text plane in the held scene.
const guards={
  carbine: [-.347,-.231,.0434,'#7ed5ba'],
  smg:     [-.285,-.178,.0424,'#46cfca'],
  marksman:[-.390,-.225,0,'#30cfc8'],
  scatter: [-.301,-.222,0,'#e58157'],
  support: [-.347,-.270,.0584,'#ffd064']
};
export function receiverInlays(s,kind){
  const [front,back,depth,enamel]=guards[kind],navy='#1e3b50';
  function panel(tint,x,outline){
    inlayFace(s,tint,outline.map(([z,y])=>[-x,y,z]));
  }
  panel(navy,.0390,[[-.156,-.004],[-.061,-.004],[-.077,-.026],[-.116,-.042],[-.156,-.042]]);
  rampartStamp((tint,shape)=>panel(tint,.0394,shape.map(([u,v])=>[-.131+.036*u,-.023+.031*v])));
  panel(navy,.03935,[[-.154,.031],[-.142,.049],[-.065,.049],[-.052,.037],[-.065,.027],[-.142,.027]]);
  panel('#aac1cb',.03975,[[-.144,.035],[-.137,.044],[-.078,.044],[-.071,.035]]);
  panel('#ffcd61',.0401,[[-.082,.033],[-.082,.040],[-.063,.040],[-.063,.033]]);
  // The round barrel guards are octagonal. Follow the two sloped flats.
  const mid=kind==='support'?.032:.042;
  function band(tint,d,outline){
    inlayFace(s,tint,outline.map(([z,v])=>{
      const y=mid+v;
      return [-(depth||.045-.414214*(y-.020))-d,y,z];
    }));
  }
  band(navy,0,[[front,0],[front+.009,.009],[back-.009,.009],[back,0],[back-.009,-.009],[front+.009,-.009]]);
  band(enamel,.0004,[[front+.008,.001],[front+.014,.006],[back-.014,.006],[back-.008,-.003],[front+.012,-.003]]);
  const cuts=kind==='scatter'?3:kind==='support'?4:5;
  for(let i=0;i<cuts;i++){
    const z=front+.014+(back-front-.025)*(i+.25)/cuts;
    band(navy,.0008,[[z,-.005],[z-.004,.003],[z+.001,.003],[z+.005,-.005]]);
  }
}

// Eight-sided extrusions give broad camera-facing hardware a chamfer that
// follows the light during a draw or reload. Width, rise and depth are metres.
export function chamfer(s,color,x,y,front,back,width,rise,bevel) {
  const w=width/2,h=rise/2,b=Math.min(bevel,w,h);
  const path=[[-w+b,-h],[w-b,-h],[w,-h+b],[w,h-b],[w-b,h],[-w+b,h],[-w,h-b],[-w,-h+b]];
  for(let i=0;i<path.length;i++){
    const a=path[i],n=path[(i+1)%path.length];
    const af=[x+a[0],y+a[1],front],nf=[x+n[0],y+n[1],front];
    const ab=[af[0],af[1],back],nb=[nf[0],nf[1],back];
    s.clothFace(color,af,nf,nb,true);s.clothFace(color,af,nb,ab,true);
    s.clothFace(color,[x,y,front],nf,af,true);s.clothFace(color,[x,y,back],ab,nb,true);
  }
}

export function weaponFinish(s,kind,team){
  const shell=team===1?'#937357':'#73877b',rim=team===1?'#c39f75':'#a8b7a6';
  const carbon='#394244',metal='#606d70',dark='#263137';
  if(kind==='pistol'||kind==='heavy'){
    const heavy=kind==='heavy',z=heavy?-.213:-.171;
    chamfer(s,heavy?metal:shell,0,.029,z,.022,heavy?.059:.052,heavy?.062:.052,.008);
    // The exposed rear face has a recessed striker and distinct sight ears.
    s.box(carbon,0,.030,.024,.041,.024,.007);
    for(const sign of [-1,1]){
      s.wedge(dark,sign*.019,.064,.011,.016,.023,.028,0,.18,0,5);
      s.box(rim,sign*.019,.067,.024,.008,.007,.004);
      for(let i=0;i<4;i++)s.box(dark,sign*(heavy?.029:.026),.033,-.017-i*.007,.004,.025,.003,-.28);
      s.box(shell,sign*.024,-.071,.013,.012,.063,.042,.15);
    }
    s.wedge(dark,0,.063,z+.028,.015,.015,.022,0,0,0,5);
    s.box(rim,0,.071,z+.034,.008,.005,.009);
    if(heavy){
      chamfer(s,carbon,0,-.015,z+.005,-.068,.053,.038,.007);
      s.box(rim,-.026,.041,-.120,.005,.009,.055);
    }
    return;
  }
  chamfer(s,carbon,0,.031,.102,.218,.081,.060,.014);
  chamfer(s,team===1?'#534c3f':'#40534d',0,.057,.105,.208,.073,.027,.010);
  // Rubber ribs and a rear shoulder seam break up the stock in the held view.
  for(const z of [.116,.133,.150,.167,.184,.201])chamfer(s,'#343f3d',0,.068,z-.003,z+.003,.059,.009,.004);
  chamfer(s,carbon,0,-.027,.219,.248,.077,.119,.015);
  chamfer(s,'#34403d',0,-.025,.247,.252,.068,.090,.012);
  for(const y of [-.054,-.036,-.018,0])chamfer(s,'#47524f',0,y,.251,.254,.050,.006,.003);
  s.box(rim,-.039,.038,.149,.003,.005,.030);
  if(kind==='rifle')return;
  switch(kind){
    case 'smg':
      chamfer(s,shell,0,.027,-.301,-.161,.084,.076,.011);
      s.wedge(dark,0,-.062,-.240,.057,.113,.065,.21,0,0,7);
      break;
    case 'carbine':
      chamfer(s,shell,0,.025,-.392,-.207,.079,.074,.012);
      for(const sign of [-1,1])s.box(rim,sign*.041,.045,-.290,.004,.009,.125);
      break;
    case 'scatter':
      s.cyl(shell,0,-.021,-.384,.095,.179,.095,Math.PI/2,0,0,10);
      for(const z of [-.32,-.35,-.38,-.41,-.44])s.cyl(dark,0,-.021,z,.102,.012,.102,Math.PI/2,0,0,10);
      s.rod(metal,[0,-.030,-.47],[0,-.030,-.63],.043,8);
      break;
    case 'marksman':
      for(const z of [-.112,-.012])s.cyl(dark,0,.132,z,.091,.022,.091,Math.PI/2,0,0,12);
      s.cyl(metal,0,.180,-.062,.043,.038,.043,0,0,0,8);
      s.cyl('#3a5962',0,.133,.037,.063,.006,.063,Math.PI/2);
      s.cyl(rim,0,.132,-.229,.108,.012,.108,Math.PI/2,0,0,12);
      break;
    case 'support':
      chamfer(s,shell,0,.023,-.393,-.232,.108,.098,.018);
      for(const sign of [-1,1]){
        s.rod(carbon,[sign*.045,-.012,-.426],[sign*.054,-.056,-.609],.024,6);
        s.box(metal,sign*.055,.032,-.308,.006,.019,.082);
      }
      s.rod(carbon,[0,.06,-.217],[0,.12,-.232],.025,6);
      s.rod(carbon,[0,.12,-.232],[0,.12,-.321],.025,6);
      s.rod(carbon,[0,.12,-.321],[0,.06,-.333],.025,6);
      break;
  }
}

export function utilityTrim(s,kind,team){
  const binding=team===1?'#a07c56':'#819583';
  if(kind==='smoke'){
    for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
      s.box(binding,.081*Math.sin(angle),-.016,.081*Math.cos(angle),.035,.116,.009,0,angle);
    }
  }else if(kind==='flare'){
    s.cyl('#d8bc89',0,-.008,0,.088,.043,.088,0,0,0,8);
    s.cyl('#584d48',0,-.049,0,.089,.014,.089,0,0,0,8);
  }else if(kind==='orb'){
    s.ring('#a999bb',0,0,0,.225,.225,.225,Math.PI/3,-Math.PI/6);
  }
}
