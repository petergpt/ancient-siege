import assert from 'node:assert/strict';
import test from 'node:test';
import {seatEntry,chooseSeat,previousRoom,resumePrevious,clearPrevious,joinEntryRoom,writeSeat} from '../client/return-seat.js';

const original={room:'A1B2C3',token:'tab-local-original',playerId:'p2',opts:{mode:'practice'}};
const link='?room=0d1234';
function storage(entries={}){
  const map=new Map(Object.entries(entries));
  return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
}
const occupied=()=>storage({'siege.seat':JSON.stringify(original)});
test('a different explicit invite requires choice on every reload, without mutating a saved seat',()=>{
  const tab=occupied();
  for(let reload=0;reload<2;reload++)assert.deepEqual(seatEntry(link,tab),{invite:'0D1234',seat:original,conflict:true});
  assert.deepEqual(seatEntry('',tab).seat,original);
  assert.equal(chooseSeat(seatEntry(link,tab),'resume',tab),'/?room=A1B2C3');
  assert.deepEqual(JSON.parse(tab.getItem('siege.seat')),original);
});
test('selecting the private invite isolates its join and keeps the previous credential recoverable until welcome',()=>{
  const tab=occupied(),sibling=occupied(),entry=seatEntry(link,tab);
  assert.equal(chooseSeat(entry,'invite',tab),'/?room=0D1234');
  assert.deepEqual(seatEntry(link,tab),{invite:'0D1234',conflict:false,seat:null});
  assert.equal(previousRoom(tab),original.room);
  assert.equal(chooseSeat(entry,'invite',tab),'');
  assert.deepEqual(JSON.parse(sibling.getItem('siege.seat')),original);
  assert.equal(resumePrevious(tab),'/?room=A1B2C3');assert.deepEqual(seatEntry('',tab).seat,original);
  assert.equal(previousRoom(tab),'');
  chooseSeat(seatEntry(link,tab),'invite',tab);clearPrevious(tab);assert.equal(previousRoom(tab),'');
});
test('fresh tabs and exact invite reloads do not get a conflict, and room guards never cross into fresh solo joins',()=>{
  for(const link of ['', '?room=a1b2c3','?room=Oops','?room=%3Cscript%3E'])assert.equal(seatEntry(link,occupied()).conflict,false);
  assert.deepEqual(seatEntry(link,storage()),{invite:'0D1234',conflict:false,seat:null});
  assert.deepEqual(joinEntryRoom('0D1234','private',false,link),{entryRoom:'0D1234'});
  assert.deepEqual(joinEntryRoom('A1B2C3','practice',true,'?room=a1b2c3'),{entryRoom:'A1B2C3'});
  for(const [room,mode,recovering] of [['0D1234','practice',false],['A1B2C3','private',true],['','private',false]])assert.deepEqual(joinEntryRoom(room,mode,recovering,link),{});
});
test('unavailable or unusable storage preserves entry. An unsuccessful backup cannot clear the old seat',()=>{
  for(const bad of [null,storage({'siege.seat':'{}'}),storage({'siege.seat':'broken'})])assert.deepEqual(seatEntry(link,bad),{invite:'0D1234',conflict:false,seat:null});
  const tab=occupied(),entry=seatEntry(link,tab);
  tab.setItem=()=>{throw Error('Quota');};assert.throws(()=>chooseSeat(entry,'invite',tab),/Quota/);
  assert.deepEqual(JSON.parse(tab.getItem('siege.seat')),original);
});

test('a full or inaccessible tab keeps a matching credential usable and never claims another seat is saved',()=>{
  const tab=occupied(),other={...original,room:'FFFFFF',token:'other'};
  tab.setItem=()=>{throw new Error('QuotaExceededError');};
  assert.equal(writeSeat({...original,mutedText:['p4']},tab),true);
  assert.equal(writeSeat(other,tab),false);
  assert.deepEqual(seatEntry('',tab).seat,original);
  assert.equal(writeSeat(original,null),false);
  const fresh=storage({'unrelated':'keep me','siege.previousSeat':JSON.stringify(other)});
  assert.equal(writeSeat(original,fresh),true);
  assert.deepEqual(seatEntry('',fresh).seat,original);assert.equal(previousRoom(fresh),'');
  writeSeat(null,fresh);assert.equal(seatEntry('',fresh).seat,null);
  assert.equal(fresh.getItem('unrelated'),'keep me');
});

test('copied invitations round-trip through the chooser and seat conflict without sharing credentials',async()=>{
  const {roomInvitePath,parseRoomQuery}=await import('../client/room-invite.js');
  const {initialSelection,starterEntry}=await import('../client/menu-selection.js');
  for(const [variant,roster] of [['regular','5v5'],['tower-race','5v5'],['lane-camp','5v5'],['ancient-assault','5v5'],['loadout','5v5'],['loadout','6v6']]){
    const path=roomInvitePath({room:'0d1234',variant,roster,token:original.token,region:'elsewhere'});
    assert.equal(path,'/?room=0D1234&mode='+variant+(roster==='6v6'?'&roster=6v6':''));
    const search=path.slice(1),tab=occupied();
    assert.deepEqual(starterEntry(initialSelection(search)),{mode:'private',variant,room:'0D1234',roster});
    assert.equal(chooseSeat(seatEntry(search,tab),'invite',tab,search),path);
    assert.deepEqual(JSON.parse(tab.getItem('siege.previousSeat')),original);
  }
  assert.equal(roomInvitePath({room:'0D1234'}),'/?room=0D1234&mode=regular');
  for(const search of ['?room=A1B2C3&room=0D1234','?room=&mode=loadout','?room=A1B2C3&mode=private','?room=A1B2C3&roster=6v6','?room=A1B2C3&mode=ancient-assault&roster=6v6','?room=A1B2C3&mode=tower-race&mode=tower-race']){
    assert.equal(parseRoomQuery(search),null);
    assert.equal(seatEntry(search,occupied()).invite,'');
  }
});
