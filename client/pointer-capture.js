// Each capture follows the original user gesture. Embedded engines may report
// success through document events while modern engines also return a Promise.
export function createAimCapture(canvas){
  const doc=canvas.ownerDocument;
  let allowRaw=true,pending=null;
  return function capture(){
    if(doc.pointerLockElement===canvas)return Promise.resolve(true);
    if(!canvas.requestPointerLock)return Promise.resolve(false);
    if(pending)return pending;
    pending=new Promise(resolve=>{
      let accepting=true,legacy=false,raw=false;
      function finish(captured){
        if(!accepting)return;
        accepting=false;clearTimeout(timer);
        doc.removeEventListener('pointerlockchange',change);
        doc.removeEventListener('pointerlockerror',denied);
        resolve(captured);
      }
      function change(){if(doc.pointerLockElement===canvas)finish(true);}
      function ordinary(){allowRaw=false;request(false);}
      function denied(){
        // The Promise has the failure reason. An event-only engine can report
        // an unsupported option only by sending this event.
        if(legacy&&accepting){if(raw)ordinary();else finish(false);}
      }
      function rejected(error){
        if(!accepting)return;
        if(raw&&(error?.name==='NotSupportedError'||error?.name==='TypeError'))ordinary();
        else finish(false);
      }
      function request(withRaw){
        raw=withRaw;legacy=false;
        try{
          const outcome=withRaw?canvas.requestPointerLock({unadjustedMovement:true}):canvas.requestPointerLock();
          if(outcome?.then)outcome.then(change,rejected);
          else legacy=true;
        }catch(error){rejected(error);}
      }
      const timer=setTimeout(()=>finish(doc.pointerLockElement===canvas),2500);
      doc.addEventListener('pointerlockchange',change);
      doc.addEventListener('pointerlockerror',denied);
      request(allowRaw);
    }).finally(()=>{pending=null;});
    return pending;
  };
}
