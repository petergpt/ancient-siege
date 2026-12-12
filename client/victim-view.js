// The onscreen canvas retains the last submitted image for browser composition.
// Never sample its default framebuffer after a swap, and never redraw the world
// at a dead player's camera. A lost, resized or unproven surface is covered.
const FRESH_MS=350, REGULAR_MS=1100, REDUCED_MS=320;

export function createVictimView(canvas){
  let last=null,holding=null,veil=null;
  function fresh(t,now){return Number.isFinite(t)&&now>=t&&now-t<=FRESH_MS;}
  function sameSize(s){
    return s.width===canvas.width&&s.height===canvas.height&&s.cssWidth===canvas.clientWidth&&s.cssHeight===canvas.clientHeight;
  }
  function layer(){
    if(!veil){
      veil=canvas.ownerDocument.createElement('div');veil.id='victim-view';veil.setAttribute('aria-hidden','true');
      veil.style.cssText='position:fixed;inset:0;pointer-events:none;overflow:hidden;';
      canvas.after(veil);
    }
    return veil;
  }
  function normal(){
    if(!veil||veil.hidden)return;
    veil.hidden=true;delete canvas.dataset.deathView;delete veil.dataset.weapon;delete veil.dataset.deathView;
    canvas.style.removeProperty('transform');
    veil.style.removeProperty('--death-progress');
  }
  function neutral(){
    const cover=layer();cover.hidden=false;
    canvas.dataset.deathView=cover.dataset.deathView='neutral';
    delete cover.dataset.weapon;cover.style.removeProperty('--death-progress');
    canvas.style.removeProperty('transform');
    cover.style.background='radial-gradient(ellipse at 50% 35%,#2b3541,#101826 56%,#080b12)';
    return 'neutral';
  }
  function clear(){
    last=holding=null;
    if(veil&&!veil.hidden)neutral();
  }
  function beginNormal(){
    // A draw can throw after touching the visible surface. Do not reuse the
    // preceding success if this submission fails partway through.
    last=holding=null;
  }
  // Keep the CSS dimensions used to submit this exact camera. Capture and
  // presentation still compare them to the current live surface above.
  function submitted(state,player,scope,now,cssWidth=canvas.clientWidth,cssHeight=canvas.clientHeight){
    normal();
    if(!scope||!player||!state||!scope.ownerId||!Number.isSafeInteger(scope.epoch)||
       !Number.isSafeInteger(scope.deaths)||scope.deaths!==player.deaths||
       scope.ownerId!==player.id||scope.povId!==player.id||state.observerId!==player.id||
       !state.matchId||scope.matchId!==state.matchId||!(player.hp>0)||state.phase!=='live'||
       state.result||state.paused||player.flashUntil>state.time||player.scoped&&player.weapon==='marksman'||
       !fresh(scope.receivedAt,now)||canvas.width<1||canvas.height<1||cssWidth<1||cssHeight<1||canvas.ownerDocument.hidden)return;
    last={ownerId:player.id,matchId:state.matchId,epoch:scope.epoch,deaths:scope.deaths,
      submittedAt:now,receivedAt:scope.receivedAt,weapon:player.weapon,width:canvas.width,height:canvas.height,
      cssWidth,cssHeight};
  }
  function capture(ownerId,identity,now=performance.now()){
    const source=last;last=null;holding=null;
    if(!source||canvas.ownerDocument.hidden||ownerId!==source.ownerId||source.matchId!==identity?.matchId||
       source.epoch!==identity.epoch||source.deaths!==identity.deaths||!sameSize(source)||
       !fresh(source.submittedAt,now)||!fresh(source.receivedAt,now)){neutral();return false;}
    holding={...source,capturedAt:now,elapsed:0};
    return true;
  }
  function present(state,cue,now){
    const h=holding,elapsed=cue.elapsedSeconds,owner=state?.players?.find(p=>p.id===cue.ownerId);
    const duration=cue.reducedMotion?REDUCED_MS:REGULAR_MS;
    if(!h||cue.neutralOnly||!owner||owner.hp>0||owner.deaths!==h.deaths+1||
       owner.reviveAt>state.time||state.phase!=='live'||state.result||state.paused||state.matchId!==h.matchId||
       cue.matchId!==h.matchId||cue.ownerId!==h.ownerId||cue.epoch!==h.epoch||
       !Number.isFinite(elapsed)||elapsed<h.elapsed||
       now<h.capturedAt||!sameSize(h)||canvas.ownerDocument.hidden){
      holding=null;return neutral();
    }
    h.elapsed=elapsed;
    const p=Math.min(1,elapsed*1000/duration),fall=p*p*(3-2*p),cover=layer();
    cover.hidden=false;canvas.dataset.deathView=cover.dataset.deathView='victim';
    cover.dataset.weapon=h.weapon??'';cover.style.setProperty('--death-progress',p.toFixed(4));
    if(cue.reducedMotion)canvas.style.transform='';
    else{
      // Keep the rotated source over every viewport pixel, even on ultrawide
      // or portrait displays. The transform must never uncover the page below.
      const degrees=3.2*fall,angle=degrees*Math.PI/180,aspect=h.cssWidth/h.cssHeight;
      // Magnification is constant once the fall settles. Inspecting the
      // retained scene can pan it without pulsing the apparent zoom.
      const xShift=-(cue.lookX??0)*4*fall,yShift=(-1.5-(cue.lookY??0)*3)*fall;
      const xExtent=1+.08*fall,yExtent=1+.09*fall;
      const c=Math.cos(angle),s=Math.sin(angle);
      const scale=Math.max(c*xExtent+yExtent*s/aspect,c*yExtent+xExtent*s*aspect)+2*fall/Math.min(h.cssWidth,h.cssHeight);
      canvas.style.transform=`translate(${xShift.toFixed(3)}%,${yShift.toFixed(3)}%) rotate(${degrees.toFixed(3)}deg) scale(${scale.toFixed(5)})`;
    }
    cover.style.background=`radial-gradient(ellipse at 50% 47%,rgba(16,13,13,${(.09+.25*fall).toFixed(3)}) 18%,rgba(13,10,12,${(.51+.31*fall).toFixed(3)}) 100%)`;
    return 'victim';
  }
  function dispose(){normal();veil?.remove();veil=null;last=holding=null;}
  return {beginNormal,submitted,capture,present,clear,dispose};
}
