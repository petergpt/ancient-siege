import {chamfer,slideInlays} from './arsenal-art.js';
import {poseKnifeArm} from './blade-gloves.js';

const clamp=v=>Math.max(0,Math.min(1,v));
const mix=(a,b,t)=>a+(b-a)*t;
export const knifeEquipped=actor=>actor?.weapon==='knife';
const sidearmId=id=>id==='pistol'||id==='heavy';

// Tuned per impulse, independent of dispersion. Rapid automatic fire
// stacks several lighter impulses before the previous one has settled.
const impulses={pistol:.52,heavy:.89,smg:.36,scatter:1.05,carbine:.48,rifle:.7,support:.61,marksman:.95};
export const weaponImpulse=id=>impulses[id]??.7;

export function sculptKnife(s,team,coarse=false){
  // Each bevel and cutting edge is part of the shared rigid silhouette.
  const scales=team?'#755649':'#49554e',grain=team?'#8f7058':'#677064',brass='#96886d';
  const heel=[.021,-.116,.095],neck=[.016,-.030,-.059];
  const along=t=>heel.map((v,i)=>mix(v,neck[i],t));
  // The two shallow handle scales expose a thin tang at the spine. A
  // narrowing waist leaves each curled fingertip visible on the camera side.
  const rings=[[0,.013,.015],[.04,.018,.019],[.12,.019,.021],[.27,.015,.018],
    [.44,.014,.017],[.66,.016,.018],[.82,.017,.019],[.94,.019,.020],[1,.017,.019]];
  const shell=(row,n)=>{
    const [t,w,h]=row,[x,y,z]=along(t),a=n*Math.PI/6,thick=h*Math.sin(a);
    return [x+w*Math.cos(a),y+thick*.874,z+thick*.486];
  };
  for(let i=1;i<rings.length;i++)for(let j=0;j<12;j++){
    const a=shell(rings[i-1],j),b=shell(rings[i],j),c=shell(rings[i],j+1),d=shell(rings[i-1],j+1);
    const tint=i===1||i===rings.length-1?'#747873':j===2||j===8?'#5a625e':j===4||j===10?grain:scales;
    s.clothFace(tint,a,b,c,true);s.clothFace(tint,a,c,d,true);
  }
  if(!coarse){
    // The pommel faces the owner during the forward guard. Close the wood
    // scales around a flush steel tang, including its shallow edge bevel.
    const butt=[heel[0],heel[1]-.0008,heel[2]+.0014];
    const tang=[0,.005,.007];
    const cap=(j)=>shell(tang,j).map((v,k)=>v+butt[k]-heel[k]);
    for(let j=0;j<12;j++){
      const a=shell(rings[0],j),b=shell(rings[0],j+1),c=cap(j+1),d=cap(j);
      s.clothFace('#747873',a,b,c,true,neck);
      s.clothFace('#747873',a,c,d,true,neck);
      s.clothFace('#535d59',d,c,butt,true,neck);
    }
  }
  for(const t of coarse?[.21]:[.13,.77]){
    const [x,y,z]=along(t);
    for(const side of [-1,1])s.ball(brass,x+side*.018,y,z,.004,.007,.007);
  }
  s.rod('#707974',[-.004,-.053,-.068],[.036,.002,-.047],.017,8);
  const blade=[
    [-.055,-.035,-.005],[-.098,-.027,.018],[-.203,.001,.049],[-.264,.032,.063],[-.322,.074,.074]
  ];
  for(const side of [-1,1]){
    const x=.016,pt=(station,r)=>{const [z,low,high]=station;return [x+side*(r===1?.006:r===2?.002:.001),r===0?low:r===1?mix(low,high,.40):high,z];};
    for(let i=1;i<blade.length;i++){
      const a=blade[i-1],b=blade[i];
      for(let r=0;r<2;r++){
        const tint=r===0?'#c7cdbe':i===1?'#7d8985':side<0?'#596d70':'#71807f';
        s.clothFace(tint,pt(a,r),pt(b,r),pt(b,r+1),true);
        s.clothFace(tint,pt(a,r),pt(b,r+1),pt(a,r+1),true);
      }
    }
    if(!coarse){
      s.rod('#344c50',[x+side*.007,.013,-.135],[x+side*.007,.042,-.221],.0045,4);
      s.rod('#a9b5a9',[x+side*.006,.018,-.134],[x+side*.006,.047,-.219],.002,4);
    }
  }
}

// The held pistol has a separate slide. It follows ammunition already published for this gun.
export function sculptSidearm(s,id,team,slide){
  const heavy=id==='heavy',front=heavy?-.216:-.177;
  const frame=team?'#806954':'#586b63',edge=team?'#bda27e':'#95aca1';
  if(!slide){
    chamfer(s,'#303a3a',0,-.001,front+.013,.025,.052,.032,.007);
    s.rod('#808b84',[0,.027,front-.002],[0,.027,-.015],.024,10);
    s.box(frame,0,-.063,.014,.052,.123,.055,.15);
    for(const side of [-1,1]){
      s.box('#333e3c',side*.025,-.070,.015,.007,.074,.045,.15);
      for(let i=0;i<4;i++)s.box(frame,side*.029,-.052-i*.011,.014,.003,.003,.032,.15);
    }
    s.rod('#3c4848',[0,-.010,-.084],[0,-.050,-.063],.010);
    s.rod('#3c4848',[0,-.050,-.063],[0,-.051,0],.010);
    return;
  }
  chamfer(s,heavy?'#86979b':frame,0,.032,front,.021,heavy?.060:.053,.043,.008);
  s.box('#273035',0,.054,-.069,.034,.004,.042);
  s.box('#83918b',0,.056,-.052,.023,.004,.016);
  for(const side of [-1,1]){
    for(let i=0;i<6;i++)s.box('#333d3d',side*(heavy?.030:.027),.035,.010-i*.007,.003,.024,.003,-.22);
    s.box('#35403d',side*.019,.060,.007,.013,.020,.020);
    s.box(edge,side*.019,.067,.018,.008,.006,.003);
  }
  s.box('#323b3a',0,.059,front+.018,.012,.021,.021);
  s.box(edge,0,.068,front+.026,.008,.005,.005);
  s.box('#61717a',0,.030,.023,.035,.026,.005);
  slideInlays(s,heavy);
}

// A swing can only be timed from a displayed, accepted event or a published new knife attack.
export function knifeMotion(actor,state,seat){
  if(!knifeEquipped(actor)||actor.hp<=0)return null;
  const now=state.time;
  const cue=actor.id===seat&&state.observerId===seat?state.events?.findLast(e=>e.type==='knife_swing'&&e.actor===seat&&e.weapon==='knife'&&now-e.t>=0&&now-e.t<.40):null;
  const stroke=cue?.t??actor.lastFired;
  if(!Number.isFinite(stroke)||(!cue&&(!Number.isFinite(actor.drawUntil)||stroke<actor.drawUntil))||now<stroke||now-stroke>=.40)return null;
  const t=(now-stroke)/.40,hit=cue?.hit===true;
  const pull=Math.sin(Math.PI*clamp(t/.18))*(t<.18?1:0);
  const sweep=t<.18?0:Math.sin(Math.PI*clamp((t-.18)/(hit?.54:.82)));
  const recoil=hit&&t>.51?Math.sin(Math.PI*clamp((t-.51)/.49)):0;
  const apex=hit?.45:.59;
  const recover=t>apex?Math.sin(Math.PI*(t-apex)/(1-apex))**2:0;
  return {pull,sweep,recoil,recover};
}

export function poseHeldKnife(node,wrist,stroke,reduce,drawRemaining=0,stepPhase=0,gait=0){
  const {pull=0,sweep=0,recoil=0,recover=0}=stroke??{},gain=reduce?.48:1;
  node.position.x+=.025;node.position.y+=.050;node.position.z+=.055;
  node.rotation.x+=.10;node.rotation.y+=.30;node.rotation.z-=.29;
  const draw=clamp(drawRemaining/.25);
  poseKnifeArm(wrist,gain*pull,gain*sweep,gain*recoil,gain*draw*draw*(3-2*draw),gain*recover,stepPhase,reduce?0:clamp(gait));
}
export function poseWorldKnife(gun,stroke){
  const {pull=0,sweep=0,recoil=0}=stroke??{};
  gun.position.set(.205-.30*sweep+.060*recoil,1.24+.048*pull+.080*sweep,-.255+.05*pull-.17*sweep);
  gun.rotation.x+=.20+.18*pull-.27*sweep;
  gun.rotation.y=.22+.91*sweep-.24*recoil;gun.rotation.z=-.31-.60*sweep+.25*recoil;
}
export function poseHeldSights(node,id,amount,kick,wall){
  const a=amount*(1-wall),short=sidearmId(id);
  node.position.x=mix(node.position.x,0,a);
  // Let the Service rifle move back into the shoulder. As the receiver
  // pitches, the support hand steadies the fore-end around the front sight.
  const restingPitch=short?0:-.020;
  let pitch=restingPitch+kick*.065, height=short?-.072:-.114;
  if(id==='rifle'){
    pitch=restingPitch+kick*.012;
    height-=.417*(Math.sin(pitch)-Math.sin(restingPitch))+.118*(Math.cos(pitch)-Math.cos(restingPitch));
  }
  node.position.y=mix(node.position.y,height,a);
  node.position.z=mix(node.position.z,(short?-.353:-.412)+kick*.039,a);
  node.rotation.x=mix(node.rotation.x,pitch,a);
  node.rotation.y*=1-a;node.rotation.z*=1-a;
}
