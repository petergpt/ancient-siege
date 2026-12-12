// An asymmetric bundle of four reserve cells reads from either bank while the
// public pickup turns. Its empty mounting tray remains after collection.
export function supplyTray(box) {
  box(0,.050,0,1.28,.100,.88,'#364743');
  box(0,.112,0,1.02,.040,.70,'#222f31');
  for(const end of [-1,1]) {
    box(end*.580,.105,0,.105,.125,.89,'#758a7a');
    box(0,.112,end*.386,1.03,.055,.055,'#596f67');
    for(const side of [-1,1])box(side*.46,.141,end*.35,.08,.018,.08,'#a2aa91');
  }
}

export function supplyCarrier(add) {
  for(const [x,z,h] of [[-.18,-.125,.43],[.18,-.125,.46],[-.18,.125,.53],[.18,.125,.40]]) {
    add('rod','#4a6d63',x,.76+h*.5,z,.218,h,.218);
    add('point','#d5e4c9',x,.785+h,z,.225,.19,.225);
    add('rod','#a0c4a8',x,.805,z,.225,.07,.225);
  }
  add('block','#2b4442',0,.698,0,.69,.245,.53);
  add('block','#5d927b',0,.765,0,.712,.081,.553);
  for(const side of [-1,1]) {
    add('block','#a9c9aa',side*.245,.673,0,.04,.175,.542);
    add('block','#b1c8ac',0,.668,side*.268,.19,.027,.013);
  }
}

// A folded enamel field, brass rim, and central cabochon. The two faces have
// actual thickness and share the same contour when the collectible turns.
export function aegisReward(s) {
  const outline=[[-.32,1.22],[-.16,1.19],[0,1.34],[.16,1.19],[.32,1.22],[.30,.92],[.19,.70],[0,.48],[-.19,.70],[-.30,.92]];
  for(const face of [-1,1]){
    const peak=[0,.99,face*.112];
    for(let i=0;i<outline.length;i++){
      const a=outline[i],b=outline[(i+1)%outline.length];
      const outer=[a[0],a[1],face*.040],next=[b[0],b[1],face*.040];
      const inner=[a[0]*.85,.94+(a[1]-.94)*.87,face*.060];
      const innerNext=[b[0]*.85,.94+(b[1]-.94)*.87,face*.060];
      s.clothFace(i%3?'#cfab69':'#efcc88',outer,next,inner);
      s.clothFace('#b28b53',inner,next,innerNext);
      s.clothFace(i<5?'#438f79':'#356f69',peak,inner,innerNext);
      if(face===1){s.clothFace('#675b45',outer,next,[a[0],a[1],-.04]);s.clothFace('#675b45',next,[b[0],b[1],-.04],[a[0],a[1],-.04]);}
    }
    s.ball('#b3e4c8',0,.98,.106*face,.18,.27,.08);
    for(const side of [-1,1])s.rod('#c9ab75',[side*.07,.85,.084*face],[side*.20,1.09,.071*face],.026,5);
  }
}

// The bell, bound knuckle and narrow grip share a bent silhouette. The inset
// dark mouth stays readable when viewed end-on in either lighting phase.
export function hornReward(s) {
  const knots=[[-.31,.86,0],[-.27,.68,0],[-.17,.57,0],[-.02,.55,0],[.12,.64,0],[.22,.79,0]];
  const widths=[.050,.082,.119,.166,.228];
  for(let i=0;i<widths.length;i++)s.rod(i<2?'#77594a':'#c0ab82',knots[i],knots[i+1],widths[i],10);
  s.rod('#b58c49',[-.20,.611,0],[-.166,.57,0],.123,10);
  s.cyl('#c8a461',.22,.79,0,.284,.079,.284,0,0,-.58,12);
  s.cyl('#392d2c',.242,.826,0,.222,.012,.222,0,0,-.58,12);
  for(const side of [-1,1])s.rod('#8a6354',[side*.042-.057,.553,.054],[side*.045-.111,.633,.055],.025,5);
}

export function socketCradle(s) {
  const corners=[[-.32,-.34],[.32,-.34],[.32,.34],[-.32,.34]];
  s.wedge('#263a3c',0,.157,0,.99,.090,.99,0,Math.PI/4,0,8);
  s.box('#608384',0,.195,0,.71,.038,.75);
  s.box('#2e4546',0,.217,0,.53,.016,.57);
  for(const [x,z] of corners) {
    s.box('#8d835f',x,.215,z,.09,.046,.105);
    s.box('#b9b493',x*.79,.219,z,.086,.019,.021);
  }
}
