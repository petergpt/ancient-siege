import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,snapshot} from '../game/core.js';
import {publicRoshan,tickField} from '../game/field.js';
import {roshanRouteText} from '../client/roshan-route.js';

test('both factions read the same Roshan itinerary while his health remains local',()=>{
  const g=createGame({mode:'private'});
  assert.match(roshanRouteText(publicRoshan(g)).place,/Top spawn 8:00/);
  g.time=898;g.phase='live';tickField(g,1/64);
  const b=g.field.find(f=>f.type==='roshan');
  const local=g.players[0];Object.assign(local,{x:b.x,z:b.z,y:b.y});
  const phases=[
    [899,'idle','top','','active','Top pit','Next Bottom 15:00',''],
    [900,'engaged','top','bottom','deferred','Top pit','Move to Bottom delayed','delayed → Bottom pit'],
    [909,'travel','top','bottom','travel','Travelling to Bottom','Next Top 20:00','travelling → Bottom pit'],
    [947,'idle','bottom','','active','Bottom pit','Next Top 20:00',''],
    [1200,'engaged','bottom','top','deferred','Bottom pit','Move to Top delayed','delayed → Top pit']
  ];
  for(const [t,state,pit,pendingPit,status,place,next,alert] of phases){
    g.time=t;Object.assign(b,{state,pit,pendingPit,hp:7050});
    const near=snapshot(g,'p0'),far=snapshot(g,'p5');
    assert.equal(near.field.find(f=>f.type==='roshan').hp,7050);
    assert.equal(far.field.find(f=>f.type==='roshan').hp,undefined);
    assert.deepEqual(far.roshan,near.roshan);
    assert.equal(near.roshan.status,status);
    const display=roshanRouteText(far.roshan);
    assert.ok(display.place.endsWith(place));assert.equal(display.next,next);
    assert.ok(alert?display.alert.endsWith(alert):!display.alert);
  }
  g.time=2200;b.hp=0;g._field.roshanAt=2500;
  assert.deepEqual(roshanRouteText(publicRoshan(g)),{place:'Roshan · Off map',next:'',alert:''});
  g.options.mode='training';assert.equal(publicRoshan(g),null);
});
