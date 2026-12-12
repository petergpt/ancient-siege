// Local -Z faces the player. Each crest is part of the existing rigid torso.
// The free hems share one small, independently moving mesh on the back.
import {fieldVisor} from './field-visors.js';
const houses=[
  {ink:'#102836',deep:'#164354',main:'#108e99',high:'#54daca',shine:'#acffdf',edge:'#ffdc88',brass:'#bb793a'},
  {ink:'#29172c',deep:'#642034',main:'#bf352b',high:'#fc7434',shine:'#ffe18c',edge:'#ffbf6b',brass:'#b05a2a'}
];
const ivory='#fff1cd', violet='#8751cf', lilac='#cf9dff', indigo='#351654';
const signed=(a,k)=>[a[0]*k,a[1],a[2]];

// A raised ridge and a darker underside give each plate a silhouette from
// front, top and back. Each section is attached to its neighbour at the seam.
function relief(s,outline,peak,colors,side=1){
  const top=signed(peak,side);
  for(let i=0;i<outline.length;i++){
    s.clothFace(colors[i%colors.length],signed(outline[i],side),signed(outline[(i+1)%outline.length],side),top);
  }
}
function plate(s,rows,colors,side=1){
  for(let i=1;i<rows.length;i++){
    const [a,b,c]=rows[i-1].map(k=>signed(k,side)),[d,e,f]=rows[i].map(k=>signed(k,side));
    const [left,right]=colors[Math.min(i-1,colors.length-1)];
    s.clothFace(left,a,d,b);s.clothFace(left,d,e,b);
    s.clothFace(right,b,e,c);s.clothFace(right,c,e,f);
  }
}
function feather(s,start,end,width,tints,side){
  const [x,y,z]=start,[ex,ey,ez]=end;
  const dx=ex-x,dy=ey-y,dz=ez-z;
  const k=width/Math.hypot(dx,dy);
  relief(s,[start,[x+dx*.4-dy*k,y+dy*.4+dx*k,z+dz*.36],end,
    [x+dx*.5+dy*k*.75,y+dy*.5-dx*k*.75,z+dz*.43]],
  [x+dx*.48,y+dy*.51,z+dz*.48-width*.68],tints,side);
}

export function heroCrest(s,team,role,studio=false){
  const p=houses[team];
  if(!p)return;
  if(!studio)fieldVisor(s,role,p);
  if(role==='quartermaster'){
    // A miner's lamp, brass sockets and a split, waxed moustache.
    s.wedge(p.ink,0,1.693,-.015,.314,.057,.333,.045,0,0,10);
    s.cyl(p.brass,0,1.717,-.171,.133,.064,.133,Math.PI/2);
    if(studio)s.cyl(p.shine,0,1.717,-.207,.094,.013,.094,Math.PI/2);
    s.wedge(p.main,0,1.505,-.014,.33,.121,.335,-.17,.2,0,10);
    for(const k of [-1,1]){
      s.rod(p.brass,[k*.147,1.412,-.149],[k*.102,1.234,-.215],.053,5);
      s.cyl(p.ink,k*.065,1.633,-.15,.114,.092,.114,Math.PI/2);
      s.cyl(p.edge,k*.065,1.633,-.197,.105,.014,.105,Math.PI/2);
      if(studio){
        s.cyl('#2e5a61',k*.065,1.633,-.207,.079,.018,.079,Math.PI/2);
        s.ball(ivory,k*.062-.009,1.65,-.219,.033,.017,.013);
      }
      relief(s,[[0,1.579,-.164],[.041,1.595,-.163],[.118,1.561,-.127],[.148,1.574,-.119],[.107,1.519,-.116],[0,1.541,-.154]],
        [.048,1.56,-.202],['#7f4a2c','#683522','#442129','#4b241d'],k);
    }
    return;
  }
  // The split tassets leave the shins free. The flat field of each tabard
  // takes the house dye, with a different cut and trim on each role.
  const dark=role==='trickster'?indigo:p.ink;
  const tabard=role==='trickster'?violet:role==='medic'?ivory:p.main;
  const trim=role==='trickster'?lilac:p.edge;
  s.wedge(dark,0,.92,.003,.465,.212,.33,0,.22,0,10);
  s.cyl(p.brass,0,.983,-.004,.474,.048,.365,0,.22,0,10);
  s.box(dark,0,.985,-.191,.164,.099,.054);
  if(studio){
    s.box(trim,0,.986,-.223,.066,.066,.017,0,0,Math.PI/4);
    s.box(tabard,0,.986,-.235,.037,.037,.016,0,0,Math.PI/4);
  }
  for(const k of [-1,1]){
    const end=role==='scout'?(k<0?.518:.778):role==='trickster'?(k<0?.743:.493):role==='medic'?.757:.628;
    if(role!=='medic')plate(s,[[[.05,.952,-.182],[.18,.955,-.167],[.215,1.004,.079]],
      [[.055,.818,-.195],[.217,.841,-.173],[.27,.87,.073]],
      [[.071,end+.107,-.193],[.242,end+.048,-.159],[.286,end+.158,.103]],
      [[.078,end+.069,-.191],[.246,end,-.156],[.294,end+.112,.114]]],[[dark,p.deep],[tabard,dark],[trim,p.brass]],k);
    s.box('#4e3526',k*.209,1.034,-.048,.09,.147,.127,.02,.09,-k*.13);
    s.box(p.brass,k*.219,1.063,-.115,.06,.035,.018);
  }
  if(role==='medic'){
    s.round(ivory,0,1.729,.013,.377,.232,.374);
    s.wedge(p.main,0,1.691,-.006,.397,.087,.391,.02,.13,0,10);
    s.wedge('#eee7d0',0,1.552,-.102,.298,.108,.238,.03,.04,0,8);
    s.box('#e6c997',0,1.728,-.197,.14,.136,.021,0,0,Math.PI*.25);
    s.box('#c1302b',0,1.728,-.214,.116,.036,.015);
    s.box('#c1302b',0,1.728,-.214,.036,.112,.016);
  }else if(role==='warden'){
    s.wedge(p.ink,0,1.624,-.021,.366,.29,.373,0,.24,0,8);
    s.wedge(p.brass,0,1.738,-.013,.394,.089,.398,-.061,.24,0,8);
    s.wedge(p.deep,0,1.783,-.004,.304,.096,.306,-.071,.24,0,8);
    if(studio){
      s.box(p.edge,0,1.711,-.22,.061,.222,.046,.05);
      relief(s,[[-.071,1.749,-.205],[0,1.846,-.181],[.071,1.749,-.205],[0,1.675,-.237]],
        [0,1.765,-.262],[p.edge,p.brass,p.main,p.high]);
    }
  }else if(role==='scout'){
    s.round(p.deep,0,1.728,.015,.344,.219,.376);
    s.wedge(p.main,0,1.528,-.059,.347,.161,.347,.043,0,0,9);
    s.cyl(p.edge,.058,1.648,-.203,.137,.067,.137,Math.PI/2,0,0,10);
    s.cyl(p.ink,.058,1.648,-.241,.119,.016,.119,Math.PI/2);
    if(studio){
      s.cyl(p.high,.058,1.648,-.255,.084,.021,.084,Math.PI/2);
      s.ball(ivory,.074,1.663,-.27,.035,.026,.013);
    }
  }else if(role==='trickster'){
    s.round(indigo,0,1.635,-.065,.331,.35,.318);
    if(studio)relief(s,[[-.15,1.682,-.175],[0,1.775,-.162],[.15,1.682,-.175],[.098,1.535,-.172],[0,1.467,-.169],[-.098,1.535,-.172]],
      [0,1.61,-.244],['#8356b4','#623c9b',indigo,'#311a41','#492657',indigo]);
  }
  for(const k of [-1,1]){
    if(role==='warden'){
      // Swept brass crown and stepped shield-shaped pauldrons.
      plate(s,[[[.089,1.722,-.164],[.168,1.667,-.086],[.152,1.677,.039]],
        [[.173,1.803,-.084],[.235,1.787,-.066],[.225,1.758,.063]],
        [[.287,1.923,.023],[.29,1.93,.027],[.288,1.918,.036]]],[[p.edge,p.brass],[ivory,p.edge]],k);
      if(studio){
        relief(s,[[.015,1.638,-.216],[.167,1.661,-.132],[.16,1.525,-.098],[.035,1.468,-.138]],
          [.098,1.553,-.206],[p.brass,p.deep,p.ink,p.main],k);
        s.box(p.shine,k*.082,1.657,-.206,.112,.024,.023,0,k*.4,k*.165);
      }
      plate(s,[[[.14,1.579,-.104],[.279,1.69,-.08],[.497,1.566,.016]],
        [[.197,1.484,-.199],[.337,1.54,-.231],[.517,1.451,-.104]],
        [[.196,1.447,-.205],[.339,1.497,-.237],[.511,1.403,-.119]],
        [[.225,1.309,-.174],[.391,1.247,-.226],[.493,1.301,-.097]]],
      [[p.main,p.deep],[ivory,p.edge],[p.deep,p.ink]],k);
      if(studio)feather(s,[.342,1.317,-.22],[.34,1.507,-.247],.055,[p.brass,p.edge,p.high,p.main],k);
    }else if(role==='scout'){
      feather(s,[.066,1.706,-.161],[.274,1.898,.235],.071,[p.high,p.shine,p.main,p.deep],k);
      feather(s,[.099,1.666,-.091],[.258,1.769,.302],.057,[p.edge,ivory,p.brass,p.main],k);
      for(let j=0;j<3;j++)feather(s,[.165,1.471-j*.042,-.096],[.425-j*.041,1.528-j*.115,.059],.074,[p.main,p.high,p.deep,p.ink],k);
    }else if(role==='medic'){
      s.round('#e8d9b8',k*.249,1.398,-.018,.26,.214,.294);
      s.wedge(p.main,k*.272,1.35,-.018,.219,.076,.279,0,0,k*.12);
      feather(s,[.211,1.462,-.079],[.426,1.667,.128],.07,[ivory,'#f1ca86',p.high,p.deep],k);
      feather(s,[.208,1.40,-.069],[.432,1.539,.165],.062,['#e0ac6a',ivory,'#c1ad81',p.main],k);
      if(studio){
        s.box('#b6382e',k*.266,1.417,-.167,.094,.027,.03);
        s.box('#b6382e',k*.266,1.417,-.167,.027,.094,.03);
      }
    }else if(role==='trickster'){
      feather(s,[.076,1.634,-.165],[.286,1.909,.091],.066,[lilac,violet,indigo,p.edge],k);
      if(studio)feather(s,[.016,1.621,-.242],[.137,1.671,-.202],.023,[ivory,lilac,lilac,lilac],k);
      for(let i=0;i<4;i++){
        feather(s,[.114,1.419-i*.034,-.098],[.43-i*.022,1.701-i*.143,.052],.083,
          i===0?[p.main,p.high,p.deep,indigo]:[violet,lilac,'#583195',indigo],k);
      }
    }
  }
}

export function heroGreaves(s,team,role,side){
  const p=houses[team],wide=role==='warden',medic=role==='medic',shade=role==='trickster'?indigo:p.deep;
  const gold=medic?ivory:role==='trickster'?lilac:p.edge;
  const front=side===-1?-.143:-.103;
  const width=wide?.106:.084;
  relief(s,[[-width,-.372,front],[0,-.318,front],[width,-.372,front],[width*.75,-.517,front+.03],[0,-.65,front+.055],[-width*.75,-.517,front+.03]],
    [0,-.421,front-.046],[gold,gold,shade,p.ink,p.ink,shade]);
  s.wedge(shade,0,-.641,front+.105,.174,.102,.17,0,.12,0,7);
  s.cyl(gold,0,-.606,front+.105,.174,.022,.172,0,.12,0,7);
}

export function dressHero(model,team,role,part,studio=false){
  const p=houses[team];
  if(!p||!['warden','medic','quartermaster','trickster','scout'].includes(role))return model;
  const body=model.children[0];
  if(role==='quartermaster')body.add(part('quarter-crest-'+team+(studio?'-studio':''),s=>heroCrest(s,team,role,studio)));
  const cloth=part('hero-mantle-'+team+role,s=>{
    const violetTail=role==='trickster',carrier=role==='quartermaster',medic=role==='medic';
    const main=violetTail?violet:medic?ivory:carrier?p.brass:p.main;
    const shade=violetTail?indigo:medic?'#bd9867':carrier?'#673d2b':p.deep;
    const edge=violetTail?lilac:medic?p.main:p.edge;
    const length=({warden:.77,scout:.89,trickster:1.126,medic:.828,quartermaster:.562})[role];
    for(const k of [-1,1]){
      const flare=violetTail?.565:role==='scout'&&k<0?.517:carrier?.305:.39;
      const l=role==='scout'&&k>0?length*.62:length;
      const row=(t,r,z,point=0)=>[[.005+r*t*.12,-l*t,z],[r*.59,-l*t-point,z+.062],[r,-l*t+.041,z-.039]];
      plate(s,[row(0,.199,0),row(.22,.31,.132),row(.75,flare,.22,.028),
        row(.802,flare,.232,.032),row(1,flare*(violetTail?.72:.919),.279,violetTail?.196:.09)],
        [[shade,main],[main,shade],[edge,edge],[shade,main]],k);
      const tip=flare*.565;
      relief(s,[[tip,-l*.31,.228],[tip+.083,-l*.501,.264],[tip,-l*.675,.306],[tip-.071,-l*.501,.264]],
        [tip,-l*.501,.321],[edge,shade,edge,main],k);
      feather(s,[.131,-.04,.061],[.254,-l*.298,.226],.04,[edge,shade,edge,main],k);
    }
  });
  cloth.name='Split mantle · '+role;
  cloth.position.set(0,role==='quartermaster'?1.191:1.46,role==='quartermaster'?.24:.132);
  body.add(cloth);model.userData.mantle=cloth;
  return model;
}

// Ease the tail behind acceleration. Anchoring it to the actual torso also
// carries the fabric through treatment, crouch, and a witnessed fall.
export function poseHeroMantle(model,time,speed=0,reduced=false){
  const cloth=model.userData.mantle;
  if(!cloth)return;
  if(reduced){cloth.rotation.set(0,0,0);cloth.userData.speed=0;return;}
  const step=Math.min(.1,Math.max(0,time-(cloth.userData.last??time)));
  cloth.userData.last=time;
  const run=cloth.userData.speed??0;
  const weight=cloth.userData.speed=run+(Math.min(1,speed/4.5)-run)*(1-Math.exp(-step*10));
  const phase=time*2.27+(model.id%29)*.36;
  cloth.rotation.x=-.055-.365*weight+Math.sin(phase*1.26)*.053+Math.sin(phase*3.9)*weight*.08;
  cloth.rotation.z=Math.sin(phase)*(.055+.07*weight);
  cloth.rotation.y=Math.sin(phase*.81)*.06;
}
