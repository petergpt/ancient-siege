// Track the last absolute CSS pixel, including motion over a menu. Reproject it
// when the canvas changes size. Leaving the viewport must never pin an order
// or edge scroll to the closest corner. Three's normalized y axis points up.
export function createOverheadPointer(){
  const point={x:0,y:0};
  let clientX,clientY,present=false;
  function reset(){
    clientX=clientY=undefined;
    present=false;
    point.x=point.y=0;
    return point;
  }
  function project(rect){
    if(!rect||![clientX,clientY,rect.left,rect.top,rect.width,rect.height].every(Number.isFinite))return reset();
    const x=clientX-rect.left,y=clientY-rect.top;
    if(x<0||y<0||x>=rect.width||y>=rect.height)return reset();
    point.x=2*x/rect.width-1;
    point.y=1-2*y/rect.height;
    present=true;
    return point;
  }
  return {point,reset,project,get present(){return present;},
    place(x,y,rect){clientX=x;clientY=y;return project(rect);}
  };
}

// Invert the authority's existing body-to-world rotation. Normalizing the
// screen diagonal before turning keeps either input axis inside its wire limit.
export function overheadAxes(mx,mz,yaw){
  if(!Number.isFinite(mx)||!Number.isFinite(mz)||!Number.isFinite(yaw))return {mx:0,mz:0};
  const len=Math.max(1,Math.hypot(mx,mz)),x=mx/len,north=mz/len;
  const sin=Math.sin(yaw),cos=Math.cos(yaw);
  return {mx:x*cos-north*sin,mz:x*sin+north*cos};
}

export function currentOverheadFrame(picture,state,received,now){
  return !!state&&picture?.arenaState===state&&
    now>=picture.arenaSubmittedAt&&now-picture.arenaSubmittedAt<=120&&
    now>=received&&now-received<=150;
}

// Walking and continuous actions use the current owner, independent of the
// cursor depth buffer. A newer receipt may arrive between two real frames.
export function freshOverheadControls(picture,state,received,now){
  const shown=picture?.arenaState;
  if(!shown||!state||shown.matchId!==state.matchId||shown.observerId!==state.observerId||
      shown.phase!==state.phase||state.paused||state.result||state.tick<shown.tick||
      (state!==shown&&state.tick===shown.tick))return false;
  const before=shown.players?.find(p=>p.id===shown.observerId);
  const owner=state.players?.find(p=>p.id===state.observerId);
  return !!owner&&owner.hp>0&&before?.hp>0&&owner.team===before.team&&owner.deaths===before.deaths&&
    owner.connected!==false&&now>=picture.arenaSubmittedAt&&now-picture.arenaSubmittedAt<=120&&
    now>=received&&now-received<=150;
}

// A physical down may land after a receipt but before its picture. Preserve
// its screen point for one fresh draw, including a tap released in the gap.
export function createOverheadPress(){
  let edge=null;
  return {
    get pending(){return !!edge;},
    clear(){edge=null;},
    press(code,point,state,owner,now){
      edge={code,x:point.x,y:point.y,state,owner:owner.id,team:owner.team,life:owner.deaths,
        slot:owner.slot,weapon:owner.weapon,at:now};
    },
    validate(state,owner,now){
      if(edge&&(!state||!owner||state.phase!=='live'||state.paused||state.result||owner.hp<=0||
          owner.connected===false||owner.flashUntil>state.time||owner.id!==edge.owner||
          state.observerId!==edge.owner||state.matchId!==edge.state.matchId||owner.deaths!==edge.life||
          owner.team!==edge.team||owner.weapon!==edge.weapon||owner.slot!==edge.slot||
          state.tick<edge.state.tick||(state.tick===edge.state.tick&&state!==edge.state)||
          now<edge.at||now-edge.at>120))edge=null;
      return !!edge;
    },
    take(state,owner,now){
      if(!this.validate(state,owner,now))return null;
      const result=edge;edge=null;return result;
    }
  };
}

// The server can simulate a round under the preceding acknowledged command
// or any intervening one. Only name a screen point if every possible firing
// command agrees. This also handles automatic fire and quick release.
export function createOverheadShotPoints(){
  const commands=[];
  let impact=null;
  return {
    get impact(){return impact;},
    clear(){commands.length=0;impact=null;},
    sent(seq,fire,point){
      commands.push({seq,fire,x:point.x,y:point.y});
      if(commands.length>96)commands.shift();
    },
    receive(previous,state,owner){
      if(!previous||previous.matchId!==state.matchId||previous.observerId!==owner.id||
          state.observerId!==owner.id||state.time<previous.time||state.tick<previous.tick||
          !Number.isSafeInteger(previous.ack)||!Number.isSafeInteger(state.ack)||state.ack<previous.ack){
        this.clear();return;
      }
      const time=owner.lastFired;
      if(!(time>previous.time&&time<=state.time))return;
      impact=null;
      const shot=state.events?.find(e=>e.type==='shot'&&e.actor===owner.id&&e.t===time);
      if(!shot||!Number.isSafeInteger(shot.serial))return;
      const first=commands.findIndex(c=>c.seq===previous.ack);
      const last=commands.findIndex(c=>c.seq===state.ack);
      if(first<0||last<first||last-first!==state.ack-previous.ack)return;
      let point;
      for(let i=first;i<=last;i++){
        const command=commands[i];
        if(!command.fire)continue;
        if(point&&(command.x!==point.x||command.y!==point.y))return;
        point=command;
      }
      if(point)impact={time,x:point.x,y:point.y};
    }
  };
}
