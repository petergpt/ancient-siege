import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compileFunction} from 'node:vm';
import * as sim from '../game/core.js';
import {delayedObserverView} from './observer-harness.js';
import {readInput} from '../server/protocol.js';
import {offerTalent} from '../client/hero-talents.js';
import {armoryConfirmation} from '../client/armory-confirmation.js';
import {fountainLoanFeedback,livingFountain} from '../client/fountain-shop.js';

const dt=1/64;
const self=(state,id='p0')=>state.players.find(p=>p.id===id);
function atCounter(initial=1070) {
  const g=sim.createGame({mode:'private',seed:4358}),p=g.players[0];
  g.phase='live';g.time=50.96875;g.combatPulse=1;g.nextWave=Infinity;
  for(const body of g.players)body.bot=false;
  p.credits=initial;p.protectionUntil=-1;g.damage(p,100,g.players[5],'rifle');
  while(!p.hp)sim.stepGame(g);
  assert.equal(g.time,59.96875);
  assert.equal(p.loanEligible,initial<1250);
  const view=(id=p.id)=>({...structuredClone(sim.snapshot(g,id)),matchId:'loan-fixture'});
  function send(seq,cmd) {
    const input=readInput({seq,...cmd});
    assert(input&&sim.setInput(g,p.id,input));
    sim.stepGame(g);return input;
  }
  return {g,p,view,send};
}
function fundedAt(ageTicks=0) {
  const f=atCounter();
  for(let i=0;i<=ageTicks;i++)sim.stepGame(f.g);
  const input=f.send(1,{loan:true});
  assert.equal(f.g.time,60+ageTicks*dt);
  return {...f,input};
}
const claimFor=(s,p,seq=1)=>({match:s.matchId,owner:p.id,death:p.deaths,seq});

test('a formerly legal fountain claim gets one private funded receipt at the actual crossing and through the last eligible 64 Hz tick',()=>{
  for(const off of [0,1,19,20]){
    const {g,p,view,send,input}=fundedAt(off),s=view(),receipt=self(s).armoryReceipt;
    assert.equal(p.credits,1270);assert.equal(p.primary,null);
    const pulse=s.events.find(e=>e.type==='credits'&&e.actor===p.id&&e.reason==='income pulse'&&e.t===60);
    assert.equal(pulse.delta,200);assert.equal(pulse.balance,1270);
    if(off<=19){
      assert.equal(receipt.type,'notice');assert.equal(receipt.reason,'funded');
      assert.equal(receipt.action,'fountain-loan');assert.equal(receipt.inputSeq,input.seq);
      assert.equal(receipt.at,g.time);
    }else assert.equal(receipt,undefined);
    assert.equal(sim.setInput(g,p.id,input),false,'duplicate wire sequence');
    sim.stepGame(g);send(2,{loan:true});
    assert.deepEqual(self(view()).armoryReceipt,receipt,'a fresh repeat does not mint a second decision');
    assert.equal(p.primary,null);assert.equal(p.credits,1270);
    assert(!g.events.some(e=>e.action==='fountain-loan'||e.type==='loan'&&e.actor===p.id));
  }
});

test('the continuous freshness guard includes 300 ms exactly and rejects an older crossing',()=>{
  for(const [age,eligible] of [[.3,true],[.300001,false]]){
    const {g,p,send}=atCounter();
    sim.stepGame(g);sim.stepGame(g);
    // Production runs at 64 Hz. Place only the test clock between the two
    // native tick neighbors to exercise the exact endpoint of the comparison.
    g.time=60+age-dt;
    send(1,{loan:true});
    assert.equal(p.armoryReceipt?.reason==='funded',eligible);
    assert.equal(p.credits,1270);assert.equal(p.primary,null);
  }
});

test('a pre-crossing claim grants the bound SMG without spending, and a later paid fallback still needs one explicit order',()=>{
  const e=atCounter();e.send(1,{loan:true});
  assert.equal(e.g.time,60-dt);assert.equal(e.p.primary.id,'smg');assert.equal(e.p.primary.loan,true);
  assert.equal(e.p.credits,1070);assert.equal(e.p.loanElection.status,'granted');
  sim.stepGame(e.g);e.send(2,{loan:true});
  assert.equal(e.p.credits,1270);assert.equal(e.p.armoryReceipt,undefined);
  assert.equal(e.g.events.filter(v=>v.type==='loan'&&v.actor===e.p.id).length,1);

  const f=fundedAt(),first=f.p.armoryReceipt;
  const order={kind:'basket',items:['smg'],seq:2,ownerId:'p0',revision:0,death:f.p.deaths,matchId:'loan-fixture'};
  const deadLoanOrder={...order,kind:'loan',seq:1};
  assert.equal(armoryConfirmation(deadLoanOrder,f.view(),f.p),null);
  assert.equal(armoryConfirmation(order,f.view(),f.p),null);
  const paid=f.send(2,{buy:['smg']});
  assert.equal(sim.setInput(f.g,f.p.id,paid),false);sim.stepGame(f.g);
  assert.equal(f.p.credits,20);assert.equal(f.p.primary.id,'smg');assert(!f.p.primary.loan);
  assert.equal(f.p.armoryReceipt.inputSeq,2);assert.equal(f.p.armoryReceipt.cost,1250);
  assert.equal(f.p.armoryReceipt.revision,first.revision+1);
  assert.equal(armoryConfirmation(order,f.view(),f.p).accepted,true);
  assert.equal(f.g.events.filter(v=>v.type==='purchase'&&v.actor===f.p.id).length,1);
});

test('absence of a fresh formerly eligible offer never produces a funded explanation',()=>{
  for(const condition of ['already funded','field','acquired primary','down','offer not eligible']){
    const f=atCounter(condition==='already funded'?1250:1070);
    if(condition==='field')Object.assign(f.p,{x:0,z:0});
    if(condition==='acquired primary')f.p.primary={id:'rifle',mag:24,reserve:96};
    if(condition==='down'){f.p.protectionUntil=-1;f.g.damage(f.p,100,f.g.players[5],'rifle');}
    if(condition==='offer not eligible')f.p.loanEligible=false;
    sim.stepGame(f.g);f.send(1,{loan:true});
    assert.equal(f.p.armoryReceipt?.action,undefined,condition);
    assert.equal(f.g.events.filter(e=>e.type==='loan'&&e.actor===f.p.id).length,0);
  }
});

test('the funded decision stays absent from all peer rows, public events and the production delayed-observer projection',()=>{
  const {g,p,view}=fundedAt(),frame=sim.snapshotFrame(g);
  assert.equal(self(view()).armoryReceipt.reason,'funded');
  for(const peer of g.players.filter(q=>q!==p)){
    const s=view(peer.id);
    assert.equal(self(s).armoryReceipt,undefined);
    assert.equal(self(s)._loanFundedAt,undefined);
    assert(!s.events.some(e=>e.action==='fountain-loan'||e.reason==='funded'));
  }
  const observer=delayedObserverView(g,frame);
  assert.equal(self(observer).armoryReceipt,undefined);
  assert.equal(self(observer)._loanFundedAt,undefined);
  for(const events of [g.events,frame.recent,observer.events])
    assert(!events.some(e=>e.action==='fountain-loan'||e.reason==='funded'));
});

test('only a current real receiver decision for the locally sent claim can describe the current wallet, in either language',()=>{
  const f=fundedAt(),s=f.view(),p=self(s),claim=claimFor(s,p);
  const text=(state=s,owner=p,local=claim,language='en')=>fountainLoanFeedback(state,owner,local,language);
  assert.equal(text(),'Loan requires under 1,250 CR. You have 1,270 CR.');
  assert.equal(text(s,p,claim,'es'),'El préstamo exige menos de 1.250 CR. Tienes 1.270 CR.');
  assert.equal(text({...s,time:s.time+4-dt}),text());assert.equal(text({...s,time:s.time+4}),'');
  assert.equal(text({...s,time:s.time-dt}),'');
  for(const patch of [{match:'other'},{owner:'p1'},{death:p.deaths+1},{seq:2}])
    assert.equal(text(s,p,{...claim,...patch}),'');
  for(const patch of [{observerId:'p1'},{matchId:'next-match'},{phase:'ended'},{paused:true},{waitingFor:1},{mode:'range'}])
    assert.equal(text({...s,...patch}),'');
  for(const patch of [{hp:0},{connected:false},{x:0,z:0},{credits:1249},{primary:{id:'smg'}},{armoryReceipt:undefined}])
    assert.equal(text(s,{...p,...patch}),'');
  for(const patch of [{reason:'primary'},{action:'armory'},{type:'purchase'},{inputSeq:2},
    {at:Infinity},{at:NaN},{at:String(s.time)}])
    assert.equal(text(s,{...p,armoryReceipt:{...p.armoryReceipt,...patch}}),'',JSON.stringify(patch));
  for(const seq of [undefined,0,-1,1.5])
    assert.equal(text(s,{...p,armoryReceipt:{...p.armoryReceipt,inputSeq:seq}},{...claim,seq}),'');
  assert.equal(text(s,p,null),'','reconnected or unopened shop has no local claim');
});

test('submitting a different shop order clears the old loan explanation even if the new send fails',()=>{
  const ui=readFileSync(new URL('../client/ui.js',import.meta.url),'utf8');
  const start=ui.indexOf('function sendOrder(kind, items)'),end=ui.indexOf('function submitOrder(items)',start);
  assert(start>=0&&end>start);
  // Exercise the production shop handler, including its unsuccessful send
  // path, without opening a room or scheduling an actual order timer.
  const submit=compileFunction(ui.slice(start,end)+
    '\nconst sent=sendOrder("basket",["smg"]);return {sent,fountainClaim,pendingBuy,lastBuy};',
    ['me','state','panel','pendingBuy','fountainClaim','lastBuy','action','refreshBuy','message','document',
      'setTimeout','ORDER_TIMEOUT_MS','livingFountain','fountainStatus','counterNotice','settings']);
  const f=fundedAt(),s=f.view(),p=self(s),claim=claimFor(s,p);
  for(const seq of [2,null]){
    const result=submit(p,s,'buy',false,claim,'',()=>seq,()=>{},()=>{},{activeElement:null},()=>0,3500,
      livingFountain,{edit(){},problem(){}},msg=>msg,{subtitleLanguage:'en'});
    assert.equal(result.fountainClaim,null);
    assert.equal(result.sent,seq);
    if(seq)assert.equal(result.pendingBuy.seq,seq);
    else assert.match(result.lastBuy,/could not be sent/);
  }
});

test('switching directly from the armory to map or chat and back cannot redisplay the previous visit’s funded notice',()=>{
  const ui=readFileSync(new URL('../client/ui.js',import.meta.url),'utf8');
  const start=ui.indexOf('const openPanel = '),end=ui.indexOf('function teamTable(',start);
  assert(start>=0&&end>start);
  const switchBack=compileFunction(ui.slice(start,end)+
    '\nconst pauseParents=[];let bindingsFromSettings;openPanel(next);openPanel("buy");return {panel,fountainClaim};',
    ['next','panel','fountainClaim','isPlaying','pendingBuy','focusBack','document','setReinforcementResume',
      'opening','callbacks','bindTarget','basket','id','drawPanel','clearOwnerReadouts','buyback','state','me','offerTalent']);
  const f=fundedAt(),s=f.view(),p=self(s),claim=claimFor(s,p);
  assert(fountainLoanFeedback(s,p,claim,'en'));
  const modal={querySelector:()=>null};
  for(const next of ['map','comms']){
    const transitions=[];
    const opening={place(panel){transitions.push(panel);}};
    const clearOwnerReadouts=()=>transitions.push('clear');
    const buyback={dismiss(){transitions.push('dismiss');}};
    const back=switchBack(next,'buy',claim,true,false,null,{},()=>{},opening,{},'',[],()=>modal,()=>{},clearOwnerReadouts,buyback,s,p,offerTalent);
    assert.deepEqual(transitions,['dismiss','clear',next,'dismiss','clear','buy']);
    assert.equal(back.panel,'buy');assert.equal(back.fountainClaim,null);
    assert.equal(fountainLoanFeedback(s,p,back.fountainClaim,'en'),'');
  }
});
