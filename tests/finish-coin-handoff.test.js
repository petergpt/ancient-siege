import test from 'node:test';
import assert from 'node:assert/strict';
import {clearFinishPixel,finishCoinHandoff} from '../client/finish-coin-handoff.js';

const width=720, height=450, creditId=241226;
const proof={creditId, x:375/width, y:216/height, width, height};
const award={id:creditId, kind:'creep', role:'finish', unit:'melee', unitId:'test-melee', delta:30};

function setup(t) {
  t.mock.timers.enable({apis:['setTimeout']});
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  const overlays=[], moving=[];
  const win={innerWidth:width, innerHeight:height, matchMedia:()=>({matches:false})};
  const canvas={getBoundingClientRect:()=>({left:0,top:0,width,height}),after:el=>moving.push(el)};
  const doc={
    defaultView:win, hasFocus:()=>true, querySelectorAll:()=>overlays,
    getElementById:id=>id==='game'?canvas:null,
    createElement:()=>({style:{},setAttribute(k,v){this[k]=v;},remove(){this.removed=true;},
      animate(frames,options){this.frames=frames;this.duration=options.duration;return {cancel:()=>{this.cancelled=true;}};}})
  };
  const hud={dataset:{perspective:'self'}};
  const coin={dataset:{},checkVisibility:()=>true,
    getBoundingClientRect:()=>({left:630,top:399,width:30,height:30})};
  const picture=finishCoinHandoff({ownerDocument:doc,closest:()=>hud});
  picture.paid([award],now+3200,false);
  return {picture,coin,win,doc,hud,overlays,moving,advance(ms){now+=ms;t.mock.timers.tick(ms);}};
}

test('a witnessed personal payment flies once from a fixed CSS pixel to its displayed coin',t=>{
  const {picture,coin,moving,advance}=setup(t);
  assert.equal(picture.witnessed(creditId),'melee');
  assert.equal(picture.witnessed(creditId),null);
  assert.equal(moving.length,0);
  assert.equal(picture.handoff(proof,coin),true);
  assert.equal(moving.length,1);
  const flight=moving[0];
  assert.equal(flight['aria-hidden'],'true');
  assert.equal(flight.style.left,'360px');
  assert.equal(flight.style.top,'201px');
  assert.equal(flight.frames.at(-1).transform,'translate(270px,198px) scale(1)');
  assert.equal(coin.dataset.witnessed,'true');
  assert.equal(picture.handoff(proof,coin),false);
  advance(flight.duration);
  assert.equal(flight.removed,true);
  assert.equal(flight.cancelled,true);
  assert.equal(coin.dataset.witnessed,undefined);
});

test('share, unknown, operator kill and cap cannot authorize the handoff for another receipt',t=>{
  const {picture,coin,moving}=setup(t);
  const rows=[{...award,id:1,role:'share'}, {...award,id:2,kind:'lane',role:'share'},
    {...award,id:3,kind:'operator',role:'kill'}, {...award,id:4,delta:0}];
  picture.paid(rows,4200,true);
  for(const id of [1,2,3,4,9]) assert.equal(picture.handoff({...proof,creditId:id},coin),false);
  assert.equal(moving.length,0);
  assert.equal(coin.dataset.witnessed,undefined);
});

test('a passive covering panel allows only static destination emphasis',t=>{
  const {picture,coin,overlays,moving}=setup(t);
  overlays.push({getBoundingClientRect:()=>({left:370,top:210,right:380,bottom:220}),checkVisibility:()=>true});
  assert.equal(picture.handoff(proof,coin),true);
  assert.equal(moving.length,0);
  assert.equal(coin.dataset.witnessed,'true');
  assert.equal(picture.handoff(proof,coin),false);
});

test('reduced-motion settings and system preference each use a stationary coin',t=>{
  const {picture,coin,moving,win}=setup(t);
  assert.equal(picture.handoff({...proof,reducedMotion:true},coin),true);
  picture.paid([{...award,id:creditId+1}],4200,true);
  win.matchMedia=()=>({matches:true});
  assert.equal(picture.handoff({...proof,creditId:creditId+1},coin),true);
  assert.equal(moving.length,0);
  assert.equal(coin.dataset.witnessed,'true');
  picture.clear();
  assert.equal(coin.dataset.witnessed,undefined);
});

test('reset cancels the decorative picture and clears the old receipt',t=>{
  const {picture,coin,moving}=setup(t);
  assert.equal(picture.handoff(proof,coin),true);
  picture.paid([{...award,id:creditId+1}],4200,true);
  picture.clear();
  assert.equal(picture.witnessed(creditId+1),null);
  assert.equal(moving[0].removed,true);
  assert.equal(picture.handoff({...proof,creditId:creditId+1},coin),false);
  assert.equal(coin.dataset.witnessed,undefined);
});

test('expired, non-owner, deactivated and resized scopes stay quiet',t=>{
  const {picture,coin,hud,win,doc,moving,advance}=setup(t);
  hud.dataset.perspective='ally';
  assert.equal(picture.handoff(proof,coin),false);
  hud.dataset.perspective='self';
  for(const [i,alter] of [
    ()=>{doc.hidden=true;},()=>{doc.hidden=false;doc.hasFocus=()=>false;},
    ()=>{doc.hasFocus=()=>true;win.innerHeight=400;},
    ()=>{win.innerHeight=height;advance(3201);}
  ].entries()){
    const id=creditId+i+1;
    picture.paid([{...award,id}],4200,true);
    alter();
    assert.equal(picture.handoff({...proof,creditId:id},coin),false);
  }
  assert.equal(moving.length,0);
  assert.equal(coin.dataset.witnessed,undefined);
});

test('the compact metal sample beside the centered × is clear; the actual glyph band and sight arms mask origins',t=>{
  const {doc,win}=setup(t), find=doc.getElementById.bind(doc), make=doc.createElement.bind(doc);
  const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
  const arm={getBoundingClientRect:()=>rect(348,224,6,2),matches:()=>false,checkVisibility:()=>true};
  const cross={getBoundingClientRect:()=>rect(359,224,2,2),checkVisibility:()=>true,
    classList:{contains:s=>s==='hit'},querySelectorAll:()=>[arm]};
  const hurt={checkVisibility:()=>true};
  doc.getElementById=id=>id==='crosshair'?cross:id==='hurt'?hurt:find(id);
  win.getComputedStyle=()=>({fontWeight:'400',fontSize:'34px',fontFamily:'Barlow Condensed'});
  // FreeType outline limits at 34px on packaged Barlow Condensed SemiBold.
  // This is a source/geometry fixture; the third payment has no HUD screenshot.
  doc.createElement=tag=>tag==='canvas'?{getContext:()=>({measureText:()=>({
    width:13.225967,actualBoundingBoxLeft:-1.015625,actualBoundingBoxRight:12.171875
  })})}:make(tag);
  const clear=(x,y)=>clearFinishPixel(doc,{x:x/width,y:y/height,width,height});
  assert.equal(clear(353.5,220.5),true); // E7597B frame 81, first minted disc.
  assert.equal(clear(356.5,221.5),false); // Potential ink inside the hit glyph.
  assert.equal(clear(360.5,225.5),false); // Actual center.
  assert.equal(clear(349.5,225.5),false); // Painted left arm.
  assert.equal(clear(200,310),false); // Active peripheral hurt tint.
});

test('overhead cursor and scope keep their painted rims; their transparent centers remain available',t=>{
  const {doc}=setup(t), find=doc.getElementById.bind(doc);
  const circle=(left,top,diameter)=>({checkVisibility:()=>true,getBoundingClientRect:()=>({
    left,top,right:left+diameter,bottom:top+diameter,width:diameter,height:diameter})});
  const cursor=circle(340,205,14),optic=circle(280,145,160);
  doc.getElementById=id=>id==='arena-cursor'?cursor:id==='optic-ring'?optic:find(id);
  const clear=(x,y)=>clearFinishPixel(doc,{x:x/width,y:y/height,width,height});
  assert.equal(clear(347,212),true);
  assert.equal(clear(353,212),false);
  assert.equal(clear(360,225),true);
  assert.equal(clear(439,225),false);
  assert.equal(clear(510,225),false);
});
