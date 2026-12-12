import test from 'node:test';
import assert from 'node:assert/strict';
import {createAudio} from '../client/audio.js';
import {createCueCaptions} from '../client/cue-captions.js';
import {createRiverStride,waterDepth} from '../client/river-audio.js';
import {BUILDINGS,LANDMARKS,heightAt} from '../game/map.js';

const walker=z=>({id:'p0',team:0,deaths:0,x:-z,z,y:heightAt(-z,z),yaw:0,hp:100,grounded:true,speed:2.2});
const eye=p=>({...p,y:p.y+1.62});
const row=BUILDINGS.find(b=>b.id==='tower-1-mid-1');
const tower={...row,kind:'structure',y:heightAt(row.x,row.z),hp:100,shieldOpen:true};
const edge={id:55,t:10.1,type:'shield',open:true,entity:tower.id,x:tower.x,z:tower.z,team:1};

function mixed(t){
  const prior=globalThis.window;
  globalThis.window=new EventTarget();
  t.after(()=>{if(prior)globalThis.window=prior;else delete globalThis.window;});
  const heard=[];
  window.addEventListener('siege:caption',e=>heard.push(e.detail));
  const mix=createAudio();
  mix.set({captions:true,muted:true});
  function update(p,time,towers=[tower],owner=p.id,generation=1){
    mix.update(eye(p),0,time,true,towers,[],[p],p.id,'match',owner,generation);
  }
  const send=(e,p,owner=p.id)=>mix.event(e,p,()=>null,'match',owner);
  return {heard,update,send,mix};
}

test('walking through the surveyed mid ford alternates contacts by distance and stays quiet when stationary',()=>{
  const s=createRiverStride(),contacts=[];
  for(let i=0;i<=46;i++){
    const event=s.advance(walker(5.5-.14*i),i/10);
    if(event)contacts.push(event);
  }
  assert.equal(contacts[0].type,'river-enter');
  assert.equal(contacts.at(-1).type,'river-exit');
  assert(contacts.filter(c=>c.type==='wade').length>=3);
  for(let i=1;i<contacts.length;i++)assert.notEqual(contacts[i].side,contacts[i-1].side);
  s.reset();
  for(let i=0;i<50;i++)assert.equal(s.advance(walker(2),i/10),undefined);
  assert(waterDepth(walker(2))>waterDepth(walker(4)));
  for(const p of LANDMARKS.filter(p=>p.kind==='pit'||p.kind==='chasm'))assert.equal(waterDepth(p),0);
  assert.equal(waterDepth({x:NaN,z:0}),0);
});

test('running has no extra distance-driven beats and cuts, jumps and returns never manufacture a crossing',()=>{
  const s=createRiverStride();
  for(let i=0;i<10;i++)assert.equal(s.advance({...walker(3.9-.32*i),speed:4.8},i/10),undefined);
  assert.equal(s.advance(walker(6),1),undefined);
  assert.equal(s.advance(walker(4),2),undefined);
  assert.equal(s.advance({...walker(4.2),grounded:false},2.1),undefined);
  assert.equal(s.advance(walker(4.6),2.2),undefined);
  assert.equal(s.advance({...walker(4),deaths:1},2.4),undefined);
  assert.equal(s.advance(walker(6),1),undefined);
});

test('a running step close to shore keeps the exit cue without a duplicate foot plant or rapid chatter',()=>{
  const stride=createRiverStride();
  stride.advance(walker(4.2),1);
  stride.foot(1.05);
  const crossing=stride.advance(walker(4.6),1.15);
  assert.equal(crossing.type,'river-exit');
  assert.equal(crossing.light,true);
  assert.equal(stride.advance(walker(4.2),1.3),undefined);
});

test('captions describe the owner crossing only, and hidden footsteps keep their coarse bearing without terrain',t=>{
  const {update,send,heard}=mixed(t);
  for(let i=0;i<46;i++)update(walker(5.5-.14*i),10+i/10);
  assert.deepEqual(heard.map(e=>e.soundType),['river-enter','river-exit']);
  for(let i=0;i<46;i++)update(walker(5.5-.14*i),15+i/10,[],'p1');
  assert.equal(heard.length,2);
  const me=walker(2);
  update(me,20);update(me,20.1);
  const step={type:'step',id:72,tick:5,t:20.1,x:-5,z:2,y:heightAt(-5,2)};
  send({...step,occluded:true},me);
  assert.equal(heard.at(-1).text,'Footsteps');
  assert.equal(heard.at(-1).direction,'left');
  send({...step,actor:'p7',id:73},me);
  assert.equal(heard.at(-1).spanishText,'Pasos en el agua');
  for(const key of ['actor','x','team','entity'])assert(!Object.hasOwn(heard.at(-1),key));
  send({...step,actor:'p7',z:undefined},me);
  assert.equal(heard.length,4);
});

test('only a fresh scoped transition matching a living nearby tower can announce a vulnerability',t=>{
  const {heard,send,update}=mixed(t),p=walker(0);
  update(p,10);
  send({...edge,t:10},p);
  update(p,10.1);
  for(const patch of [{id:null},{t:9},{t:11},{team:0},{z:NaN},{x:edge.x+3},{open:false},{occluded:true},{entity:'unknown'}])
    send({...edge,...patch},p);
  update(p,10.1,[{...tower,hp:0}]);send(edge,p);
  update(p,10.1,[]);send(edge,p);
  update(p,10.1);send(edge,p,'p2');
  assert.equal(heard.length,0);
  send(edge,p);send(edge,p);
  assert.deepEqual(heard.map(c=>c.soundType),['tower-open']);
  assert.equal(heard[0].spanishText,'Torre enemiga vulnerable');
  const far=walker(20);
  update(far,10.5);update(far,10.9);send({...edge,t:10.9,id:63},far);
  assert.equal(heard.length,1);
  const ally={...p,id:'p5',team:1};
  update(ally,11);update(ally,11.1);send({...edge,t:11.1,id:64},ally);
  assert.equal(heard.at(-1).soundType,'tower-threat');
  update(ally,11.5);update(ally,11.9,[{...tower,shieldOpen:false}]);
  send({...edge,t:11.9,id:65,open:false},ally);
  assert.equal(heard.at(-1).soundType,'tower-closed');
  update(ally,12,[tower],ally.id,null);
  send({...edge,t:12,id:66},ally);
  assert.equal(heard.length,3);
});

test('a tower message holds through ambient chatter, yields to footsteps, and is translated in place',()=>{
  const elements=new Map(),panel=createCueCaptions({style:{},classList:{toggle(){}},querySelector(id){
    elements.set(id,{hidden:true});return elements.get(id);
  }});
  panel.configure({captions:true,captionScale:1});
  const row=elements.get('#ordinary-caption');
  panel.receive({soundType:'tower-threat',text:'Our tower exposed',spanishText:'Nuestra torre vulnerable',direction:'left'},50);
  panel.receive({soundType:'creep_shot',category:'creep',text:'Wave bolt'},80);
  panel.receive({soundType:'river-enter',category:'movement',text:'Entering water'},120);
  assert.equal(row.textContent,'left · Our tower exposed');
  panel.configure({captions:true,captionScale:1,subtitleLanguage:'es'});
  assert.equal(row.textContent,'izquierda · Nuestra torre vulnerable');
  panel.receive({soundType:'water-step',category:'movement',text:'Splashing footsteps',spanishText:'Pasos en el agua'},340);
  assert.equal(row.textContent,'Pasos en el agua');
  panel.expire(1690);
  assert(row.hidden);
});
