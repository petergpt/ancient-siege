import {Color} from 'three';

// Third-person Scout rifle carry. Rings lie along each existing +Y sleeve
// bone. The hands are in the gun-local bases supplied by alignScoutGrip.
const uniforms=[
  {canvas:'#aab8a1',shadow:'#889681',seam:'#bdc5ae',patch:'#829482',cuff:'#8b987c',
    glove:'#a19b80',leather:'#767563',knuckle:'#b0a68e',stitch:'#c0b99c'},
  {canvas:'#c19977',shadow:'#a17b61',seam:'#cfad87',patch:'#aa8064',cuff:'#a28663',
    glove:'#b49a79',leather:'#887359',knuckle:'#c0a786',stitch:'#d0b991'}
];

// Cross-sections have a subtle offset and alternating crease directions.
// UV length reflects the posed sleeve length, so cloth repeats do not stretch
// up to the shoulder when a unit arm bone is scaled to its actual length.
function sleeve(s,rows,p,side,lower,low){
  const n=low?7:12,verts=s.vertices,indices=s.indices,offset=verts.length/11;
  for(const [j,row] of rows.entries()){
    const [y,rx,rz,xoff,zoff,tilt,tint]=row,color=new Color(p[tint]);
    const rNeighbor=rows[Math.min(j+1,rows.length-1)],lNeighbor=rows[Math.max(0,j-1)];
    const axial=(rNeighbor[1]-lNeighbor[1])/Math.max(.03,rNeighbor[0]-lNeighbor[0]);
    for(let k=0;k<=n;k++){
      const a=k/n*Math.PI*2,co=Math.cos(a),si=Math.sin(a),crease=(1+.036*Math.sin(3*a+2*j));
      const ripple=tilt*Math.cos(a*2+side*(lower?1.1:.45));
      const dim=1+.02*Math.cos(a+j*.47);
      const nx=co/rx,nz=si/rz,ny=-axial/(rx*.36),length=Math.hypot(nx,ny,nz);
      verts.push(xoff+co*rx*crease,y+ripple,zoff+si*rz*crease,nx/length,ny/length,nz/length,
        color.r*dim,color.g*dim,color.b*dim,k/n*(lower?1.28:1.58),y*(lower?1.38:1.48));
    }
  }
  for(let j=1;j<rows.length;j++)for(let k=0;k<n;k++){
    const a=offset+(j-1)*(n+1)+k,b=a+n+1;
    indices.push(a,b,a+1,a+1,b,b+1);
  }
}
function support(s,p,low){
  // The heel sits below the moulding; four bent digits turn up its outside
  // wall. The thumb crosses from the heel to the opposite side of the grip.
  s[low?'ball':'round'](p.glove,.006,-.020,.009,.087,.045,.095,-.17,0,-.14);
  if(!low)s.round(p.leather,.018,-.030,-.005,.063,.027,.083,-.07,0,-.22);
  const zs=[-.037,-.017,.004,.025];
  for(const [i,z] of zs.entries()){
    const t=Math.sin((i+.4)/4*Math.PI),outside=-.016-.005*t,y=.010+.012*t;
    const base=[-.006,-.025,z],bend=[outside,-.009,z-.001],tip=[outside+.003,y,z-.003];
    if(!low)s.rod(p.glove,base,bend,.022,6);
    s.rod(p.knuckle,low?base:bend,tip,low?.019:.0195,low?5:6);
    if(!low)s.ball(p.knuckle,...bend,.022,.023,.018);
    if(!low)s.round(p.leather,tip[0]+.003,tip[1],tip[2],.016,.017,.015,0,0,-.22);
  }
  s.rod(p.glove,[.016,-.021,-.026],[.046,-.015,-.046],.025,7);
  s.rod(p.knuckle,[.046,-.015,-.046],[.058,.001,-.039],.020,6);
  if(!low)s.rod(p.stitch,[-.014,-.026,.034],[-.022,-.015,.009],.004,5);
}
function firing(s,p,low){
  s[low?'ball':'round'](p.glove,.008,-.004,.010,.068,.064,.088,-.20,0,.10);
  if(!low)s.round(p.leather,.024,-.003,.014,.040,.039,.062,-.22,0,.10);
  for(const [i,y] of [.015,-.003,-.019].entries()){
    const z=-.019+i*.001;
    if(!low)s.rod(p.glove,[.015,y,z],[.006,y-.002,z-.015],.021,6);
    s.rod(p.knuckle,low?[.013,y,z]:[.006,y-.002,z-.015],[-.009,y-.003,z-.015],.018,low?4:6);
  }
  // Index and thumb remain attached to this same rigid palm in every pose.
  s.rod(p.knuckle,[.017,.015,-.007],[.012,.018,-.043],.017,6);
  s.rod(p.glove,[-.016,-.002,.022],[-.023,.018,-.007],.023,7);
  if(!low)s.rod(p.stitch,[.030,.013,.027],[.030,.013,-.007],.004,5);
}
export function sculptScoutCarry(s,team,low,finishBone){
  const p=uniforms[team===1?1:0];
  for(const side of [-1,1]){
    const base=side<0?0:3;
    const upper=[
      [0,.064,.066,0,0,0,'patch'],[.12,.077,.079,0,0,.015,'patch'],
      [.29,.074,.073,.002*side,0,.008,'canvas'],[.54,.063,.065,.004*side,.004,.015,'canvas'],
      [.70,.067,.069,.004*side,.005,.021,'canvas'],[.77,.058,.060,.003*side,.002,.017,'shadow'],
      [.87,.063,.064,.002*side,.002,.013,'canvas'],[1,.057,.056,0,0,0,'canvas']
    ];
    const lower=[
      [0,.055,.054,0,0,0,'canvas'],[.10,.064,.059,-.001*side,.003,.018,'canvas'],
      [.20,.052,.050,-.002*side,.003,.026,'shadow'],[.28,.057,.055,-.003*side,.003,.020,'canvas'],
      [.51,.052,.049,-.003*side,.003,.008,'canvas'],[.64,.047,.045,-.002*side,.003,.016,'canvas'],
      [.72,.051,.047,-.001*side,.002,.020,'canvas'],[.77,.040,.039,0,0,.010,'shadow'],
      [.79,.044,.042,0,0,.003,'seam'],[.85,.045,.042,0,0,.003,'cuff'],
      [.94,.040,.038,0,0,.007,'cuff'],[.96,.036,.034,0,0,.003,'shadow'],[1,.032,.030,0,0,0,'glove']
    ];
    sleeve(s,low?upper.filter((_,i)=>[0,1,2,6,7].includes(i)):upper,p,side,false,low);
    s.ball(p.canvas,0,.994,0,.108,.24,.102);finishBone(base);
    sleeve(s,low?lower.filter((_,i)=>[0,1,4,7,9,11,12].includes(i)):lower,p,side,true,low);
    s.ball(p.cuff,0,.985,0,.068,.14,.065);finishBone(base+1);
    if(side<0)support(s,p,low);else firing(s,p,low);
    finishBone(base+2);
  }
}
