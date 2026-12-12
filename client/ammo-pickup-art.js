// Meter-scale open ammunition carrier. The whole case, stencil and contents
// share one baked mesh and follow the pickup's existing world transform.
const caseWall='#526b63',caseShade='#344944',rim='#aab3a0',liner='#273631';
function loop(width,depth,y,cut){
  const x=width/2,z=depth/2;
  return [[-x+cut,y,-z],[x-cut,y,-z],[x,y,-z+cut],[x,y,z-cut],[x-cut,y,z],[-x+cut,y,z],[-x,y,z-cut],[-x,y,-z+cut]];
}
function band(s,lower,upper,colors){
  const mid=[0,(lower[0][1]+upper[0][1])/2,0];
  for(let i=0;i<lower.length;i++){
    const next=(i+1)%lower.length,tint=colors[i%colors.length];
    s.clothFace(tint,lower[i],upper[i],lower[next],true,mid);
    s.clothFace(tint,lower[next],upper[i],upper[next],true,mid);
  }
}
function lid(s){
  // Positive v travels up the open lid. Both faces carry the same stencil
  // so the existing slow pickup turn can show either broad side.
  const face=(u,v,depth)=>[u,.151+.914*v-.406*depth,.141+.406*v+.914*depth];
  const p=[[-.248,0],[.248,0],[.280,.03],[.280,.197],[.245,.238],[-.245,.238],[-.280,.197],[-.280,.03]];
  const center=face(0,.12,0);
  for(const d of [-.014,.014])for(let i=0;i<p.length;i++){
    const j=(i+1)%p.length,side=d<0?'#4b625a':'#485e57';
    s.clothFace(side,face(0,.12,d),face(...p[i],d),face(...p[j],d),true,center);
  }
  for(let i=0;i<p.length;i++){
    const j=(i+1)%p.length,a=face(...p[i],-.014),b=face(...p[j],-.014),c=face(...p[i],.014),e=face(...p[j],.014);
    s.clothFace(rim,a,b,c,true,center);s.clothFace(rim,c,b,e,true,center);
  }
  function plate(c,points,d){
    const q=points.map(([u,v])=>face(u,v,d)),ctr=q.reduce((sum,point)=>sum.map((v,i)=>v+point[i]/q.length),[0,0,0]);
    for(let i=0;i<q.length;i++)s.clothFace(c,ctr,q[i],q[(i+1)%q.length],true,center);
  }
  for(const side of [-1,1]){
    plate('#273e37',[[-.135,.047],[-.115,.026],[.118,.026],[.138,.047],[.138,.191],[.112,.216],[-.11,.216],[-.135,.191]],side*.017);
    for(const u of [-.046,.046]){
      // Broad paired tips, rimmed bottoms and a single dark gap remain
      // discernible on the two original standing pickup approaches.
      plate('#ecdbab',[[u-.030,.078],[u+.030,.078],[u+.030,.150],[u+.018,.161],[u,.193],[u-.018,.161],[u-.030,.150]],side*.020);
      plate('#ecdbab',[[u-.035,.049],[u+.035,.049],[u+.035,.066],[u-.035,.066]],side*.020);
    }
    for(const u of [-.210,.210])plate('#97a493',[[u-.011,.065],[u+.011,.065],[u+.011,.178],[u-.011,.178]],side*.018);
  }
}
// The tray holds one sealed reload packet per published charge. The slots
// have fixed positions, so a second player sees the remaining packet stay put.
const pockets=[[-.123,-.070],[.123,-.070],[-.123,.078],[.123,.078]];
function addPacket(s,x,z){
  const shifted=(w,d,y,cut)=>loop(w,d,y,cut).map(([u,h,v])=>[x+u,h,z+v]);
  const low=shifted(.196,.119,.149,.016),seam=shifted(.203,.125,.210,.018),cap=shifted(.185,.111,.240,.025);
  const center=[x,.190,z];
  for(const [a,b,tone,corner] of [[low,seam,'#a58c5c','#796a48'],[seam,cap,'#cbb581','#b2a077']]){
    for(let i=0;i<8;i++){
      const next=(i+1)%8,tint=i%2?corner:tone;
      s.clothFace(tint,a[i],b[i],a[next],true,center);
      s.clothFace(tint,a[next],b[i],b[next],true,center);
    }
  }
  for(let i=0;i<8;i++)s.clothFace('#d8c697',[x,.240,z],cap[i],cap[(i+1)%8],true,center);
  // The dark cloth binding meets the sides below the raised paper seam.
  s.box('#4d6356',x-.038,.194,z,.036,.095,.128);
  s.box('#e3d3a2',x+.051,.241,z,.037,.004,.070);
}
function sculptAmmoCarrier(s,count){
  // The lower skid extends through the pre-existing 5.5 cm visual bob.
  // Its upper edge and four clipped corners keep a short contact silhouette.
  const foot=loop(.56,.36,-.061,.044),edge=loop(.594,.393,.031,.048),belt=loop(.614,.411,.117,.052),top=loop(.605,.404,.150,.052);
  band(s,foot,edge,[caseShade,'#42534b']);band(s,edge,belt,[caseWall,'#778576',caseWall,'#66776b']);band(s,belt,top,[rim,'#809081']);
  s.box(liner,0,.131,-.001,.527,.035,.326);
  for(const side of [-1,1]){
    s.box('#697b69',side*.27,.144,0,.026,.025,.285);
    s.box('#1f302e',side*.214,.086,-.204,.099,.079,.018);
    s.box('#aeb3a1',side*.214,.097,-.213,.052,.051,.014);
    s.rod('#899784',[side*.208,.150,.158],[side*.119,.150,.158],.041,8);
  }
  if(count===null){
    // Old recordings can omit charge. A covered liner conveys the case's
    // identity while leaving its contents unspecified.
    s.box('#596c5b',0,.151,-.005,.498,.026,.288);
    s.box('#8f9c7e',0,.167,-.065,.437,.009,.019);
  }else{
    for(let i=0;i<count;i++)addPacket(s,...pockets[i]);
  }
  lid(s);
}

export function mountAmmoCarrier(group,part,charge){
  let shown,mesh;
  group.userData.setAmmoCharge=value=>{
    const count=Number.isInteger(value)&&value>=0&&value<=pockets.length?value:null;
    if(count===shown)return;
    shown=count;
    const variant=part('camp-ammo-carrier-'+(count??'covered'),s=>sculptAmmoCarrier(s,count));
    if(mesh){mesh.geometry=variant.geometry;return;}
    mesh=variant;group.add(mesh);
  };
  group.userData.setAmmoCharge(charge);
}
