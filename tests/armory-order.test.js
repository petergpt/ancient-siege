import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,stepGame,setInput,snapshot} from '../game/core.js';
import {WEAPONS} from '../game/combat.js';
import {seatPlayer} from '../server/protocol.js';

function scenario(mode='private',team=0){
  const g=createGame({mode,seed:57531});g.phase='live';g.time=64;g.combatPulse=2;g.nextWave=Infinity;
  for(const p of g.players)p.bot=false;
  const p=g.players[team*5],ally=g.players[team*5+1],enemy=g.players[(1-team)*5];
  let seq=0;
  const command=(fields,who=p)=>{const input={seq:++seq,...fields};assert(setInput(g,who.id,input));stepGame(g);return input;};
  const kill=(who=p)=>{who.protectionUntil=-999;g.damage(who,1000);assert.equal(who.hp,0);};
  const decision=(who=p,viewer=who)=>snapshot(g,viewer.id).players.find(row=>row.id===who.id);
  const losses=(who=p)=>decision(who).lostPrimary;
  const settle=()=>{p.respawnAt=g.time+1/64;stepGame(g);assert(p.hp>0);};
  p.credits=6000;
  return {g,p,ally,enemy,command,kill,decision,losses,settle};
}

for(const side of [0,1])test('death shows only an actual paid primary to its owner, side '+side,()=>{
  const {g,p,ally,enemy,command,kill,decision,losses,settle}=scenario('private',side);
  const purchase=command({buy:'rifle'});assert.equal(p.armoryReceipt.inputSeq,purchase.seq);
  assert.equal(p.armoryReceipt.cost,WEAPONS.rifle.price);
  assert(!g.events.some(e=>e.type==='purchase'&&Object.hasOwn(e,'inputSeq')));
  command({slot:'sidearm'});kill();
  assert.deepEqual(losses(),{id:'rifle',death:1});
  for(const other of [ally,enemy])assert.equal(decision(p,other).lostPrimary,undefined);
  const user={playerId:p.id,ack:p.input.seq};
  seatPlayer(g,user,false);seatPlayer(g,user,true);assert.deepEqual(losses(),{id:'rifle',death:1});
  const debit=p.credits,first=command({buy:['rifle']});
  assert.equal(p.armoryReceipt.type,'queued');assert.equal(p.armoryReceipt.inputSeq,first.seq);assert.equal(p.credits,debit);
  const next=command({buy:['smg']});
  assert.equal(setInput(g,p.id,next),false);seatPlayer(g,{playerId:p.id,ack:next.seq},false);
  seatPlayer(g,{playerId:p.id,ack:next.seq},true);settle();
  assert.equal(p.armoryReceipt.type,'purchase');assert.equal(p.armoryReceipt.inputSeq,next.seq);
  assert.deepEqual(p.armoryReceipt.items,['smg']);assert.equal(p.primary.id,'smg');
  assert.equal(p.credits,debit-WEAPONS.smg.price);assert.equal(losses(),undefined);
  assert.equal(setInput(g,p.id,next),false);stepGame(g);
  assert.equal(g.events.filter(e=>e.type==='purchase'&&e.actor===p.id).length,2);
  assert.equal(decision(p,ally).armoryReceipt,undefined);
});

test('paid identity follows a transferred drop without exposing its provenance, manual drop alone gives no replacement',()=>{
  const {g,p,ally,command,kill,losses}=scenario();
  command({buy:'rifle'});Object.assign(p,{x:0,z:0});Object.assign(ally,{x:0,z:0});
  command({drop:true});
  const drop=g.effects.find(e=>e.kind==='drop');assert(drop);
  assert.deepEqual(Object.keys(drop.gun).sort(),['groundTime','id','mag','reserve']);
  command({interact:true},ally);assert.equal(ally.primary.id,'rifle');
  kill();kill(ally);assert.equal(losses(),undefined);assert.deepEqual(losses(ally),{id:'rifle',death:1});
});

test('grant, bound loan, free range purchase and actual Aegis return do not offer paid replacement',()=>{
  for(const kind of ['grant','loan','range','Aegis','empty']){
    const {p,command,kill,losses}=scenario(kind==='range'?'range':'private');
    if(kind==='grant')p.primary={id:'rifle',mag:24,reserve:96,groundTime:20};
    if(kind==='loan'){p.credits=600;p.loanEligible=true;command({loan:true});assert(p.primary.loan);}
    if(kind==='range'||kind==='Aegis'){command({buy:'rifle'});assert.equal(p.primary.id,'rifle');}
    if(kind==='Aegis')p.aegisUntil=1000;
    kill();if(kind==='Aegis'){
      assert(p.reforming);
      const denied=command({buy:'smg'});assert.equal(p.armoryReceipt.inputSeq,denied.seq);assert.equal(p.armoryReceipt.reason,'aegis');
    }
    assert.equal(losses(),undefined,kind);
  }
});

test('refund restores paid origin of the old gun or no origin at all, including same-item refund/rebuy',()=>{
  const cases=[['replaced-paid','smg'],['returned-only',undefined],['same-item','rifle']];
  for(const [kind,id] of cases){
    const {p,command,kill,losses}=scenario();
    if(kind==='replaced-paid')command({buy:'smg'});
    command({buy:'rifle'});command({refund:true});
    if(kind==='same-item')command({buy:'rifle'});
    kill();assert.deepEqual(losses(),id?{id,death:p.deaths}:undefined);
  }
});

test('queue failure and ordinary refusal both identify the submitted sequence without debiting credits',()=>{
  const {g,p,command,kill,settle}=scenario();p.credits=100;
  const bad=command({buy:'smg'});assert.equal(p.armoryReceipt.inputSeq,bad.seq);assert.match(p.armoryReceipt.message,/Insufficient/);
  kill();const paid=command({buy:'smg'});assert.equal(p.armoryReceipt.type,'queued');
  const malformed=command({buy:'invalid'});assert.equal(p.armoryReceipt.inputSeq,malformed.seq);
  assert.deepEqual(p.queuedBuy,['smg']);settle();
  assert.equal(p.armoryReceipt.inputSeq,paid.seq);assert.equal(p.armoryReceipt.type,'notice');
  assert.match(p.armoryReceipt.message,/Insufficient/);assert.equal(p.credits,100);assert.equal(p.primary,null);
  assert(!g.events.some(e=>e.type==='purchase'));
});

test('replacement while alive outside the fountain is a correlated refusal despite a sufficient balance',()=>{
  const {g,p,command}=scenario();
  Object.assign(p,{x:0,z:0});
  const balance=p.credits,input=command({buy:'rifle'});
  assert.equal(p.armoryReceipt.inputSeq,input.seq);assert.equal(p.armoryReceipt.type,'notice');
  assert.match(p.armoryReceipt.message,/Return to your fountain/);
  assert.equal(p.credits,balance);assert.equal(p.primary,null);
  assert(!g.events.some(e=>e.type==='purchase'&&e.actor===p.id));
});

test('new human taking a bot retains its pending equipment but never inherits its input attribution',()=>{
  const {g,p,command,kill,settle}=scenario();kill();const sent=command({buy:'smg',loanChoice:{death:1,request:true}});
  p.bot=true;seatPlayer(g,{playerId:p.id,ack:-1},true);
  assert.equal(p.armoryReceipt.inputSeq,undefined);assert.equal(p.loanElection.inputSeq,undefined);settle();
  assert.equal(p.armoryReceipt.type,'purchase');assert.equal(p.armoryReceipt.inputSeq,undefined);
  assert.equal(p.primary.id,'smg');assert.equal(p.loanElection.status,'ineligible');assert(sent.seq>0);
});
