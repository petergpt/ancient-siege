import * as T from 'three';
import {operatorFrame,consecutiveOperatorView,positionedOperator,scopedLoss,stillDead} from './operator-defeat.js';
import {createOperatorDepth} from './operator-witness-depth.js';

const LIMIT=2,REGULAR=.48,REDUCED=.18;

// Roster slots survive a takeover. An overhead picture may only retain
// the same connected occupant; unidentified older rows cannot supply it.
function occupantKey(row){
  if(row?.connected!==true||typeof row.bot!=='boolean'||
     ![row.id,row.name,row.callsign,row.faction,row.role].every(v=>typeof v==='string'&&v.length))return null;
  return JSON.stringify([row.id,row.bot,row.name,row.callsign,row.faction,row.role,row.team]);
}

export function createOperatorDefeats(renderer,scene,clearSight,poseFall){
  const depth=createOperatorDepth(renderer),gl=renderer.getContext();
  const active=[],candidates=[],sampled=[],screen=new T.Vector3(),pos=new T.Vector3();
  let context=null,prior=null,disabled=false;
  function retire(e){scene.remove(e.actor.mesh);}
  function detachCallbacks(){
    for(const entry of candidates)if(entry.body.onAfterRender===entry.after)entry.body.onAfterRender=entry.original;
    candidates.length=0;
  }
  function reset(){
    detachCallbacks();for(const e of active)retire(e);active.length=0;context=prior=null;sampled.length=0;depth.reset();
  }
  function clearPoint(p,id){
    const {state,scope,camera,held,heldCamera,ownerSight}=context;
    return (!ownerSight||ownerSight(p,id))&&clearSight(state,scope,camera,p.x,p.y,p.z,id,held,heldCamera);
  }
  function pointOn(mesh){mesh.updateWorldMatrix(true,false);return new T.Vector3(0,1.52,0).applyMatrix4(mesh.matrixWorld);}
  function validBody(mesh){
    const body=mesh?.children[0];
    if(!body?.isMesh||!body.visible||!body.geometry?.getAttribute('position')||!body.material?.visible||
      body.material.transparent||!body.material.depthWrite||!body.material.depthTest||!body.material.colorWrite||
      body.isInstancedMesh||body.morphTargetInfluences||Array.isArray(body.material))return null;
    return body;
  }
  function sourceClear(s){
    return clearPoint(s.point,s.row.id)&&clearPoint(pos.set(s.row.x,s.row.y+(s.row.crouched?.71:.98),s.row.z),s.row.id);
  }
  function start(state,scope,camera,held,heldCamera,actors,reduced,now,ownerSight=null){
    detachCallbacks();sampled.length=0;
    const frame=operatorFrame(state,scope,now);
    if(!frame||gl.isContextLost()||typeof gl.createQuery!=='function'){reset();return;}
    const ownerKey=ownerSight?occupantKey(state.players.find(p=>p.id===frame.owner)):null;
    if(ownerSight&&!ownerKey){reset();return;}
    if(prior&&(prior.camera!==camera||prior.ownerKey!==ownerKey||!consecutiveOperatorView(prior.frame,frame)))reset();
    context={state,scope,camera,held,heldCamera,frame,ownerSight,ownerKey};
    const last=prior;prior=null;
    const seen=new Set();
    if(last){
      for(const entry of last.samples){
        if(!entry.submitted||!depth.passed(entry.slot,last.held))continue;
        if(entry.effect){seen.add(entry.effect);continue;}
        const row=state.players.find(p=>p.id===entry.row.id);
        if(active.length>=LIMIT||actors.get(entry.row.id)!==entry.actor||
          (ownerSight&&(!entry.occupant||entry.occupant!==occupantKey(row)))||
          !scopedLoss(entry,row,last.frame,frame,state.events)||!sourceClear(entry))continue;
        const actor=entry.actor,outer=actor.mesh,visual=new T.Group();
        visual.name='Witnessed operator fall';
        visual.userData.operatorId=row.id;
        // Keep the posed model at its previous world transform. Move the entire
        // skeleton hierarchy together with its equipment. No new pose is sampled.
        visual.add(...outer.children.slice());outer.add(visual);
        actor.marker.visible=false;actor.flash.visible=false;actors.delete(row.id);
        const effect={visual,actor,body:entry.body,row,occupant:entry.occupant,life:row.deaths,point:entry.point.clone(),
          reduced:!!reduced,born:now,duration:reduced?REDUCED:REGULAR};
        active.push(effect);seen.add(effect);
      }
    }
    for(let i=active.length-1;i>=0;i--){
      const e=active[i],row=state.players.find(p=>p.id===e.row.id),age=(now-e.born)/1000;
      if(!seen.has(e)||age<0||age>=e.duration||!stillDead(e,row,frame)||(ownerSight&&e.occupant!==occupantKey(row))||!sourceClear(e)){
        retire(e);active.splice(i,1);continue;
      }
      poseFall(e.visual,{elapsedSeconds:age,durationSeconds:e.duration,crouched:!!e.row.crouched,
        role:e.row.role,skin:e.actor.skin,reducedMotion:e.reduced});
      if(!clearPoint(pointOn(e.body),e.row.id)){retire(e);active.splice(i,1);}
    }
  }
  function track(entry){
    const body=entry.body,original=body.onAfterRender;
    entry.original=original;entry.submitted=false;
    entry.after=function(r,world,camera,...args){
      original.call(this,r,world,camera,...args);
      if(world!==scene||camera!==context?.camera)return;
      const target=r.getRenderTarget();
      if(context.ownerSight ? target?.depthTexture?.name!=='Local overhead submitted depth' : target!==null)return;
      entry.target=target;entry.submitted=true;
    };
    body.onAfterRender=entry.after;candidates.push(entry);
  }
  function beforeWorld(actors){
    if(!context)return;
    const {state,frame,camera}=context;
    for(const e of active)track({effect:e,body:e.body,point:pointOn(e.body)});
    if(candidates.length>=LIMIT)return;
    const choices=[];
    for(const row of state.players){
      if(!positionedOperator(row)||!(row.hp>0)||row.team!==1-frame.team||row.connected===false)continue;
      const actor=actors.get(row.id),body=validBody(actor?.mesh);if(!body)continue;
      const point=pointOn(body);screen.copy(point).project(camera);
      if(screen.z<=-1||screen.z>=1||Math.abs(screen.x)>=.98||Math.abs(screen.y)>=.98)continue;
      const occupant=context.ownerSight?occupantKey(row):null;
      if(context.ownerSight&&!occupant)continue;
      choices.push({row,actor,body,point,occupant,score:screen.x*screen.x+screen.y*screen.y});
    }
    choices.sort((a,b)=>a.score-b.score);
    for(const entry of choices){
      if(candidates.length>=LIMIT)break;
      if(sourceClear(entry))track(entry);
    }
  }
  function worldDrawn(camera){
    if(!context)return;
    for(const entry of candidates)if(entry.submitted&&entry.target===renderer.getRenderTarget())sampled.push(entry);
    detachCallbacks();depth.startWorld(sampled,camera);
  }
  function finish(camera,hasHeld,submittedAt){
    if(!context)return;
    depth.endHeld(sampled,camera,hasHeld);
    prior={camera:context.camera,ownerKey:context.ownerKey,frame:{...context.frame,now:submittedAt},samples:sampled.slice(),held:hasHeld};context=null;
  }
  function safe(fn){
    return (...args)=>{
      if(disabled)return;
      try{return fn(...args);}
      catch(error){disabled=true;reset();console.warn('Witnessed operator fall unavailable',error);}
    };
  }
  function prepare(camera,bodies){
    // Preparation must not disable a later live witness after context recovery.
    try{depth.prepare(camera,bodies);}
    catch(error){console.warn('Operator visibility preparation deferred',error);}
  }
  return {prepare,start:safe(start),beforeWorld:safe(beforeWorld),worldDrawn:safe(worldDrawn),finish:safe(finish),
    reset,dispose(){reset();depth.dispose();}};
}
