// Reserve pointer capture inside the purchase gesture. A later owner receipt
// decides whether to return to the battlefield or release that reservation.
export function createArmoryReturn({lock, locked, dragMode, canReturn, shouldRelease, unlock, restore}) {
  let order=null;
  function release(entry) {
    if (!entry.wasLocked && !order && locked() && shouldRelease(entry.origin)) unlock(entry.origin);
  }
  function resolve(entry) {
    if (entry!==order || !entry.accepted || !entry.ready) return;
    order=null;
    if (!canReturn(entry.origin)) { release(entry); return; }
    restore(entry.drag || (!entry.keepCursor && !locked()), entry.keepCursor);
  }
  function cancel() {
    if (!order) return;
    const previous=order;
    order=null;
    release(previous);
  }
  return {
    begin(seq,origin,keepCursor=false) {
      cancel();
      const entry={seq,origin,keepCursor,drag:dragMode(),wasLocked:locked(),accepted:false,ready:false};
      order=entry;
      if (entry.keepCursor || entry.drag || entry.wasLocked) { entry.ready=true; return; }
      const settled=()=>{
        entry.ready=true;
        if (order===entry) resolve(entry); else release(entry);
      };
      try { Promise.resolve(lock()).then(settled,settled); }
      catch { settled(); }
    },
    finish({seq,origin,accepted}) {
      if (!order || seq!==order.seq || origin!==order.origin) return;
      if (!accepted) { cancel(); return; }
      order.accepted=true;
      resolve(order);
    },
    cancel,
    get pending(){return order!==null;},
  };
}
