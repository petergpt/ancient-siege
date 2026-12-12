// Reuse only immutable projections of scalar public fields across broadcasts.
const priorRows=new WeakMap(),immutableRows=new WeakSet();
export const isStableSnapshotRow=row=>immutableRows.has(row);

export function stableProjection(entity,keys){
  const last=priorRows.get(entity);
  if(last?.keys===keys&&keys.every(k=>entity[k]===last.row[k]))return last.row;
  const row={};let stable=true;
  for(const k of keys){
    const value=entity[k];
    if(value===undefined)continue;
    row[k]=value;
    if(value!==null&&(typeof value==='object'||typeof value==='function'||Number.isNaN(value)))stable=false;
  }
  if(stable){Object.freeze(row);priorRows.set(entity,{keys,row});immutableRows.add(row);}
  else priorRows.delete(entity);
  return row;
}


// An event can have an arbitrary payload. Match all own property names and values
// on the next frame before reusing a scalar copy. Nested payloads use the normal wire encoder.
const previousEvents=new WeakMap();
export function stableEvent(event){
  const keys=Object.keys(event),last=previousEvents.get(event);
  if(last&&last.keys.length===keys.length&&keys.every((k,i)=>k===last.keys[i]&&event[k]===last.row[k]))return last.row;
  if(keys.some(k=>event[k]!==null&&(typeof event[k]==='object'||typeof event[k]==='function'||Number.isNaN(event[k])))){
    previousEvents.delete(event);
    return event;
  }
  const row=Object.freeze({...event});
  previousEvents.set(event,{keys,row});immutableRows.add(row);
  return row;
}
