import {localPlay} from './match-host.js';
import {parseRoomQuery,selectedInvitePath} from './room-invite.js';
import {WEB_VERSION} from './web-version.js';
// Open the reserved seat as soon as the boot module runs. The authority limits
// unacknowledged frames while the rest of the client imports and builds the world.
import {PROTOCOL} from '../game/wire.js';
const activeKey='siege.seat', previousKey='siege.previousSeat';
export const fountainReceiptKey='siege.fountain-receipt';
function tabStorage(){if(localPlay)return null;try{return globalThis.sessionStorage;}catch{return null;}}
const code=value=>typeof value==='string'&&/^[A-F0-9]{6}$/i.test(value)?value.toUpperCase():'';
export function invitationRoom(search=location.search){
  return parseRoomQuery(search)?.room ?? '';
}
function readSeat(storage,key){
  try {
    const seat=JSON.parse(storage.getItem(key)||'null');
    if(typeof seat?.token==='string'&&seat.token&&code(seat.room)&&seat.opts&&typeof seat.opts==='object')return seat;
  } catch {}
  return null;
}
export const seatStorageNotice='This tab cannot save your seat. Keep it open. Refreshing will lose access to this match.';
export function writeSeat(value,storage=tabStorage()){
  // The tab's optional receipt witness has no credential. Retire it before
  // switching the reservation, including human takeover of the same slot.
  const existing=readSeat(storage,activeKey);
  if(!value || !existing || existing.token!==value.token || existing.room!==value.room || existing.playerId!==value.playerId){
    try{storage.removeItem(fountainReceiptKey);}catch{}
  }
  if(!value){try{storage.removeItem(activeKey);}catch{}return false;}
  try{
    storage.setItem(activeKey,JSON.stringify(value));
    clearPrevious(storage);
    return true;
  }catch{
    // A larger preference update can fail even while the original seat still fits.
    const existing=readSeat(storage,activeKey);
    return Boolean(existing&&existing.token===value.token&&code(existing.room)===code(value.room));
  }
}
export function seatEntry(search=location.search,storage=tabStorage()){
  const invite=invitationRoom(search),seat=readSeat(storage,activeKey);
  return {invite,seat,conflict:Boolean(invite&&seat&&code(seat.room)!==invite)};
}
export function joinEntryRoom(room,mode,recovering,search=location.search){
  const invite=invitationRoom(search);
  return invite&&invite===code(room)&&(recovering||mode==='private')?{entryRoom:invite}:{};
}
export function chooseSeat(entry,choice,storage=tabStorage(),search=globalThis.location?.search??('?room='+entry.invite)){
  const latest=readSeat(storage,activeKey);
  if(!entry.conflict||!latest||latest.token!==entry.seat.token||code(latest.room)!==code(entry.seat.room))return '';
  if(choice==='resume')return '/?room='+code(latest.room);
  if(choice!=='invite')return '';
  // Preserve the old credential in this tab until another seat is confirmed.
  const destination=selectedInvitePath(entry.invite,search);
  storage.setItem(previousKey,storage.getItem(activeKey));
  storage.removeItem(activeKey);
  return destination;
}
export function previousRoom(storage=tabStorage()){
  return code(readSeat(storage,previousKey)?.room);
}
export function resumePrevious(storage=tabStorage()){
  const seat=readSeat(storage,previousKey);
  if(!seat||readSeat(storage,activeKey))return '';
  storage.setItem(activeKey,storage.getItem(previousKey));
  storage.removeItem(previousKey);
  return '/?room='+code(seat.room);
}
export function clearPrevious(storage=tabStorage()){
  try{storage.removeItem(previousKey);}catch{}
}
let pending;
export function reserveReturningSeat(){
  const {seat,conflict}=seatEntry();
  if(!seat||conflict||pending)return;
  const socket=new WebSocket(new URL('/ws',location.origin.replace(/^http/,'ws')));
  const queued=[];
  pending={seat,socket,queued};
  socket.onmessage=message=>{
    if(queued.length<32)queued.push(message);
    else socket.close();
  };
  const release=import('../game/release.js');
  release.catch(()=>socket.close());
  socket.onopen=async()=>{
    try{
      const {BUILD}=await release;
      if(socket.readyState===WebSocket.OPEN)socket.send(JSON.stringify({...seat.opts,type:'join',build:BUILD,protocol:PROTOCOL,webVersion:WEB_VERSION,delta:true,room:seat.room,token:seat.token,seatRecovery:1,...joinEntryRoom(seat.room,seat.opts.mode,true)}));
    }catch{socket.close();}
  };
}
export function takeReturningSeat(seat){
  const entry=pending;pending=null;
  if(!entry)return null;
  if(entry.seat.token!==seat.token||entry.seat.room!==seat.room||entry.socket.readyState>=WebSocket.CLOSING){
    entry.socket.close();return null;
  }
  return entry;
}
