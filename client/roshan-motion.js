// Presentation follows measured body travel and locally visible facing. Server state owns damage and timing.
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const ease=(from,to,rate,dt)=>from+(to-from)*(1-Math.exp(-rate*dt));
const angle=(radians)=>Math.atan2(Math.sin(radians),Math.cos(radians));
export function poseRoshan(entity,actor,elapsed,clock,dt,travelled,emit){
  const mesh=actor.mesh,{arms,legs,chest,elbows,jaw}=mesh.userData;
  const turn=actor.facing===undefined?0:angle(mesh.rotation.y-actor.facing);
  actor.facing=mesh.rotation.y;
  // World coordinates can advance once per snapshot while several display frames repeat.
  // Preserve each genuine displacement once and hold its velocity until the next network frame.
  const move=travelled<1.4?travelled:0;
  if(move>.001){
    const interval=elapsed-(actor.moveAt??(elapsed-dt));
    actor.speed=move/Math.max(dt,interval);actor.moveAt=elapsed;
  }else if(elapsed-(actor.moveAt??-1)>.15)actor.speed=0;
  const turnTravel=Math.min(Math.abs(turn),2.8*dt)*.54;
  const prev=actor.stride??0;
  actor.stride=prev+(move+turnTravel)*Math.PI/1.56;
  actor.pace=ease(actor.pace??0,clamp(((actor.speed??0)+turnTravel/dt)*.74,0,1),10,dt);
  const phase=actor.stride,pace=actor.pace;
  if(Math.floor(phase/Math.PI)>Math.floor(prev/Math.PI))emit('roshan-foot');
  const breathPhase=elapsed/3.8;
  if(actor.breathCycle!==undefined&&Math.floor(breathPhase)>actor.breathCycle&&!entity.windup)emit('roshan-breath');
  actor.breathCycle=Math.floor(breathPhase);
  const breath=Math.sin(2*Math.PI*breathPhase),sway=Math.cos(phase)*pace;
  const wind=entity.windup,slam=wind==='slam';
  const fraction=wind?clamp(1-(entity.windupEnd-clock)/(slam?1.2:.8),0,1):0;
  if(actor.wind&&!wind){actor.impactAt=elapsed;actor.strike=actor.wind;}
  actor.wind=wind;
  const fall=clamp(1-(elapsed-(actor.impactAt??-5))/.36,0,1);
  const pitch=wind?-.10-.11*fraction:fall*.15+breath*.018;
  chest.rotation.x=ease(chest.rotation.x,pitch,wind?6:20,dt);
  const sweepTwist=wind==='sweep'?.20*fraction:actor.strike==='sweep'?-.16*fall:0;
  chest.rotation.y=ease(chest.rotation.y,clamp(turn/dt,-1.9,1.9)*.09+sway*.048+sweepTwist,8,dt);
  if(jaw)jaw.rotation.x=ease(jaw.rotation.x,wind?-.10-.23*fraction:-.04-.022*breath,10,dt);
  chest.rotation.z=ease(chest.rotation.z,wind==='sweep'?-.14:sway*.049,7,dt);
  chest.position.y=1.70+.061*breath+pace*Math.abs(Math.sin(phase))*.08-fall*.095;
  chest.scale.set(1+.016*breath,1+.023*breath,1+.027*breath);
  for(let i=0;i<2;i++){
    const side=i?1:-1,cycle=phase+i*Math.PI;
    const leg=legs[i],arm=arms[i],raised=wind&&(slam||!i);
    const swing=pace*Math.cos(cycle);
    leg.rotation.x=-.30*swing;
    leg.position.y=1.70+.19*pace*Math.max(0,Math.sin(cycle))+.52*Math.max(0,-Math.sin(leg.rotation.x));
    const backswing=slam?1.89+fraction*.40:1.02+fraction*.47;
    const punch=fall&&(actor.strike==='slam'||!i);
    const armPitch=raised?backswing:punch?.53*fall:swing*.37+breath*.06;
    arm.rotation.x=ease(arm.rotation.x,armPitch,raised?8:fall?28:9,dt);
    arm.rotation.z=ease(arm.rotation.z,raised?side*(slam?.26:.65):0,8,dt);
    const crossBody=wind==='sweep'&&!i?.46:actor.strike==='sweep'&&!i?-.43*fall:0;
    arm.rotation.y=ease(arm.rotation.y,crossBody,fall?19:8,dt);
    if(elbows) {
      // The folding foreclaw and the counterweight share the already disclosed
      // wind-up window. The committed release follows its original facing.
      const fold=raised?.22+.53*fraction:punch?-.24*fall:.13+swing*.12;
      elbows[i].rotation.x=ease(elbows[i].rotation.x,fold,punch?22:10,dt);
      elbows[i].rotation.z=ease(elbows[i].rotation.z,side*(raised?.18*fraction:.06),8,dt);
    }
  }
}
