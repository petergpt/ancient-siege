import test from 'node:test';
import assert from 'node:assert/strict';
import {awardBatchText,createAwardBatch} from '../client/award-batch.js';
import {createAwardFeedback} from '../client/award-feedback.js';
import {earnedLines,mountRewardReadout} from '../client/owner-reward-readout.js';
import {playOwnerAwardSound} from '../client/owner-award-sound.js';

const player='p0';
const creep=(id,at,unit='melee',delta=30)=>({creditId:id,at,kind:'creep',unit,unitId:'c'+id,delta,teamAward:30});
const frame=(tick,receipts,credits=500,events=[])=>({matchId:'fixture',phase:'live',observerId:player,tick,time:tick/64,events,
  players:[{id:player,hp:100,deaths:0,credits,engagementReceipts:receipts},{id:'p9',name:'Pack'}]});

test('observed personal finishes have their own signed total alongside a nearby payment',()=>{
  const feedback=createAwardFeedback(), batch=createAwardBatch(), at=101/64;
  feedback.sample(frame(100,[]),player,true);
  const rows=[{...creep(12,at),finisher:player},{...creep(13,at,'ranged'),finisher:player},
    {...creep(14,at,'melee',15),finisher:'p2'}];
  const accepted=feedback.sample(frame(101,rows),player,true);
  batch.add(accepted);
  batch.add(accepted);
  const payment=batch.present();
  assert.deepEqual(earnedLines(payment.groups,'en'),[
    {kind:'finish',count:2,label:'Your 2 finishes',amount:60},
    {kind:'share',label:'Nearby share',amount:15}
  ]);
  batch.add(feedback.sample(frame(102,rows),player,true));
  assert.equal(batch.present(),null);
});

test('anonymous lane income describes the accepted amount without guessing who finished the unit',()=>{
  const feedback=createAwardFeedback(),batch=createAwardBatch(),at=101/64;
  feedback.sample(frame(100,[]),player,true);
  const rows=[{kind:'lane',at,delta:22,creditId:1},{...creep(2,at,'ranged',1),finisher:'p2'},
    {kind:'operator',role:'kill',target:'p9',creditId:3,at,delta:120}];
  batch.add(feedback.sample(frame(101,rows),player,true));
  assert.deepEqual(earnedLines(batch.present().groups,'es'),[
    {kind:'finish',count:1,label:'Tu remate',amount:120},
    {kind:'share',label:'Ingreso de línea',amount:23}
  ]);
});

test('two finish paints share one visible total until expiry or reset, and report only the current grant',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  const rows=new Map();
  const doc={
    createElement:()=>({dataset:{},setAttribute(name,value){this[name]=value;},
      prepend(child){this.children.unshift(child);},append(...children){this.children=children;},
      remove(){rows.delete(this.dataset.earning);}}),
    createTextNode:text=>({textContent:text}),
  };
  const add=row=>rows.set(row.dataset.earning,row);
  const readout=mountRewardReadout({ownerDocument:doc,prepend:add,append:add});
  const pay=(role,delta,count=1,awards=[])=>readout.present({language:'es',awards,groups:[{kind:'creep',role,delta,count}]});
  const shown=kind=>rows.get(kind)?.children.map(n=>n.textContent).join('');

  assert.equal(pay('finish',30,1,[{id:31,kind:'creep',role:'finish',unit:'melee',delta:30}]),30);
  const coin=rows.get('finish').children[0];
  assert.equal(coin.className,'owner-finish-coin');
  assert.equal(coin['aria-hidden'],'true');
  readout.witnessed(909);
  assert.equal(shown('finish'),'Tu remate +30 CR');
  assert.equal(rows.get('finish').dataset.witnessed,undefined);
  readout.witnessed(31);
  assert.equal(shown('finish'),'Cayó el súbdito cuerpo a cuerpo +30 CR');
  assert.equal(rows.get('finish').dataset.witnessed,'true');
  now+=164.5;
  assert.equal(pay('finish',50),50);
  assert.equal(shown('finish'),'Tus 2 remates +80 CR');
  assert.equal(rows.get('finish').children[0],coin);
  assert.equal(rows.size,1);
  now+=4000;
  assert.equal(pay('share',15),15);
  assert.equal(shown('share'),'Reparto cercano +15 CR');
  assert.ok(rows.get('share').children.every(child=>child.className!=='owner-finish-coin'));
  assert.equal(shown('finish'),'Tus 2 remates +80 CR');
  // Simulate the wall clock advancing to the deadline before the timeout is serviced.
  now+=200;
  assert.equal(pay('finish',60,2),60);
  assert.equal(shown('finish'),'Tus 2 remates +60 CR');
  assert.equal(rows.get('finish').dataset.witnessed,undefined);
  assert.equal(shown('share'),'Reparto cercano +15 CR');
  readout.clear();
  assert.equal(rows.size,0);
  assert.equal(pay('finish',50),50);
  assert.equal(shown('finish'),'Tu remate +50 CR');
  t.mock.timers.tick(4199);
  assert.equal(rows.size,1);
  t.mock.timers.tick(1);
  assert.equal(rows.size,0);
});
test('four accepted rows in two packets before one paint give one coin, one sound call, and four distinct identities',()=>{
  const feedback=createAwardFeedback(),batch=createAwardBatch(),at=101/64,later=102/64;
  const rows=[creep(31,at),creep(33,at,'ranged'),creep(35,later),creep(37,later)];
  feedback.sample(frame(100,[]),player,true);
  const first=feedback.sample(frame(101,rows.slice(0,2)),player,true);
  batch.add(first);batch.add(first);
  batch.add(feedback.sample(frame(102,rows),player,true));
  const pictures=[],sounds=[];
  const group=batch.present(g=>pictures.push(g),g=>sounds.push(g));
  assert.deepEqual(group.awards.map(a=>a.id),[31,33,35,37]);
  assert.deepEqual(group.groups,[{kind:'creep',role:'share',unit:'melee',count:3,delta:90},
    {kind:'creep',role:'share',unit:'ranged',count:1,delta:30}]);
  assert.deepEqual(awardBatchText(group,null),{headline:'Shared · 3× Melee creep / Shared · Ranged creep',amount:'+120 CR'});
  assert.equal(group.count,4);assert.equal(group.delta,120);
  assert.equal(pictures.length,1);assert.equal(sounds.length,1);assert.equal(pictures[0],sounds[0]);
  batch.add(first);assert.equal(batch.present(g=>pictures.push(g),g=>sounds.push(g)),null);
  assert.equal(pictures.length,1);assert.equal(sounds.length,1);
});
test('a simultaneous shop debit cannot erase an earned credit and partial cap displays exactly what posted',()=>{
  const feedback=createAwardFeedback(),batch=createAwardBatch(),at=65/64;
  feedback.sample(frame(64,[],5999),player,true);
  const receipts=[creep(9,at,'siege',1),creep(undefined,at,'melee',0)];
  const events=[{id:9,t:at,type:'credits',actor:player,reason:'Lane bounty',delta:1,balance:6000},
    {id:10,t:at,type:'credits',actor:player,reason:'purchase',delta:-2400,balance:3600}];
  batch.add(feedback.sample(frame(65,receipts,3600,events),player,true));
  const pictures=[],group=batch.present(p=>pictures.push(p));
  assert.equal(group.count,1);assert.equal(group.delta,1);assert.equal(pictures.length,1);
  assert.deepEqual(awardBatchText(group,null,'es'),{headline:'Recompensa compartida · Súbdito de asedio',amount:'+1 CR'});
  batch.add(feedback.sample(frame(66,[creep(13,66/64,'melee',0)],6000),player,true));
  assert.equal(batch.present(assert.fail,assert.fail),null);
});
test('batch clear consumes pending IDs, while a new match may reuse IDs; mixed roles remain attributable',()=>{
  const feedback=createAwardFeedback(),batch=createAwardBatch(),at=65/64;
  const rows=[{at,creditId:9,kind:'operator',role:'credit',target:'p9',finisher:'tower',delta:120},creep(10,at,'ranged')];
  feedback.sample(frame(64,[]),player,true);
  const s=frame(65,rows),awards=feedback.sample(s,player,true);
  batch.add(awards);batch.clear();batch.add(awards);assert.equal(batch.present(assert.fail,assert.fail),null);
  batch.reset();batch.add(awards);
  const mix=batch.present();
  assert.equal(mix.delta,150);assert.equal(mix.count,2);
  assert.equal(awardBatchText(mix,s).headline,'Elimination credit · Pack / Shared · Ranged creep');
});

test('one personal batch answers once, even with two finishes and a share; a quiet share never answers',()=>{
  const pay=(awards,delta,reduced=false)=>{
    const sounds=[];
    playOwnerAwardSound({kind:'award',delta,awards},{
      out:{},reduced,pitched:(...args)=>sounds.push({start:args[6],kind:'tone'}),
      hiss:(...args)=>sounds.push({start:args[5],kind:'noise'})
    });
    return sounds;
  };
  const finish={kind:'creep',role:'finish'}, share={kind:'creep',role:'share'};
  assert.equal(pay([finish,finish,share],95).filter(n=>n.start>0).length,1);
  assert.equal(pay([finish],30,true).filter(n=>n.start>0).length,1);
  assert.equal(pay([share],15).filter(n=>n.start>0).length,0);
  assert.deepEqual(pay([finish],0),[]);
});
