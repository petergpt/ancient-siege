import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,stepGame,setInput,snapshot} from '../game/core.js';
import {WEAPONS} from '../game/combat.js';
import {nextShotAccuracy} from '../game/accuracy.js';
import {rangeReadout} from '../client/range-readout.js';
import {ownerShotSpread} from '../client/owner-shot-spread.js';

test('prospective accuracy preserves chassis, gait, air and scoped modifiers',()=>{
  const p={grounded:true,speed:0,crouched:false,scoped:false,lastFired:1};
  const calc=(weapon='rifle',burst=4,time=1.2)=>nextShotAccuracy(p,weapon,burst,time);
  assert.equal(calc().spread,.0045);
  assert.equal(calc().pitch,.019);
  assert.equal(calc('carbine').pitch,.019*.55);
  assert.equal(calc('smg').pitch,.019*.72);
  assert.equal(calc('carbine').spread,.0005);
  p.crouched=true;assert.equal(calc().spread,.0045*.85);assert.equal(calc().pitch,.019*.85);
  assert.equal(calc('marksman').spread,.012*.85);
  p.scoped=true;assert.equal(calc().spread,.00025*.85);assert.equal(calc('marksman').spread,.0001*.85);
  p.crouched=false;p.speed=4.8;assert.equal(calc().spread,.014+.0005);assert.equal(calc('smg').spread,.014*.7+.0005);
  p.grounded=false;assert.equal(calc().spread,.044+.014+.0005);
  p.lastFired=0;assert.equal(calc('rifle',4,.32).burst,4);assert.equal(calc('rifle',4,.33).burst,0);
});

test('range shows the next standing, moving and burst shot before repeated trigger input',()=>{
  const g=createGame({mode:'range',seed:243}),p=g.players[0];p.bot=false;stepGame(g);
  let seq=0;function input(buttons={}){setInput(g,p.id,{seq:++seq,yaw:p.yaw,pitch:p.pitch,...buttons});stepGame(g);}
  const report=()=>{const s=snapshot(g,p.id),me=s.players.find(v=>v.id===p.id);return rangeReadout(me,WEAPONS[me.weapon],s.range,s.time);};
  assert.match(report(),/0\.26° cone · Accuracy settled/);assert.equal(p.shotSerial,0);
  for(let i=0;i<12;i++)input({mx:1});
  assert.match(report(),/4\.8 m\/s · 0\.83° cone · Moving/);
  input({mx:1,fire:true});assert.ok(Math.abs(p.spread-(.014+.0005))<1e-12);assert.equal(p.shotSerial,1);assert.match(report(),/Next recoil 0\.23° up · 0\.03° right · reset in/);
  for(let i=0;i<8;i++)input();
  assert.match(report(),/0\.26° cone · Settling recoil/);assert.equal(p.shotSerial,1);
  while(g.time-p.lastFired<=.32)input();
  assert.match(report(),/0\.26° cone · Accuracy settled\nNext recoil 0\.00° up/);assert.equal(p.shotSerial,1);
  input({jump:true});assert.match(report(),/2\.55° cone · Airborne/);
  while(!p.grounded)input();
  assert.match(report(),/0\.26° cone · Accuracy settled/);input({crouch:true});
  assert.match(report(),/0\.22° cone · Accuracy settled/);assert.equal(p.shotSerial,1);
  const ordinary=createGame({mode:'private'});assert.equal(snapshot(ordinary,ordinary.players[0].id).range,null);
});

test('accuracy and handling are distinct during a stationary reload or draw',()=>{
  const p={weapon:'rifle',grounded:true,speed:0,crouched:false,scoped:false,lastFired:0,reloadUntil:0,drawUntil:0};
  const text=()=>rangeReadout(p,WEAPONS.rifle,{burst:0},1);
  p.reloadUntil=2;assert.match(text(),/Accuracy settled · Reloading/);
  p.reloadUntil=0;p.drawUntil=2;assert.match(text(),/Accuracy settled · Drawing/);
  p.drawUntil=0;assert.doesNotMatch(text(),/Reloading|Drawing/);
});

test('the accepted rifle stance tightens the fired ray and the owner sight by the same factor',()=>{
  function firstRound(scoped){
    const g=createGame({mode:'range',seed:243}),p=g.players[0];
    p.bot=false;
    stepGame(g);
    function input(seq,fire){
      setInput(g,p.id,{seq,scope:scoped,fire,yaw:p.yaw,pitch:p.pitch});
      stepGame(g);
    }
    input(1,false);
    const before=snapshot(g,p.id);
    const sight=ownerShotSpread(before,p.id,{verticalFovDeg:78,heightCssPx:720,drawnWeapon:'rifle'});
    const loaded=p.primary.mag;
    input(2,true);
    assert.equal(p.primary.mag,loaded-1);
    assert.equal(p.scoped,scoped);
    assert.equal(sight.halfAngleRad,p.spread);
    const shot=g.events.findLast(e=>e.type==='shot' && e.actor===p.id);
    assert.equal(shot.serial,1);
    const dx=shot.toX-shot.x, dy=shot.toY-shot.y, dz=shot.toZ-shot.z;
    const yawError=Math.atan2(dx,-dz)-p.yaw;
    const pitchError=Math.atan2(dy,Math.hypot(dx,dz))-p.pitch;
    const deviation=Math.hypot(yawError,pitchError);
    assert.ok(deviation>0 && deviation<=p.spread);
    return {sight,deviation};
  }
  const hip=firstRound(false),ads=firstRound(true);
  assert.equal(hip.sight.halfAngleRad,.0045);
  assert.equal(ads.sight.halfAngleRad,.00025);
  assert.ok(Math.abs(hip.deviation/ads.deviation-18)<1e-7);
  assert.ok(ads.sight.dispersionPx<hip.sight.dispersionPx);
});
