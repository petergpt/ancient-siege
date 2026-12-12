// Bone tags are baked with each rigid tool or limb. Both levels of detail use
// the same pose and keep a single instanced draw per kind and faction.
import * as T from 'three';
import {CREEP_RULES} from '../game/siege.js';
import {VANGUARD} from '../game/vanguard.js';
import {castSculpt,castFinishes} from './cast-sculpt.js';
export {poseLocalWaveDefeat} from './wave-defeat-pose.js';

const STRIDE=1.52, SUPPORT=.39;

export function waveBody(part,e,far){
  const tags=[];
  const mesh=part('wave-'+e.team+'-'+e.type+'-'+Number(far)+(e.vanguard?'-vanguard':''),s=>{
    castSculpt(s,e,far,bone=>{while(tags.length<s.vertices.length/11)tags.push(bone);});
  });
  if(tags.length){
    mesh.geometry.setAttribute('waveBone',new T.Uint8BufferAttribute(tags,1));
    mesh.geometry.setAttribute('waveFinish',new T.Uint8BufferAttribute(castFinishes(mesh.geometry,e.team),1));
    mesh.geometry.userData.staffBearer=e.type==='ranged';
    const pos=mesh.geometry.getAttribute('position'),soles=[[],[]],seen=[new Set(),new Set()];
    for(let i=0;i<tags.length;i++){
      const foot=tags[i]-1;
      if(foot<0||foot>1||pos.getY(i)>.010)continue;
      const x=pos.getX(i),z=pos.getZ(i),key=x.toFixed(4)+','+z.toFixed(4);
      if(!seen[foot].has(key)){soles[foot].push([x,z]);seen[foot].add(key);}
    }
    mesh.geometry.userData.soles=soles;
  }
  return mesh;
}

function smoothUnit(x){x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);}
// In stance the ankle moves back exactly as far as its root advances.
// Swing returns to the front of the next footprint and clears the ground.
export function footPose(phase,out,offset){
  phase-=Math.floor(phase);
  const t=(phase-SUPPORT)/(1-SUPPORT);
  // The derivative of this return arc is continuous where the boot meets
  // the road. The old ease-in stopped both feet at each end of the swing.
  out[offset]=(phase-SUPPORT*.5-smoothUnit(t))*STRIDE;
  out[offset+1]=phase<SUPPORT?0:.151*Math.sin(Math.PI*t)**2;
}
export function attackAngle(type,age,stationary,start=0){
  const ranged=type==='ranged',interval=CREEP_RULES[type].interval,crest=ranged?.97:1.05;
  // Begin the action from the previously submitted guard only after lastFired.
  // The forward beat is quick; the shield or staff then returns under its weight.
  if(age>=0&&age<.39){
    const beat=ranged?.095:.108;
    if(age<beat)return start+(crest-start)*smoothUnit(age/beat);
    return crest*(1-smoothUnit((age-beat)/(.39-beat)));
  }
  return !ranged&&stationary&&Number.isFinite(age)?-.48*smoothUnit((age-(interval-.32))/.30):0;
}
export function writeWavePose(pool,index,a,e,dx,dz,time,yaw,groundHeight,visiblePreparation=false,visibleMeleeStrike=false){
  const scale=e.vanguard?VANGUARD.scale:1;
  const travelled=Math.min(.65,Math.hypot(dx,dz)/scale);
  const previous=a.strideDistance??a.phase*STRIDE;
  a.strideDistance=previous+travelled;
  const contacts=a.waveFeet??=[{point:{}},{point:{}}];
  if(travelled>.0001)a.walkedAt=time;
  const settled=Math.max(0,Math.min(1,(time-(a.walkedAt??-10)-.08)/.16));
  const feet=pool.geometry.getAttribute('waveFeet'),arm=pool.geometry.getAttribute('waveArm'),k=index*4;
  footPose(a.strideDistance/STRIDE,feet.array,k);
  footPose(a.strideDistance/STRIDE+.5,feet.array,k+2);
  for(let i=k;i<k+4;i++)feet.array[i]*=1-settled;
  // A rectangular footprint left some stance frames floating on a slope.
  // Sample the actual sole vertices to keep one support point on the surface.
  const sin=Math.sin(yaw),cos=Math.cos(yaw);
  for(let foot=0;foot<2;foot++){
    const i=k+2*foot,step=feet.array[i];
    let support=-Infinity;
    for(const [x,z] of pool.geometry.userData.soles[foot]){
      support=Math.max(support,groundHeight(e.x+scale*(cos*x+sin*(z+step)),e.z+scale*(-sin*x+cos*(z+step))));
    }
    feet.array[i+1]+=(support-e.y)/scale;
    const contact=contacts[foot];
    contact.touch=travelled<.65&&Math.floor(previous/STRIDE+foot*.5)<Math.floor(a.strideDistance/STRIDE+foot*.5);
    if(contact.touch){
      const x=foot?.17:-.17,z=step-.05;
      contact.point.x=e.x+scale*(cos*x+sin*z);contact.point.z=e.z+scale*(-sin*x+cos*z);
    }
  }
  // A server with a committed cast publishes only its end time. A missing
  // window gives a neutral ranged stance; a target disappearing cannot fire it.
  const cast=CREEP_RULES.ranged.windup;
  const hasWindup=e.type==='ranged'&&cast>0;
  const activeWindup=hasWindup&&Number.isFinite(e.windupEnd)&&e.windupEnd>time;
  const age=time-(e.lastFired??-Infinity);
  if(Number.isFinite(e.lastFired)&&a.drawnRelease!==e.lastFired){
    a.drawnRelease=e.lastFired;a.releaseFrom=a.guardAngle??0;
  }
  // A personally witnessed countercast raises the staff early, then holds the
  // charged pose until release. It uses the same arm at both detail levels.
  const progress=1-(e.windupEnd-time)/cast;
  const counter=e.counterDraw===true && visiblePreparation;
  const release=activeWindup?-.92*smoothUnit(counter ? progress*cast/.10 : progress):
    attackAngle(e.type,age,settled>.5&&!hasWindup,a.releaseFrom??0);
  a.guardAngle=release;
  const carrying=!activeWindup && !(age>=0 && age<.39);
  const walk=(feet.array[k]-feet.array[k+2])*(carrying?(e.type==='ranged'?.30:.69):.25);
  // sin/cos are evaluated per instance, once, outside the vertex shader.
  // Support-arm pitch stays within a quarter turn. Its cosine sign can carry
  // the cowl fold through the ordinary, depth and retained instance copies.
  const supportSign=activeWindup&&visiblePreparation?-1:1;
  let toolAngle=release+walk,shieldAngle=-walk-release*.24;
  if(visibleMeleeStrike&&e.type==='melee'&&age>=0&&age<.39){
    // Lift the hook against the tucked shield, then drive it down as the
    // opposite forearm comes forward. Both grips travel with their hands.
    const lift=smoothUnit(age/.067)*(1-smoothUnit((age-.067)/.099));
    const cut=smoothUnit((age-.090)/.090)*(1-smoothUnit((age-.180)/.185));
    toolAngle+=.33*lift-.51*cut;
    shieldAngle+=-.50*lift+.49*cut;
  }
  arm.setXYZW(index,Math.sin(toolAngle),Math.cos(toolAngle),Math.sin(shieldAngle),supportSign*Math.cos(shieldAngle));
}
// Called on the one still-living, witnessed row after its ordinary pose.
// The right-hand unit vector's length holds a bounded recoil weight; its
// orientation and the two-stream layouts copied by the depth proof stay intact.
export function poseLocalWaveFlinch(pool,index,{unit,elapsedSeconds,durationSeconds}){
  if(unit!=='melee'&&unit!=='ranged'||!(durationSeconds>0))return;
  const arm=pool.geometry.getAttribute('waveArm'),at=index*4;
  const time=Math.max(0,Math.min(1,elapsedSeconds/durationSeconds));
  const check=smoothUnit(time/.28)*(1-smoothUnit((time-.28)/.72));
  const length=Math.hypot(arm.array[at],arm.array[at+1]);
  if(length<.5)return;
  const scale=(1+.25*check)/length;
  arm.array[at]*=scale;arm.array[at+1]*=scale;
}

export function poseWavePool(pool){
  // Multiple worlds can be alive during a graphics retry. Each instance pool
  // needs its own pose buffer; the immutable sculpt remains in the model cache.
  const source=pool.geometry,g=new T.BufferGeometry();
  for(const [name,a] of Object.entries(source.attributes))g.setAttribute(name,a);
  g.setIndex(source.index);g.boundingSphere=source.boundingSphere;g.userData.soles=source.userData.soles;
  for(const name of ['waveFeet','waveArm'])g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(pool.instanceMatrix.count*4),4).setUsage(T.DynamicDrawUsage));
  pool.geometry=g;
  const mat=pool.material.clone();
  if(source.userData.siegeEngine)mat.defines={...mat.defines,SIEGE_ENGINE:1};
  if(source.hasAttribute('waveFinish'))mat.defines={...mat.defines,LANE_SCULPT:1};
  if(source.userData.staffBearer)mat.defines={...mat.defines,STAFF_BEARER:1};
  mat.onBeforeCompile=function(shader){
    // Depth probes invoke this same material hook; only the private retained
    // sculpture's local pose helper ever changes its own settling uniform.
    shader.uniforms.castSettle=this.userData.castSettle??={value:0};
    if(mat.defines?.LANE_SCULPT){
      shader.vertexShader='attribute float waveFinish;varying vec3 castSurface;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\ncastSurface=vec3(uv,waveFinish);\n#ifdef STAFF_BEARER\nif(waveFinish>2.5&&waveArm.w<0.)castSurface.z+=1.;\n#endif\n');
      shader.fragmentShader='varying vec3 castSurface;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        if(castSurface.z>.5 && castSurface.z<1.5){
          #if NUM_DIR_LIGHTS > 0
          vec3 halfAngle=normalize(directionalLights[0].direction+normalize(vViewPosition));
          float glint=pow(max(dot(normal,halfAngle),0.),15.);
          outgoingLight+=directionalLights[0].color*glint*(.018+.19*diffuseColor.rgb);
          #endif
        }else if(castSurface.z>1.5 && castSurface.z<2.5){
          vec2 twill=castSurface.xy*17.;
          float detail=1.-smoothstep(.15,.6,max(fwidth(twill.x),fwidth(twill.y)));
          outgoingLight*=1.+detail*.046*sin(6.283*twill.x)*cos(6.283*(twill.y+.31*twill.x));
        }else if(castSurface.z>2.5){
          float charged=step(3.5,castSurface.z);
          outgoingLight+=diffuseColor.rgb*(.52+1.38*charged)+vec3(.17,.10,.045)*charged;
        }
        #include <opaque_fragment>
      `);
    }
    shader.vertexShader=`uniform float castSettle;attribute float waveBone; attribute vec4 waveFeet; attribute vec4 waveArm;
      #ifdef STAFF_BEARER
      vec3 rotateStaffJoint(vec4 q,vec3 point){
        return point+2.*cross(q.xyz,cross(q.xyz,point)+q.w*point);
      }
      #endif
    `+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      #ifdef SIEGE_ENGINE
      bool isWheel=waveBone>4.5&&waveBone<6.5;
      bool isLever=waveBone>6.5&&waveBone<7.5;
      bool isCrew=waveBone>7.5&&waveBone<8.5;
      bool isStone=waveBone>9.5&&waveBone<10.5;
      bool isHand=waveBone>10.5;
      bool isPennant=waveBone>8.5&&waveBone<9.5;
      vec2 hingeOrigin=vec2(1.121,-.09);
      vec2 crewOrigin=vec2(1.05,.37);
      vec2 shoulder=vec2(1.165,.379);
      vec2 turn=isWheel?waveFeet.xy:(isLever||isStone?waveArm.xy:waveFeet.zw);
      mat2 siegeRotation=mat2(turn.y,-turn.x,turn.x,turn.y);
      // The frozen crew angle contains the received release and return,
      // including the exact posture retained for a witnessed defeat.
      float recovered=clamp(1.-waveFeet.z/.37092047,0.,1.);
      float work=smoothstep(.79,.976,recovered)*(1.-smoothstep(.976,1.,recovered));
      float reachAngle=1.52*work;
      mat2 reach=mat2(cos(reachAngle),-sin(reachAngle),sin(reachAngle),cos(reachAngle));
      float settleAngle=(isCrew||isHand?-.48:1.02)*castSettle;
      mat2 settle=mat2(cos(settleAngle),sin(settleAngle),-sin(settleAngle),cos(settleAngle));
      if(isHand)objectNormal.yz=reach*objectNormal.yz;
      if(isWheel||isLever||isStone||isCrew||isHand)objectNormal.yz=siegeRotation*objectNormal.yz;
      if(isLever||isStone||isCrew||isHand)objectNormal.yz=settle*objectNormal.yz;
      #else
      float gripLength=length(waveArm.xy);
      float check=clamp((gripLength-1.)*4.,0.,1.);
      vec2 toolTurn=waveArm.xy/max(.5,gripLength);
      vec2 supportTurn=waveArm.zw;
      #ifdef STAFF_BEARER
      supportTurn.y=abs(supportTurn.y);
      #endif
      vec2 waveTurn=waveBone>3.5?toolTurn:supportTurn;
      // A struck bearer draws their working arm in while the support arm
      // braces. This uses the local witnessed impulse, independent of aim.
      #ifdef STAFF_BEARER
      float flinchTurn=(waveBone>3.5?-.26:.19)*check;
      #else
      float flinchTurn=(waveBone>3.5?-.19:.42)*check;
      #endif
      waveTurn=mat2(sqrt(1.-flinchTurn*flinchTurn),-flinchTurn,flinchTurn,sqrt(1.-flinchTurn*flinchTurn))*waveTurn;
      #ifndef STAFF_BEARER
      waveTurn.x=-waveTurn.x;
      #endif
      mat2 armRotation=mat2(waveTurn.y,-waveTurn.x,waveTurn.x,waveTurn.y);
      float slack=castSettle*(waveBone>3.5?1.:.60);
      #ifdef STAFF_BEARER
      float drop=.35*slack,sideDrop=-.61*slack;
      #else
      float drop=.83*slack,sideDrop=-.24*slack;
      #endif
      mat2 slackPitch=mat2(sqrt(1.-drop*drop),-drop,drop,sqrt(1.-drop*drop));
      mat2 slackRoll=mat2(sqrt(1.-sideDrop*sideDrop),sideDrop,-sideDrop,sqrt(1.-sideDrop*sideDrop));
      #ifdef STAFF_BEARER
      float kneeSweep=waveBone<1.5?.17:.24;
      #else
      float kneeSweep=waveBone<1.5?.28:.20;
      #endif
      float kneeArc=0.;
      if(waveBone>.5 && waveBone<2.5){
        // Folding just the knee brings the armored thigh and shin together.
        // The sole and the top of the leg keep their submitted attachment.
        float h=clamp((position.y-.13)/.49,0.,1.),arch=4.*h*(1.-h);
        float raised=(waveBone<1.5?1.:-1.)*(waveFeet.y-waveFeet.w);
        float flex=kneeSweep*castSettle+.108*smoothstep(.0,.165,raised)*min(1.,20.*(abs(waveFeet.x)+abs(waveFeet.z)));
        kneeArc=flex*arch*arch;
        objectNormal.y+=flex*8.*arch*(1.-2.*h)/.49*objectNormal.z;
      }
      if(waveBone>2.5){objectNormal.yz=slackPitch*armRotation*objectNormal.yz;objectNormal.xy=slackRoll*objectNormal.xy;}
      // Both world-registered boots keep their original stance. The hip and
      // shoulders turn with leg extension and lean over the supporting foot.
      float carryWeight=(waveBone>.5 && waveBone<2.5)?smoothstep(.19,.62,position.y):1.;
      float stride=clamp((waveFeet.x-waveFeet.z)*2.,-1.,1.);
      float stepping=min(1.,36.*(abs(waveFeet.x)+abs(waveFeet.z)));
      float support=clamp((waveFeet.y-waveFeet.w)*8.5,-1.,1.)*stepping;
      // Opposed walking arms cancel here. A received cast/strike produces
      // a coherent shoulder and pelvis follow-through on the same pose stream.
      float action=clamp((toolTurn.x+waveArm.z)*1.22,-1.,1.);
      float upper=smoothstep(.46,.89,position.y)*carryWeight;
      #ifdef STAFF_BEARER
      vec3 plantOffset=vec3(0.);
      float planted=0.;
      if(waveArm.w<0. && waveBone<2.5 && position.y>.048 && position.y<.86){
        // At mid-swing both feet can pass beneath the hips, but one is raised.
        float reach=max(abs(waveFeet.x),abs(waveFeet.z));
        float uneven=abs(waveFeet.y-waveFeet.w);
        planted=1.-smoothstep(.015,.055,max(reach,uneven));
      }
      if(planted>0.){
        // The knee opens as the hips sink toward the staff. The shin and
        // thigh share one solved knee and the foot stays on its sole.
        float load=clamp(-action,0.,1.);
        float weight=planted*(.55+.45*smoothstep(0.,.14,load))*(1.-smoothstep(.46,.73,load));
        if(waveBone>.5){
          bool staffSide=waveBone>1.5;
          vec3 ankle=vec3(staffSide?.170:-.170,.130,.033);
          vec3 knee=vec3(staffSide?.154:-.154,.350,-.056);
          vec4 shin=staffSide?vec4(-.03520,-.08396,-.20121,.97531):vec4(-.06850,.02664,.05354,.99586);
          vec4 thigh=staffSide?vec4(.04545,-.04011,.11829,.99113):vec4(.08309,.03134,-.10290,.99072);
          vec4 rest=vec4(0.,0.,0.,1.);
          shin=normalize(mix(rest,shin,weight));thigh=normalize(mix(rest,thigh,weight));
          vec3 calf=ankle+rotateStaffJoint(shin,position-ankle);
          vec3 socket=ankle+rotateStaffJoint(shin,knee-ankle);
          vec3 upperLeg=socket+rotateStaffJoint(thigh,position-knee);
          float joint=smoothstep(.32,.38,position.y),cuff=smoothstep(.048,.155,position.y);
          plantOffset=cuff*(mix(calf,upperLeg,joint)-position);
          vec3 facing=mix(rotateStaffJoint(shin,objectNormal),rotateStaffJoint(thigh,objectNormal),joint);
          objectNormal=mix(objectNormal,facing,cuff);
        }else{
          // The divided habit follows the hip, then gives at the hem and waist.
          float waist=smoothstep(.13,.48,position.y)*(1.-smoothstep(.62,.86,position.y));
          plantOffset=vec3(.032,-.045,.010)*(weight*waist);
        }
      }
      float twist=.105*stride*carryWeight+(.15*action+.11*check)*upper;
      float nod=(.125*action+.19*castSettle-.23*check)*upper;
      #else
      float twist=.18*stride*carryWeight-(.23*action+.17*check)*upper;
      float nod=(.175*action+.25*castSettle-.31*check)*upper;
      #endif
      mat2 pitch=mat2(sqrt(1.-nod*nod),-nod,nod,sqrt(1.-nod*nod));
      float turn=sqrt(1.-twist*twist);
      mat2 shoulders=mat2(turn,-twist,twist,turn);
      // The feet retain their world-registered stance. The shield carrier
      // folds behind its shield. The caster yields towards its free shoulder.
      #ifdef STAFF_BEARER
      float lean=.062*support*carryWeight+.135*check*upper;
      #else
      float lean=.062*support*carryWeight-.16*check*upper;
      #endif
      float level=sqrt(1.-lean*lean);
      mat2 hips=mat2(level,lean,-lean,level);
      objectNormal.yz=pitch*objectNormal.yz;
      objectNormal.xz=shoulders*objectNormal.xz;
      objectNormal.xy=hips*objectNormal.xy;
      #ifdef STAFF_BEARER
      // Set the chin into the cowl as the staff loads. The shoulders and
      // crown anchor the fold; neither the weapon nor the feet change pose.
      float tuck=0.;
      if(waveArm.w<0. && waveBone<.5){
        float load=clamp(-action,0.,1.);
        tuck=(.62+.38*smoothstep(0.,.08,load))*(1.-smoothstep(.32,.76,load));
        if(position.y>.91 && position.y<1.32){
          float slope=(position.y-.91)*.56<(1.32-position.y)*.90?.56:-.90;
          objectNormal.y/=1.-tuck*slope;
        }
      }
      #endif
      #endif
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      #ifdef SIEGE_ENGINE
      if(isWheel){
        vec2 axle=vec2(.325,waveBone<5.5?-.5:.5);
        transformed.yz=axle+siegeRotation*(position.yz-axle);
      }else if(isCrew||isHand){
        if(isHand){
          transformed.yz=shoulder+reach*(position.yz-shoulder);
          float towardsGlove=smoothstep(.015,.182,length(position-vec3(-.220,shoulder)));
          transformed.x+=.095*work*towardsGlove;
        }
        transformed.yz=crewOrigin+settle*siegeRotation*(transformed.yz-crewOrigin);
      }else if(isLever||isStone){
        transformed.yz=hingeOrigin+settle*siegeRotation*(position.yz-hingeOrigin);
        if(isStone){
          // A single stone comes up out of the sling only after the regular
          // loaded bit is set. With zero crew motion it sits in the stock cup.
          float seated=smoothstep(.837,.985,recovered);
          vec3 cupCentre=vec3(0.,hingeOrigin+settle*siegeRotation*(vec2(1.493,.618)-hingeOrigin));
          transformed+=(vec3(-.16,1.012,.515)-cupCentre)*(1.-seated);
          if(waveArm.w<.5)transformed=vec3(0.,hingeOrigin);
        }
      }else if(isPennant){
        float hem=smoothstep(.53,.84,position.z);
        transformed.x+=waveArm.z*hem;
        transformed.y-=.145*castSettle*hem;
      }
      #else
      #ifdef STAFF_BEARER
      transformed+=plantOffset;
      #endif
      if(waveBone>2.5){
        vec2 shoulder=vec2(.943,-.004);
        transformed.yz=shoulder+slackPitch*armRotation*(position.yz-shoulder);
        transformed.xy=vec2(0.,.943)+slackRoll*(transformed.xy-vec2(0.,.943));
      }else if(waveBone>.5){
        vec2 stepOffset=waveBone<1.5?waveFeet.xy:waveFeet.zw;
        float plantar=1.-smoothstep(.16,.60,position.y);
        transformed.zy+=stepOffset*plantar;
        transformed.z-=kneeArc;
      }
      transformed.yz=vec2(.66,.04)+pitch*(transformed.yz-vec2(.66,.04));
      #ifdef STAFF_BEARER
      // Rear cloth hangs from the lumbar strap. Its tips trail the hip swing.
      if(waveBone<.5 && position.z>.12){
        float hem=1.-smoothstep(.19,.65,position.y);
        transformed.x-=.063*stride*hem;
        transformed.z+=.035*abs(stride)*hem;
      }
      #endif
      transformed.xz=shoulders*transformed.xz;
      transformed.xy=vec2(0.,.62)+hips*(transformed.xy-vec2(0.,.62));
      transformed.x+=.063*support*carryWeight;
      // Carry the torso over the planted foot, then spring forward as the
      // trailing boot lifts. The sole vertices keep their sampled elevations.
      transformed.y+=.035*abs(support)*carryWeight;
      transformed.y-=(.043*stride*stride+.063*max(-action,0.)+.104*check+.30*castSettle)*carryWeight;
      transformed.z-=.054*castSettle*upper;
      #ifdef STAFF_BEARER
      float chin=(transformed.y-.91)*.56,hood=(1.32-transformed.y)*.90;
      transformed.y-=tuck*max(0.,min(chin,hood));
      #endif
      #endif
    `);
  };
  pool.material=mat;
}

export function createWaveShadows(capacity){
  // One instanced, depth-tested contact pass for the participant's visible
  // wave. Four transparent outer corners keep adjacent soft shadows separate.
  const geometry=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const material=new T.ShaderMaterial({
    transparent:true,depthTest:true,depthWrite:false,
    vertexShader:`varying vec2 point;void main(){
      point=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`,
    fragmentShader:`varying vec2 point;void main(){
      float radius=dot(point,point);
      float falloff=1.-smoothstep(.036,1.,radius);
      float core=1.-smoothstep(.0,.32,radius);
      gl_FragColor=vec4(.013,.020,.032,falloff*.40+core*.18);
      #include <colorspace_fragment>
    }`
  });
  const pool=new T.InstancedMesh(geometry,material,capacity);
  pool.instanceMatrix.setUsage(T.DynamicDrawUsage);pool.count=0;pool.frustumCulled=false;
  pool.name='Wave contact shadows';pool.renderOrder=-1;
  return pool;
}
const shadowMatrix=new T.Matrix4();
export function writeWaveShadow(pool,entity,groundHeight){
  // Keep a crowded lane inside the allocated instance range. Rendering a
  // pooled contact is optional and must never invalidate the whole draw.
  if(pool.count>=pool.instanceMatrix.count)return;
  const {x,z}=entity,siege=entity.type==='siege',w=siege?1.77:1.04,d=siege?1.88:.92;
  const y=groundHeight(x,z);
  const sx=groundHeight(x+w*.5,z)-groundHeight(x-w*.5,z);
  const sz=groundHeight(x,z+d*.5)-groundHeight(x,z-d*.5);
  shadowMatrix.set(w,0,0,x,sx,1,sz,y+.024,0,0,d,z,0,0,0,1);
  pool.setMatrixAt(pool.count++,shadowMatrix);
}
