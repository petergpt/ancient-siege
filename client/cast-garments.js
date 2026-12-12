// The staff bearer's cowl and split skirt follow the published rigid torso.
// Facing is -Z. Open cloth at the jaw and knees leaves the face and gait visible.
import {sculptSurface} from './cast-armour.js';
import {Vector3} from 'three';

const tau=Math.PI*2;
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);

export function casterHood(s,dire,p){
  const ring=t=>t*tau-Math.PI;
  const opening=(a)=>{
    // Height lifts over the brow and descends along both cheeks to the nape.
    const front=Math.max(0,Math.cos(a));
    return 1.010+.266*Math.pow(front,1.9)+.018*Math.sin(a+.2)*front;
  };
  const skin=(a,v,rim)=>{
    const front=Math.max(0,Math.cos(a)),slope=smooth(v);
    const radius=Math.pow(Math.max(.0001,1-v*v),.84);
    const fold=(.008*Math.cos(6*a+.75*v)+.006*Math.sin(9*a-1.1*v))*(1-.68*front);
    const sag=.009*Math.sin(a*3-v*4)*(1-v);
    const cx=lerp(.010,dire?-.115:.060,slope);
    const cz=lerp(.026,dire?.135:.155,slope);
    const y=lerp(opening(a),dire?1.451:1.466,v)+sag+rim*.24;
    return [cx+Math.sin(a)*((.207+fold)*radius+rim),y,cz-Math.cos(a)*((.201+.030*front+fold)*radius+rim)];
  };
  const yarn=dire?'#b7372a':'#167d90',seam=dire?'#ffb657':'#a0ffe4';
  const interior=dire?'#502e38':'#314e4e';
  sculptSurface(s,20,6,(u,t)=>{
    const a=ring(u),v=.043+.957*t;
    const face=Math.cos(a)>.66,rib=.5+.5*Math.sin(a*11+v*.65);
    const tone=v>.90?p.welt:yarn;
    return [...skin(a,v,0),tone,.71+.12*Math.cos(a*5-v)+.17*rib+(face?.03:0)];
  });
  // Roll the opening in on itself. A dark inner lip and a single stitched
  // welt outline the face in shade without adding light to the creature.
  const hems=[[-.012,.001,interior],[-.012,.029,interior],[-.003,.000,seam],
    [.003,.012,yarn],[.003,.032,seam],[0,.050,yarn]];
  sculptSurface(s,20,hems.length-1,(u,t)=>{
    const [offset,v,ink]=hems[Math.round(t*(hems.length-1))],a=ring(u);
    return [...skin(a,v,offset),ink,.89+.09*Math.cos(a*9)];
  });
}

export function casterHabit(s,dire,p){
  const base=dire?'#804b46':'#477b70',edge=dire?'#ad775d':'#9daa81';
  const folds=(a,v)=>.014*Math.cos(6*a+v*1.65)+.008*Math.sin(8*a-v*2.2);
  // The front split rises over the knee, the rear panels hang to differing
  // lengths. The original 17 cm low point is retained at the trailing hem.
  const levels=[[0,.217,.145,.103],[.027,.218,.148,.103],[.06,.210,.144,.101],[.19,.220,.153,.095],
    [.46,.227,.171,.073],[.72,.203,.155,.058],[.89,.191,.149,.051],[1,.194,.151,.048]];
  sculptSurface(s,18,levels.length-1,(u,t)=>{
    const [v,rx,rz,cz]=levels[Math.round(t*(levels.length-1))],a=u*tau-Math.PI;
    const front=Math.max(0,Math.cos(a)),split=Math.pow(front,10);
    const bottom=.204+.22*split+.033*Math.cos(3*a+.5)+.022*Math.sin(2*a);
    const f=folds(a,v)*(1-.50*v);
    const y=Math.max(.17,lerp(bottom,.829,v));
    const tone=v<=.027?edge:v===.06?p.shadow:base;
    return [(rx+f)*Math.sin(a),y,cz-(rz+f)*Math.cos(a),tone,.93+f*4.8];
  });
  const clasp=dire?'#987850':'#aba783';
  // A slanted woven stole continues down from the hood. It follows the
  // breast volume at its top and lifts away towards the split on its tail.
  const tape=[[-.091,1.003,-.173,.038],[-.050,.950,-.180,.044],[-.010,.887,-.194,.045],
    [.025,.808,-.186,.043],[.047,.733,-.160,.039],[.054,.656,-.149,.038],
    [.065,.570,-.123,.036],[.069,.475,-.109,.035],[.068,.395,-.097,.029],
    [.079,.355,-.091,.008]];
  sculptSurface(s,4,tape.length-1,(u,t)=>{
    const [x,y,z,w]=tape[tape.length-1-Math.round(t*(tape.length-1))],across=u*2-1;
    const lip=Math.abs(across)>.93;
    return [x+across*w,y-across*.009,z+.007*across*across,lip?clasp:p.cloth,.82+.14*Math.cos(across*4)];
  });
}

// Cross sections along a bent limb keep knuckles, cloth folds and the cuff
// on the same rigid arm as the staff. This runs once when the mesh is built.
function along(s,stations,segments,ink,creases=0){
  const centers=stations.map(([x,y,z])=>new Vector3(x,y,z));
  const frames=[];
  for(let i=0;i<centers.length;i++){
    const tangent=centers[Math.min(i+1,centers.length-1)].clone()
      .sub(centers[Math.max(i-1,0)]).normalize();
    const right=i?frames[i-1][0].clone():new Vector3(1,0,0);
    if(Math.abs(tangent.dot(right))>.96){
      if(i)right.copy(frames[i-1][1]);
      else right.set(0,1,0);
    }
    right.addScaledVector(tangent,-right.dot(tangent)).normalize();
    frames.push([right,right.clone().cross(tangent)]);
  }
  sculptSurface(s,segments,stations.length-1,(u,t)=>{
    const i=Math.round(t*(stations.length-1)),[, , ,width,depth,tone]=stations[i];
    const a=u*tau,[right,up]=frames[i];
    const rib=creases*Math.cos(4*a+t),ring=centers[i].clone()
      .addScaledVector(right,Math.cos(a)*width*(1+rib))
      .addScaledVector(up,Math.sin(a)*depth*(1+rib));
    return [ring.x,ring.y,ring.z,tone??ink,.97+.09*Math.sin(a+.5*t)];
  });
}

export function casterArm(s,side,dire,p){
  const near=side>0,dy=near?0:.014;
  const cloth=dire?'#93584a':'#548374',leather=dire?'#523b37':'#494e40';
  // Heavy sleeve bunches at the elbow and tapers into a leather wrist.
  along(s,[
    [side*.184,.963,.014,.085,.085],[side*.219,.914,.030,.100,.095],
    [side*.255,.823,.043,.078,.087],[side*.278,.772,.035,.093,.086],
    [side*.285,.755,.003,.086,.077],[side*.300,.744,-.061,.062,.065],
    [side*.307,.748,-.088,.069,.066,p.welt],[side*.310,.751,-.098,.057,.052,leather],
    [side*.318,.755,-.163,.049,.046,leather]
  ],8,cloth,.063);
  if(near){
    // Place the staff inside the bent fingers. The knuckles sit on the
    // outside of the grip and the thumb comes across from the other side.
    along(s,[[.317,.755,-.155,.047,.043],[.347,.750,-.190,.042,.060],
      [.358,.753,-.219,.031,.057],[.357,.756,-.237,.012,.049]],7,p.skin);
    for(let i=0;i<4;i++){
      const y=.713+.029*i,ring=.0145-i*.0005;
      along(s,[[.353,y,-.207,.014,ring],[.366,y+.003,-.235,.017,ring],
        [.351,y+.004,-.255,.015,ring],[.323,y+.005,-.257,.012,.013],
        [.312,y+.008,-.241,.005,.007]],5,p.skin);
    }
    along(s,[[.32,.793,-.178,.023,.023],[.304,.796,-.193,.022,.021],
      [.293,.783,-.225,.018,.016],[.31,.770,-.242,.012,.013],
      [.323,.769,-.241,.004,.007]],6,p.skin);
  }else{
    // Fan the casting hand toward the lane. The raised first finger and
    // curled outer fingers retain a gap at eye height as the wrist turns.
    along(s,[[-.318,.755,-.155,.047,.043],[-.326,.769,-.190,.062,.038],
      [-.332,.781,-.223,.064,.035],[-.335,.792,-.243,.050,.020]],7,p.skin);
    for(let i=0;i<4;i++){
      const x=-.287-.031*i,y=.784+dy-.007*i,reach=.334-.011*i;
      along(s,[[x,y,-.231,.014,.016],[x-.004*i,y+.015,-.266,.017,.015],
        [x-.006*i,y+.037-i*.012,-(reach-.025),.013,.012],
        [x-.006*i,y+.049-i*.022,-reach,.004,.006]],5,p.skin);
    }
    along(s,[[-.279,.768,-.194,.022,.020],[-.251,.770,-.215,.019,.017],
      [-.235,.782,-.238,.015,.013],[-.240,.791,-.255,.006,.007]],6,p.skin);
  }
}
