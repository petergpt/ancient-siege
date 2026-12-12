import test from 'node:test';
import assert from 'node:assert/strict';
import {createAudio} from '../client/audio.js';
import {RADIO_CUES as english} from '../client/radio-cues.js';
import {RADIO_CUES as spanish} from '../client/radio-cues-es.js';

function testAudio(t) {
  const events=[],tones=[],spoken=[],receipts=new Map();
  let audioTime=0;
  const setGlobal=(key,value)=>{
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key];});
  };
  const param=()=>({value:0,setValueAtTime(v){this.from=v;},exponentialRampToValueAtTime(v){this.to=v;},
    setTargetAtTime(){},linearRampToValueAtTime(){},cancelScheduledValues(){}});
  const node=()=>({connect(){},disconnect(){}});
  class Context {
    state='running';sampleRate=100;destination=node();
    get currentTime(){return audioTime;}
    createGain(){return {...node(),gain:param()};}
    createStereoPanner(){return {...node(),pan:param()};}
    createDynamicsCompressor(){return {...node(),threshold:param(),ratio:param()};}
    createBiquadFilter(){return {...node(),frequency:param(),Q:param(),gain:param()};}
    createBuffer(){return {getChannelData:()=>new Float32Array(200)};}
    createBufferSource(){return {...node(),start(...args){if(args.length===3)spoken.push({args,source:this});},stop(){this.interrupted=true;}};}
    createOscillator(){return {...node(),frequency:param(),start(){tones.push([this.frequency.from,this.frequency.to]);},stop(){}};}
    decodeAudioData(){return Promise.resolve({duration:80});}
    close(){return Promise.resolve();}
  }
  setGlobal('AudioContext',Context);
  setGlobal('window',new EventTarget());
  setGlobal('sessionStorage',{getItem:k=>receipts.get(k),setItem:(k,v)=>receipts.set(k,v)});
  setGlobal('fetch',async ()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)}));
  window.addEventListener('siege:caption',e=>events.push(e.detail));
  return {events,tones,spoken,at(seconds){audioTime=seconds;},create(options={}){
    const mixer=createAudio();mixer.set({voice:true,captions:true,mono:true,...options});mixer.unlock();t.after(()=>mixer.dispose());return mixer;
  }};
}

const next=()=>new Promise(resolve=>setImmediate(resolve));

test('promotion notes belong to a fresh living owner and never replay after a cut, mute or pause',t=>{
  const h=testAudio(t),a=h.create({voice:false,volume:1});
  const update=(time,at,level=2,{owner='p0',generation=1,hp=100}={})=>{
    const p={id:'p0',hp,x:-105,y:1,z:-100,yaw:0,matchXp:{level,promotedAt:at}};
    a.update(p,30,time,true,[],[],[p],p.id,'game',owner,generation);
  };
  update(10,9.9);
  update(10.1,10.1);
  update(10.1,10.1);
  update(10.2,10.1);
  assert.deepEqual(h.tones.map(n=>n[0]),[369.99,587.33]);
  update(11,10.9,3,{owner:'p1'});
  update(11.1,10.9,3);
  update(11.2,11.2,3,{generation:2});
  update(11.3,11.3,3,{hp:0,generation:2});
  update(11.4,11.3,3,{generation:2});
  update(12.2,11.5,3,{generation:2});
  update(10,10,3);
  a.set({muted:true});update(10.2,10.2,3);
  a.set({muted:false});update(10.3,10.2,3);
  assert.equal(h.tones.length,2);
  update(10.4,10.4,4);
  assert.deepEqual(h.tones.slice(2).map(n=>n[0]),[369.99,587.33,880]);
  update(10.5,10.5,5);
  assert.equal(h.tones.length,9);
  a.set({reducedMotion:true});update(10.6,10.6,5);
  assert.equal(h.tones.length,11);
});
const first={type:'planted',id:42,socket:'socket0',team:1,fuseEnd:63};
const second={...first,id:43,socket:'socket1',team:0};
const sockets=[{id:'socket0',fuseEnd:63},{id:'socket1',fuseEnd:63}];
const owner={id:'p2'},watched={id:'p3'};
const avoidLookup=()=>assert.fail('public site audio depends only on the disclosed socket');

test('opposing completed plants remain two intact site calls in mono, on mixed subtitle and voice languages',async t=>{
  const h=testAudio(t),a=h.create({subtitleLanguage:'es'});
  a.event(first,owner,avoidLookup,'same-room');a.event(second,owner,avoidLookup,'same-room');
  // This includes both a same-tick routine call and the live snapshot echo.
  assert.equal(await a.announce('Structure down'),false);
  a.liveFuses(sockets,28,'same-room',owner.id);await next();
  assert.deepEqual(h.events.map(r=>[r.site,r.text]),[
    ['socket0',spanish['Radiant Ancient armed'].line],['socket1',spanish['Dire Ancient armed'].line]]);
  assert.deepEqual(h.tones,[[555,698],[698,831],[370,294],[294,247],[910,810],[680,590]]);
  assert.deepEqual(h.spoken.map(v=>v.args[1]),[english['Radiant Ancient armed'].start]);
  assert(!h.spoken[0].source.interrupted);
  h.spoken[0].source.onended();await next();
  assert.deepEqual(h.spoken.map(v=>v.args.slice(1)),['Radiant Ancient armed','Dire Ancient armed'].map(k=>[english[k].start,english[k].duration]));
  assert(!h.spoken[1].source.interrupted);
  a.liveFuses(sockets,28.05,'same-room',owner.id);a.liveFuses(sockets,29,'same-room',owner.id);
  a.liveFuses([{id:'socket0',fuseEnd:null},{id:'socket1',fuseEnd:63}],58.1,'same-room',owner.id);
  assert.deepEqual(h.tones.slice(6),[[910,810],[680,590],[830,715]]);
});

test('a reload restores the second queued site exactly once, including an allied spectating POV',async t=>{
  const h=testAudio(t),a=h.create({captions:false,radioLanguage:'es'});
  a.event(first,watched,avoidLookup,'room',owner.id);a.event(second,watched,avoidLookup,'room',owner.id);
  await next();assert.equal(h.spoken[0].args[1],spanish['Radiant Ancient armed'].start);
  a.clearSiteMix();
  const reloaded=h.create({captions:false,radioLanguage:'es'});
  reloaded.liveFuses(sockets,28.1,'room',owner.id);await next();
  assert.deepEqual(h.spoken.map(s=>s.args[1]),['Radiant Ancient armed','Dire Ancient armed'].map(k=>spanish[k].start));
  assert.equal(h.events.length,0);
  h.spoken[1].source.onended();await next();
  const again=h.create({captions:false,radioLanguage:'es'});
  again.event(second,owner,avoidLookup,'room');again.liveFuses(sockets,28.2,'room',owner.id);await next();
  assert.equal(h.spoken.length,2);
});

test('resolved sites replace their own caption, including a later replant, without revealing nearby incomplete channels',t=>{
  const h=testAudio(t),a=h.create({voice:false,volume:0});
  a.liveFuses(sockets,48,'late-room',owner.id);
  a.event({type:'defused',id:80,socket:'socket0'},owner,avoidLookup,'late-room');
  a.event({type:'detonation',id:82,socket:'socket1'},owner,avoidLookup,'late-room');
  a.event({...first,fuseEnd:109,id:95},owner,avoidLookup,'late-room');
  const lookup=()=>null;
  a.event({type:'plant_start',x:3,y:0,z:1,occluded:true},owner,lookup,'late-room');
  assert.deepEqual(h.events.map(x=>x.text),[english['Radiant Ancient armed'].line,english['Dire Ancient armed'].line,
    english['Radiant Ancient disarmed'].line,english['Dire Ancient detonated'].line,english['Radiant Ancient armed'].line,'Arming interface']);
  assert.equal(h.events.at(-1).site,undefined);assert.equal(h.spoken.length,0);
});

const chasm={side:'bottom',previewAt:900};
const priming='South Tormentor chasm priming';

for(const [language,pack] of [['en',english],['es',spanish]]){
  test(language+' replays an early-interrupted chasm call once after two Ancient calls finish',async t=>{
    const h=testAudio(t),m=h.create({radioLanguage:language,subtitleLanguage:language==='en'?'es':'en'});
    const sync=()=>m.syncChasm(chasm,'room',owner.id);
    sync();await next();h.at(.36);
    m.event(first,owner,avoidLookup,'room');m.event(second,owner,avoidLookup,'room');await next();
    assert(h.spoken[0].source.interrupted);
    sync();h.spoken[1].source.onended();await next();sync();
    assert.equal(h.spoken.length,3);
    h.spoken[2].source.onended();await next();sync();await next();
    assert.deepEqual(h.spoken.map(v=>v.args.slice(1)),[priming,'Radiant Ancient armed','Dire Ancient armed',priming]
      .map(key=>[pack[key].start,pack[key].duration]));
    const full=h.spoken[3];assert(!full.source.interrupted);full.source.onended();
    sync();await next();
    h.create({radioLanguage:language}).syncChasm(chasm,'room',owner.id);await next();
    assert.equal(h.spoken.length,4);
    assert.equal(h.events.filter(e=>e.soundType==='chasm_priming').length,1);
  });
  test(language+' keeps an already-spoken destination receipted on a late interruption',async t=>{
    const h=testAudio(t),m=h.create({radioLanguage:language});
    const cue=pack[priming];assert(cue.identifiesAt>0 && cue.identifiesAt<cue.duration);
    m.syncChasm(chasm,'room',owner.id);await next();h.at(cue.identifiesAt+.01);
    m.event(second,owner,avoidLookup,'room');await next();
    h.spoken[1].source.onended();m.syncChasm(chasm,'room',owner.id);await next();
    assert.equal(h.spoken.length,2);
  });
}

test('muted or expired interrupted previews cannot play stale chasm speech',async t=>{
  const h=testAudio(t),m=h.create();
  m.syncChasm(chasm,'room',owner.id);await next();h.at(.15);
  m.event(first,owner,avoidLookup,'room');await next();
  m.set({muted:true});m.syncChasm(chasm,'room',owner.id);await next();
  assert.equal(h.spoken.length,2);
  m.syncChasm(null);m.set({muted:false});
  h.spoken[1].source.onended();m.syncChasm(null);await next();
  assert.equal(h.spoken.length,2);
});

test('a reload after early Ancient preemption retains one pending chasm voice and its original caption',async t=>{
  const h=testAudio(t),m=h.create();
  m.syncChasm(chasm,'room',owner.id);await next();h.at(.3);
  m.event(first,owner,avoidLookup,'room');await next();m.clearSiteMix();
  const joined=h.create();
  joined.liveFuses([sockets[0]],28.4,'room',owner.id);joined.syncChasm(chasm,'room',owner.id);await next();
  assert.equal(h.spoken.at(-1).args[1],english[priming].start);
  assert.equal(h.spoken.length,3);assert.equal(h.events.filter(e=>e.soundType==='chasm_priming').length,1);
});

test('a named Aegis claim waits for the active Ancient, then uses selected speech and subtitle languages once',async t=>{
  const h=testAudio(t),m=h.create({radioLanguage:'es',subtitleLanguage:'en'});
  const who={id:'p5',team:1,callsign:'Rook'};
  const claim={type:'aegis_claimed',id:189,actor:'p5',team:1};
  m.event(second,owner,avoidLookup,'both');await next();
  const roster=id=>id===who.id?who:null;
  m.event(claim,owner,roster,'both');m.syncAegis(who.id);await next();
  const notice=h.events.filter(e=>e.soundType==='aegis_claimed');
  assert.deepEqual(notice.map(e=>[e.text,e.direction]),[['Rook of Dire holds the Aegis.','radio']]);
  assert.equal(h.spoken.length,1);
  h.spoken[0].source.onended();m.syncAegis(who.id);await next();
  assert.deepEqual(h.spoken[1].args.slice(1),[spanish['Dire Rook holds the Aegis'].start,spanish['Dire Rook holds the Aegis'].duration]);
  assert.equal(await m.announce('Structure down'),false);
  h.spoken[1].source.onended();m.event(claim,owner,roster,'both');m.syncAegis(who.id);await next();
  assert.equal(h.spoken.length,2);
  m.syncAegis(null);
});

test('both uniform sets on either side have exact public clips; voice and captions can be disabled independently',async t=>{
  const h=testAudio(t),m=h.create({radioLanguage:'en',subtitleLanguage:'es',voice:false});
  for(const team of [0,1]){
    const side=team?'Dire':'Radiant';
    for(const [i,callsign] of ['Finch','Lock','Pack','Patch','Cue','Rook','Latch','Mule','Stitch','Echo'].entries()){
      const key=side+' '+callsign+' holds the Aegis',holder={id:'p0',team,callsign};
      assert.equal(english[key].line,callsign+' of '+side+' holds the Aegis.');
      m.event({type:'aegis_claimed',actor:'p0',id:team*10+i,team},owner,()=>holder,'mixed');
      m.syncAegis('p0');assert.equal(h.events.at(-1).text,spanish[key].line);
    }
  }
  assert.equal(h.spoken.length,0);
  const mute=h.create({voice:true,captions:false,muted:true});
  mute.event({type:'aegis_claimed',actor:'p0',id:50,team:0},owner,()=>({callsign:'Finch'}),'m');
  mute.syncAegis('p0');await next();
  assert.equal(h.events.length,20);assert.equal(h.spoken.length,0);
});

test('chasm speech waits for a recently started exposed-Ancient warning',async t=>{
  const h=testAudio(t),m=h.create();
  assert(await m.announce('Dire Ancient exposed'));
  m.syncChasm(chasm,'room',owner.id);await next();
  assert.equal(h.spoken.length,1);assert(!h.spoken[0].source.interrupted);
  h.spoken[0].source.onended();
  await new Promise(r=>setTimeout(r,510));
  m.syncChasm(chasm,'room',owner.id);await next();
  assert.equal(h.spoken.at(-1).args[1],english[priming].start);
});

const lostEnemy={id:352627,type:'structure_destroyed',team:1,defender:0,tier:2,building:'tower',lane:'bottom'};
const lostAlly={...lostEnemy,id:355687,team:0,defender:1,lane:'mid'};
const p7state={matchId:'6060F1',phase:'live',players:[{id:'p7',team:1}],sockets:[{team:1,exposed:false}]};
for(const lang of ['en','es']){
  test(lang+' coalesces two same-submission losses into one prioritized motif plus both public captions',t=>{
    const h=testAudio(t),m=h.create({voice:false,subtitleLanguage:lang});
    m.baselineStructureEvents({...p7state,events:[]},'p7');
    m.structureLosses([lostEnemy,lostAlly],p7state,'p7');
    assert.equal(h.events.length,1);const label=h.events[0];assert.equal(label.radio,true);
    assert.match(label.text,lang==='es'?/enemiga.*Radiant.*inferior T2 \/ Torre aliada.*Dire.*central T2/:/Enemy.*Radiant bottom T2 \/ Allied.*Dire mid T2/);
    assert.equal(label.listeningEye,undefined);
    assert.deepEqual(h.tones.slice(-2).map(r=>r[1]),[523.25,392]);assert.equal(h.tones.length,4);
    m.structureLosses([lostEnemy,lostAlly],p7state,'p7');assert.equal(h.events.length,1);assert.equal(h.spoken.length,0);
  });
  test(lang+' genuine terminal site retains its own voice, motif and subtitle on same-frame routine loss',async t=>{
    const h=testAudio(t),m=h.create({radioLanguage:lang,subtitleLanguage:lang});
    const det={id:1153738,type:'detonation',socket:'socket0'};
    m.event(det,p7state.players[0],avoidLookup,'6060F1','p7');
    const tones=h.tones.slice();
    m.structureLosses([{...lostEnemy,building:'barracks',barracks:'ranged'}],p7state,'p7');
    await next();
    assert.deepEqual(h.tones,tones);
    const pack=lang==='en'?english:spanish;
    assert.equal(h.events.find(r=>r.site==='socket0').text,pack['Radiant Ancient detonated'].line);
    assert.deepEqual(h.spoken.map(s=>s.args[1]),[pack['Radiant Ancient detonated'].start]);
  });
  test(lang+' home loss uses one named warning and both original warning notes; voice off retains one label',async t=>{
    const h=testAudio(t),m=h.create({radioLanguage:lang,subtitleLanguage:lang,voice:false});
    const e={...lostAlly,id:1010709,tier:4};
    m.structureLosses([e],p7state,'p7');await next();
    assert.deepEqual(h.events.map(s=>s.text),[(lang==='en'?english:spanish)['Dire has one inner tower left'].line]);
    assert.deepEqual(h.tones,[[610,470],[445,325]]);assert.equal(h.spoken.length,0);
  });
}
test('master zero, muted and captions-off preserve independent structure presentation choices',t=>{
  for(const opts of [{volume:0},{muted:true},{captions:false}]){
    const h=testAudio(t),m=h.create(opts);m.structureLosses([lostAlly],p7state,'p7');
    assert.equal(h.events.length,opts.captions===false?0:1);
    assert.equal(h.tones.length,opts.captions===false?4:0);
  }
});

test('each match verdict resolves differently and respects master volume and mute',t=>{
  const h=testAudio(t),a=h.create();
  a.event({type:'result',id:99},owner,()=>null,'end');
  a.finishSound('exercise');a.finishSound('ended');
  a.set({muted:true});a.finishSound('victory');
  a.set({muted:false,volume:0});a.finishSound('defeat');
  assert.deepEqual(h.tones,[]);
  a.set({volume:.5});
  for(const [outcome,last] of [['victory',739.99],['defeat',146.83],['draw',293.66]]){
    a.finishSound(outcome);
    assert.equal(h.tones.length,9);
    assert.deepEqual(h.tones[0],[73.42,73.42]);
    assert.deepEqual(h.tones.at(-2),[last,last]);
    h.tones.length=0;
  }
});

test('a fresh private cry survives a long frame and stays silent across stale or reconnect receipts',t=>{
  const h=testAudio(t),m=h.create({voice:false,volume:.6});
  const p={id:'p0',hp:65,team:0,x:0,y:1,z:0,yaw:0,deaths:1};
  const hear=(time,generation)=>m.update(p,99,time,true,[],[],[p],p.id,'room',p.id,generation);
  const cast=(id,time)=>m.event({type:'battle_cry',actor:p.id,kind:'rush',id,t:time},p,()=>null,'room',p.id);
  const horns=()=>h.tones.filter(([from,to])=>from===175&&to===196).length;
  hear(3,1);hear(4,1);
  cast(10,3.3);
  assert.equal(horns(),0);
  cast(11,3.96);cast(11,3.96);
  assert.equal(horns(),1);
  hear(4.1,2);cast(12,4.09);
  assert.equal(horns(),1);
  hear(4.2,2);cast(13,4.18);
  assert.equal(horns(),2);
});
