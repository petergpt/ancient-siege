import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudio } from '../client/audio.js';
import { heightAt } from '../game/map.js';

test('a landed throwable is heard at its world position by its owner and teammate', () => {
  const previous = globalThis.window;
  globalThis.window = new EventTarget();
  const heard = [];
  window.addEventListener('siege:caption', e => heard.push(e.detail));
  const actor = {id:'p2',team:0};
  const witness = {id:'p0',team:0};
  const z = 82, eye = {x:-80,y:heightAt(-80,z)+1.62,z,yaw:0};
  const burst = {type:'burst',actor:actor.id,x:eye.x+8,y:eye.y,z};
  try {
    for (const mode of [{mono:false,volume:1},{mono:true,volume:1},{mono:false,volume:0}]) {
      for (const [listener,yaw,direction] of [[actor,0,'right'],[witness,Math.PI,'left']]) {
        const mixer = createAudio();
        mixer.set({...mode,captions:true});
        mixer.update({...eye,yaw},40,10,true);
        mixer.event({...burst,item:'smoke'},listener);
        const cue = heard.at(-1);
        assert.equal(cue.text,'Utility burst');
        assert.equal(cue.direction,direction);
        assert.ok(cue.intensity>0 && cue.intensity<1);
        for (const [type,text] of [['equip','Equip'],['reload','Reload'],['throw','Utility thrown'],['shot','Gunfire']]) {
          mixer.event({...burst,type,actor:listener.id},listener);
          assert.deepEqual([heard.at(-1).text,heard.at(-1).direction,heard.at(-1).intensity],[text,'',1]);
        }
        mixer.dispose();
      }
    }
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});
