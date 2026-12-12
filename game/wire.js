import {isStableSnapshotRow} from './snapshot-rows.js';
// Reliable ordered snapshot deltas. Each connection owns a baseline AFTER visibility filtering.
export const PROTOCOL=2;
const lists=new Set(['players','creeps','structures','sockets','field','effects','events','marks','chat']);
const nested=v=>v!==null&&typeof v==='object';
const stamp=v=>nested(v)?JSON.stringify(v):v;
export function createWireEncoder(){return {serial:0,rows:{},fields:{}};}

export function encodeState(cache,state,reset=false){
  const base=cache.serial++,seq=cache.serial,full=reset||!base;
  if(full){cache.rows={};cache.fields={};cache.identities={};}
  const top={},arrays={};
  for(const [key,value] of Object.entries(state)){
    if(!lists.has(key)||!Array.isArray(value)||value.some(v=>v.id===undefined)){
      const version=stamp(value);
      if(cache.fields[key]!==version){cache.fields[key]=version;top[key]=value;}
      continue;
    }
    const old=cache.rows[key]??=new Map();
    const priorRefs=key==='structures'||key==='field'||key==='events'?(cache.identities[key]??=new Map()):null;
    const order=value.map(item=>item.id), removed=[], changes=[];
    for(const item of value){
      if(priorRefs){
        if(priorRefs.get(item.id)===item)continue;
        if(isStableSnapshotRow(item))priorRefs.set(item.id,item);
        else priorRefs.delete(item.id);
      }
      let prior=old.get(item.id);
      if(!prior){prior={};old.set(item.id,prior);}
      let diff=null,deleted=null;
      for(const name of Object.keys(prior)){
        if(!(name in item)){(deleted??=[]).push(name);delete prior[name];}
      }
      for(const name of Object.keys(item)){
        const now=stamp(item[name]);
        if(prior[name]!==now){
          if(!full)(diff??={})[name]=item[name];
          prior[name]=now;
        }
      }
      if(diff||deleted)changes.push([item.id,diff,deleted]);
    }
    if(old.size!==value.length){
      const active=new Set(order);
      for(const id of old.keys())if(!active.has(id)){removed.push(id);old.delete(id);priorRefs?.delete(id);}
    }
    const priorOrder=cache.fields[key],reorder=!priorOrder||priorOrder.length!==order.length||priorOrder.some((id,i)=>id!==order[i]);
    if(reorder)cache.fields[key]=order;
    if(changes.length||removed.length||reorder)arrays[key]=[changes,removed,reorder?order:null];
  }
  return full?{type:'state',state:{...state,wireSeq:seq}}:{type:'delta',delta:{base,seq,top,arrays}};
}

export function applyStateDelta(previous,delta){
  if(!previous || previous.wireSeq!==delta.base)return null;
  const next={...previous,...delta.top,wireSeq:delta.seq};
  for(const [key,[updates,removed,order]] of Object.entries(delta.arrays)){
    const rows=new Map((previous[key]??[]).map(item=>[item.id,item]));
    for(const id of removed)rows.delete(id);
    for(const [id,changed,deleted] of updates){
      const item={...rows.get(id),...changed};
      if(deleted)for(const name of deleted)delete item[name];
      rows.set(id,item);
    }
    next[key]=order?order.map(id=>rows.get(id)):[...rows.values()];
  }
  return next;
}
