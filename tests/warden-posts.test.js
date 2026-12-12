import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createGame} from '../game/core.js';
import {tickCombat,eyeHeight} from '../game/combat.js';
import {CHIME} from '../game/chime.js';
import {heightAt} from '../game/map.js';
import {deviceModel} from '../client/models.js';

function place(p,x,z) {
  Object.assign(p,{x,z,y:heightAt(x,z),grounded:true,vx:0,vz:0,lift:0,protectionUntil:-1});
}
function deployment(team,yaw) {
  const g=createGame({seed:742}),owner=g.players[team*5+1],enemy=g.players[(1-team)*5];
  g.time=65;g.phase='live';
  for(const p of g.players)p.connected=p===owner||p===enemy;
  const step=()=>{g.time+=1/64;g.tick++;tickCombat(g,1/64);};
  place(owner,-54,-60);place(enemy,-54,-67);
  owner.input={seq:1,tool:true,yaw,pitch:0};step();
  const device=g.effects.find(e=>e.kind==='chime');
  assert.ok(device);assert.equal(device.ends-device.starts,25);
  assert.equal(owner.toolReadyAt-device.starts,50);
  const model=deviceModel(device);model.position.set(device.x,device.y,device.z);
  const end=(side,y)=>{
    const point=model.localToWorld(new Vector3(side*CHIME.halfLength,y,0));
    assert.ok(Math.hypot(point.x-(side>0?device.ax:device.bx),point.z-(side>0?device.az:device.bz))<1e-6);
    return point;
  };
  function shoot(point,p=enemy){
    // Use the normal pistol from the near perpendicular to the wire.
    place(p,device.x+Math.sin(yaw)*4.5,device.z-Math.cos(yaw)*4.5);
    const dx=point.x-p.x,dz=point.z-p.z;
    p.input={seq:(p.input.seq??0)+1,yaw:Math.atan2(dx,-dz),pitch:Math.atan2(point.y-p.y-eyeHeight(p),Math.hypot(dx,dz)),fire:true};
    const previous=g.events.filter(e=>e.type==='shot'&&e.actor===p.id).length;
    step();
    assert.equal(g.events.filter(e=>e.type==='shot'&&e.actor===p.id).length,previous+1);
    p.input={...p.input,seq:p.input.seq+1,fire:false};
    for(let i=0;i<29;i++)step();
  }
  function cross(){
    const hp=enemy.hp;
    for(const offset of [-.7,.7]){
      place(enemy,device.x-Math.sin(yaw)*offset,device.z+Math.cos(yaw)*offset);step();
    }
    assert.equal(enemy.hp,hp);
    return g.events.filter(e=>e.type==='ping'&&e.label==='Trip chime');
  }
  return {g,owner,enemy,device,model,end,shoot,cross,step};
}
for(const team of [0,1])for(const yaw of [0,Math.PI/4])for(const post of [-1,1]){
  test('Warden '+team+' hits only either visible endpoint at yaw '+yaw+', post '+post,()=>{
    const f=deployment(team,yaw);
    f.shoot(f.model.localToWorld(new Vector3(0,CHIME.wireY,0)));
    assert.ok(f.g.effects.includes(f.device),'the wire itself is not a post');
    f.shoot(f.model.localToWorld(new Vector3(post*(CHIME.halfLength+.25),.34,0)));
    assert.ok(f.g.effects.includes(f.device),'the ray missed the post laterally');
    const surface=f.end(post,post===1?CHIME.lampY:.34);
    place(f.enemy,-54,-71);
    f.shoot(surface,f.owner);
    assert.ok(f.g.effects.includes(f.device),'friendly fire preserves the device');
    place(f.owner,-54,-60);
    f.shoot(surface);
    assert.ok(!f.g.effects.includes(f.device),'hostile pistol destroys the wire');
    assert.deepEqual(f.cross(),[]);
  });
}
test('intact wire crosses once, emits a harmless team ping and is consumed',()=>{
  for(const side of [0,1]){
    const f=deployment(side,Math.PI/4);
    const pings=f.cross();
    assert.equal(pings.length,1);
    assert.equal(pings[0].team,side);
    assert.ok(!f.g.effects.includes(f.device));
    assert.equal(f.cross().length,1);
  }
});

test('disarming a post on the same simulation step as a crossing suppresses the trip',()=>{
  const f=deployment(0,0),runner=f.g.players[7];
  runner.connected=true;
  place(runner,f.device.x,f.device.z-.7);
  f.step();
  place(runner,f.device.x,f.device.z+.7);
  f.shoot(f.end(1,.34));
  assert.ok(!f.g.effects.includes(f.device));
  assert.ok(!f.g.events.some(e=>e.type==='chime'||e.label==='Trip chime'));
});
