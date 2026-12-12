// Three unwinds its per-scene render lists after the object submission loop.
// A failed native draw must reach the UI after that unwind, so the next retry
// starts at the original render depth and can reuse the same scene resources.
export function guardDrawPasses(renderer){
  const submit=renderer.renderBufferDirect,render=renderer.render;
  let pass=null;
  renderer.renderBufferDirect=function(camera,scene,geometry,material,object,group){
    if(!pass)return submit.call(this,camera,scene,geometry,material,object,group);
    if(pass.failed)return;
    try{return submit.call(this,camera,scene,geometry,material,object,group);}
    catch(error){pass.failed=true;pass.error=error;}
  };
  renderer.render=function(scene,camera){
    const parent=pass,current={failed:false,error:null};
    pass=current;
    try{
      const result=render.call(this,scene,camera);
      if(current.failed)throw current.error;
      return result;
    }finally{pass=parent;}
  };
}

// Automatic restoration can wait for the driver. An explicit player retry
// must return control to the existing seat if that context is still absent.
export function createDrawRetry(unavailable,reset,ready){
  let pending=null,rejectActive=null;
  function attempt(){
    const reason=unavailable();
    if(reason)return Promise.reject(new Error(reason));
    if(pending)return pending;
    const interruption=new Promise((_,reject)=>{rejectActive=reject;});
    const prepare=Promise.resolve().then(()=>{
      const reason=unavailable();
      if(reason)throw new Error(reason);
      reset();return ready();
    });
    pending=Promise.race([prepare,interruption]).then(result=>{
      const reason=unavailable();
      if(reason)throw new Error(reason);
      return result;
    }).finally(()=>{pending=null;rejectActive=null;});
    return pending;
  }
  return {attempt,interrupt(reason){rejectActive?.(new Error(reason));}};
}
// A returning seat can synchronize before the world and shaders are ready.
// Allow 45 seconds without a completed preparation step. Once ready, give
// the first real frame its own ten seconds, independent of preparation.
export function firstFrameDelay(now,started,ready,progress){
  const due=ready?started+10000:Math.max(started,progress)+45000;
  return Math.max(0,due-now);
}
