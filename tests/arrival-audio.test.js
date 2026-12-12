import test from 'node:test';
import assert from 'node:assert/strict';
import {createAudio} from '../client/audio.js';
import {heightAt} from '../game/map.js';

test('forward-pad warning uses only the announced pad and each listener’s audible range',t=>{
  const bus=new EventTarget(),seen=[];
  const old=globalThis.window;globalThis.window=bus;
  t.after(()=>{if(old===undefined)delete globalThis.window;else globalThis.window=old;});
  bus.addEventListener('siege:caption',e=>seen.push(e.detail));
  const listen={x:-80,z:82,y:heightAt(-80,82)+1.62,yaw:0};
  const event={type:'arrival',team:0,x:listen.x+9,z:listen.z,y:listen.y},me={id:'p2',team:0};
  const noTracking=()=>assert.fail('A reinforcement warning must never query an operator position');
  for(const [yaw,mono,volume,dir] of [[0,false,1,'right'],[Math.PI,true,1,'left'],[0,true,0,'right']]){
    const mixer=createAudio();mixer.set({captions:true,mono,volume});mixer.update({...listen,yaw},100,1,false);
    const n=seen.length;
    mixer.event({...event,actor:me.id},me,noTracking);
    assert.equal(seen.length,n+1);
    const {intensity,...label}=seen.at(-1);
    assert.deepEqual(label,{soundType:'arrival',text:'Reinforcement incoming',spanishText:'Se acerca un refuerzo',direction:dir,category:'objective',duration:1500});
    assert.ok(intensity>0&&intensity<1);
    for(const e of [{...event,x:listen.x+38},{...event,x:NaN},{...event,z:undefined},{type:'arrival',actor:me.id}])mixer.event(e,me,noTracking);
    assert.equal(seen.length,n+1);
    mixer.set({captions:false});mixer.event({...event,x:listen.x-9},me,noTracking);assert.equal(seen.length,n+1);
    mixer.set({captions:true});mixer.event({...event,type:'travel_arrived'},me,noTracking);assert.equal(seen.at(-1).text,'Arrival');
  }
});
