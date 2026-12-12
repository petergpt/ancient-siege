// Original carvings for the six 7.42 inner-tower profiles. Local +Z faces the
// oncoming lane. All shell fragments ride the building's existing health state.
const tau=Math.PI*2;
const materials=[
  {foot:'#7c8674',bed:'#8c917b',stone:'#c2c6ac',wall:['#d1d3bb','#bec1aa','#d0cfb7','#b7bea9'],light:'#e2e3ce',edge:'#c7ad73',trim:'#998966',metal:'#697e78',dark:'#435b58',glaze:'#80afa8',glass:'#8cd9db',spark:'#d1f7eb'},
  {foot:'#443e47',bed:'#4b4149',stone:'#655864',wall:['#625360','#5a4c58','#6a5c63','#594b56'],light:'#8d7881',edge:'#ae7451',trim:'#885347',metal:'#3f3942',dark:'#352c38',glaze:'#ab4e40',glass:'#fa8150',spark:'#ffd39a'}
];
// The hooded Radiant sentinel is dressed in warm limestone. The painted bays
// use the existing ashlar faces, so mortar, chipped edges and shutter stay separate.
const sentinelStone={
  foot:'#656c59',bed:'#6c7264',stone:'#b7af92',wall:['#c8bea1','#afa78f','#c4bfa4','#a9ac92'],
  light:'#ded1ac',edge:'#b69a61',trim:'#87734b',metal:'#5b6b5e',dark:'#3e5249',
  glaze:'#577c6d',glass:'#80b1a9',spark:'#cae0c8'
};
const bayWidths=[.43,.43,.40,.27,.11];
function sentinelBay(angle,row,stone){
  // Each of the four pointed bays stands between two of the existing buttresses.
  const quarter=Math.PI*.5;
  const offset=((angle+quarter*.5)%quarter-quarter*.5)/(quarter*.5);
  const distance=Math.abs(offset),width=bayWidths[row];
  if(row===4 && distance<.14)return '#bba572';
  if(distance<width)return offset<0?'#57756a':'#667f6c';
  if(distance<width+.15)return '#d3c49e';
  return stone;
}
export function innerTower(team,tier){
  const sentinel=team===0&&tier===2;
  const faces=[],p=sentinel?sentinelStone:materials[team];
  const tri=(a,b,c,tone)=>faces.push([a,b,c,tone]);
  const addQuad=(a,b,c,d,tone)=>{tri(a,b,d,tone);tri(d,b,c,tone);};
  const at=(a,r,y)=>[r*Math.sin(a),y,r*Math.cos(a)];
  function loft(rows,sides,stagger,tones){
    const rings=rows.map(([x,y,z,w,d])=>Array.from({length:sides},(_,i)=>[x+w*Math.sin(stagger+i*tau/sides),y,z+d*Math.cos(stagger+i*tau/sides)]));
    for(let j=1;j<rows.length;j++)for(let i=0;i<sides;i++){
      const k=(i+1)%sides,a=rings[j-1],b=rings[j];addQuad(a[i],a[k],b[k],b[i],tones[Math.min(j-1,tones.length-1)]);
    }
    const tip=rows.at(-1).slice(0,3),top=rings.at(-1);
    for(let i=0;i<sides;i++)tri(top[i],top[(i+1)%sides],tip,tones.at(-1));
  }
  function course(y,h,base,lip,c,n=16){loft([[0,y,0,base,base],[0,y+h,0,lip,lip]],n,Math.PI/n,[c]);}
  function diamond(a,y,w,h,r,tone){
    const end=(across,lift,rr)=>[Math.sin(a)*rr+Math.cos(a)*across,y+lift,Math.cos(a)*rr-Math.sin(a)*across];
    const top=end(0,h,r),right=end(w,0,r),bottom=end(0,-h,r),left=end(-w,0,r),ridge=end(0,0,r+.09);
    tri(left,top,ridge,tone);tri(top,right,ridge,p.light);tri(right,bottom,ridge,p.trim);tri(bottom,left,ridge,tone);
  }
  function sweep(points,sides,colors){loft(points,sides,Math.PI/sides,colors);}
  const key=tier===4?1.48:tier===3?1.44:1.36;
  course(.02,.22,key,key,p.foot,10);course(.24,.13,key+.006,key-.08,p.trim,10);course(.37,.22,key-.08,1.18,p.stone,10);
  // Mortar and staggered broad ashlar meet the original 1.18 m solid at a
  // player's eye. The shield seam sits clear around the dressed courses.
  course(.52,2.57,1.181,1.181,p.bed,48);
  for(let row=0;row<5;row++){
    const y=.55+row*.493;
    for(let i=0;i<10;i++){
      const start=(i+.5*(row%2))*tau/10+.008,end=start+tau/10-.025,r=1.188;
      for(let j=0;j<5;j++){
        const a=start+(end-start)*j/5,b=start+(end-start)*(j+1)/5;
        const block=p.wall[(i+row*3)%4];
        const stone=sentinel?sentinelBay((a+b)*.5,row,block):block;
        addQuad(at(a,r,y+.018),at(b,r,y+.018),at(b,r,y+.43),at(a,r,y+.43),stone);
        addQuad(at(a,r,y+.43),at(b,r,y+.43),at(b,r-.009,y+.455),at(a,r-.009,y+.455),p.stone);
      }
    }
  }
  // The corner stones change course width and buttress angle with the tier.
  const ribs=tier===4?5:4;
  for(let j=0;j<ribs;j++){
    const a=(j+.5)*tau/ribs,sy=Math.sin(a),cz=Math.cos(a),rd=tier===4?1.21:1.16;
    sweep([[sy*1.14,.47,cz*1.14,.24,.23],[sy*rd,1.37,cz*rd,.165,.18],[sy*1.13,2.78,cz*1.13,.13,.13],[sy*1.09,3.18,cz*1.09,.25,.23]],5,[p.foot,p.stone,p.light]);
    diamond(a,1.66,.115,.28,rd+.135,p.edge);
  }
  course(2.88,.19,1.18,1.31,p.trim);course(3.07,.17,1.34,1.34,p.light);course(3.24,.20,1.33,1.08,p.metal);
  if(!team){
    if(tier===2){
      // One hooded sentinel. The brow and long prow face the arriving wave.
      sweep([[0,3.34,0,.89,.84],[0,3.74,-.08,.96,.80],[0,4.35,-.20,.77,.68],[0,4.93,-.15,.63,.53],[0,5.52,-.25,.56,.52],[0,5.95,-.42,.23,.23]],8,[p.stone,p.light,p.stone,p.glaze,p.light]);
      sweep([[0,4.55,.31,.52,.36],[0,4.94,.72,.55,.58],[0,5.24,.64,.64,.39],[0,5.48,.31,.47,.52],[0,5.67,-.03,.11,.20]],6,[p.metal,p.glass,p.light,p.stone]);
      for(const s of [-1,1])sweep([[s*.61,3.39,-.06,.32,.43],[s*.92,4.08,-.16,.34,.49],[s*1.0,4.91,-.24,.25,.43],[s*.77,5.64,-.52,.16,.32],[s*.70,6.33,-.78,.018,.027]],6,[p.edge,p.stone,p.light,p.light]);
    }else if(tier===3){
      // Gate guardians carry lateral swept wings and a recessed blue focus.
      sweep([[0,3.35,0,1.04,.87],[0,3.71,0,1.10,.86],[0,4.03,0,.77,.67],[0,4.35,.05,.54,.48]],8,[p.edge,p.light,p.dark]);
      sweep([[0,3.93,.24,.29,.30],[0,4.57,.48,.58,.49],[0,5.13,.40,.45,.42],[0,5.60,.23,.09,.08]],7,[p.glaze,p.glass,p.spark]);
      for(const s of [-1,1]){
        sweep([[s*.44,3.57,-.17,.52,.60],[s*.75,4.01,-.20,.56,.63],[s*1.10,4.64,-.19,.49,.55],[s*1.30,5.22,-.29,.29,.46],[s*1.43,6.18,-.64,.11,.16],[s*1.52,6.48,-.74,.012,.018]],6,[p.edge,p.stone,p.light,p.light,p.glaze]);
        sweep([[s*.53,3.90,.54,.23,.18],[s*.81,4.41,.51,.23,.18],[s*1.10,4.91,.38,.12,.14],[s*1.17,5.51,.16,.015,.03]],5,[p.trim,p.edge,p.light]);
      }
    }else{
      // The inner pair enclose a high blue seed in an open ivory corolla.
      course(3.42,.48,1.02,.88,p.stone);course(3.90,.28,.89,1.08,p.light);course(4.18,.21,1.06,.92,p.edge);
      sweep([[0,4.10,0,.36,.38],[0,4.79,0,.71,.73],[0,5.34,0,.55,.59],[0,5.98,.06,.29,.32],[0,6.32,.12,.035,.03]],8,[p.glaze,p.glass,p.glass,p.spark]);
      for(let j=0;j<4;j++){
        const a=(j+.5)*tau/4,dx=Math.sin(a),dz=Math.cos(a);
        sweep([[dx*.53,3.99,dz*.53,.48,.48],[dx*.86,4.42,dz*.86,.48,.45],[dx*1.06,5.03,dz*1.06,.36,.32],[dx*1.08,5.73,dz*1.08,.25,.20],[dx*.83,6.64,dz*.83,.04,.04]],6,[p.edge,p.stone,p.light,p.light]);
      }
    }
  }else{
    if(tier===2){
      // A hunched volcanic head and a flame recessed under a dark brow.
      sweep([[0,3.30,-.03,1.02,.82],[0,3.92,-.13,.91,.81],[0,4.62,-.21,.72,.69],[0,5.18,-.25,.47,.57],[0,5.74,-.65,.06,.12]],7,[p.stone,p.metal,p.dark,p.light]);
      sweep([[0,4.09,.40,.34,.39],[0,4.42,.67,.47,.39],[0,4.93,.70,.33,.28],[0,5.19,.60,.04,.04]],6,[p.edge,p.glass,p.spark]);
      sweep([[0,4.7,.43,.68,.48],[0,5.11,.49,.69,.64],[0,5.40,.13,.39,.54],[0,5.54,-.23,.11,.19]],6,[p.dark,p.stone,p.light]);
      for(const s of [-1,1])sweep([[s*.62,3.42,-.12,.32,.34],[s*.91,4.20,-.16,.36,.34],[s*.90,5.02,-.33,.23,.32],[s*.65,5.82,-.67,.15,.21],[s*.48,6.35,-.91,.013,.021]],5,[p.trim,p.stone,p.metal,p.light]);
    }else if(tier===3){
      sweep([[0,3.33,0,1.08,.94],[0,3.88,.04,.95,.91],[0,4.25,0,.74,.79],[0,4.44,0,.50,.57]],7,[p.metal,p.glaze,p.dark]);
      for(const s of [-1,1]){
        sweep([[s*.49,3.46,-.19,.58,.66],[s*.74,4.04,-.17,.63,.70],[s*1.02,4.72,-.34,.48,.53],[s*1.18,5.34,-.58,.31,.44],[s*.93,6.05,-.79,.18,.26],[s*.68,6.55,-.96,.018,.018]],5,[p.trim,p.metal,p.stone,p.metal,p.light]);
        sweep([[s*.47,4.06,.53,.23,.24],[s*.69,4.60,.71,.17,.25],[s*.78,5.20,.55,.026,.038]],5,[p.edge,p.dark]);
      }
      sweep([[0,3.91,.07,.32,.41],[0,4.52,.04,.67,.65],[0,5.06,.15,.55,.42],[0,5.46,.21,.24,.19],[.15,5.92,.22,.023,.028]],6,[p.glaze,p.glass,p.glass,p.spark]);
    }else{
      // Four black swept ribs above a broad copper seat echo the Dire Ancient.
      course(3.43,.37,1.03,1.06,p.stone,10);course(3.80,.26,1.02,1.32,p.edge,10);course(4.06,.27,1.28,1.10,p.metal,10);
      sweep([[0,4.15,0,.42,.43],[0,4.74,0,.71,.72],[0,5.26,0,.64,.60],[.18,5.89,.12,.32,.32],[.24,6.34,.25,.028,.03]],7,[p.glaze,p.glass,p.glass,p.spark]);
      for(let j=0;j<4;j++){
        const a=(j+.5)*tau/4,dx=Math.sin(a),dz=Math.cos(a);
        sweep([[dx*.60,3.88,dz*.60,.48,.49],[dx*.85,4.27,dz*.85,.50,.48],[dx*1.12,4.85,dz*1.12,.43,.43],[dx*1.18,5.47,dz*1.18,.28,.31],[dx*.92,6.21,dz*.92,.17,.17],[dx*.68,6.76,dz*.68,.018,.021]],5,[p.trim,p.dark,p.stone,p.metal,p.light]);
      }
    }
  }
  return faces;
}
