import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fieldVisible,makeSiteSignal,fieldSignal,warmFieldSignals} from '../client/field-view.js';
test('essential field signals are ready and show only the state authorized in the snapshot',()=>{
  const warm=warmFieldSignals();
  assert.ok(warm.children.length>=12);
  const rune={kind:'site',type:'rune',effect:'haste',charge:0};
  assert.equal(fieldVisible(rune,200),false);
  const node=makeSiteSignal();fieldSignal({...rune,charge:1},200,node);const haste=node.children[0].geometry;
  fieldSignal({...rune,charge:1,effect:'illusion'},200,node);assert.notEqual(node.children[0].geometry,haste);
  fieldSignal(rune,200,node);assert.equal(node.visible,false);
  const lotus={kind:'site',type:'lotus',charge:1};
  fieldSignal(lotus,200,node);const count=node.children[0].geometry.attributes.position.count;
  fieldSignal({...lotus,charge:2},200,node);assert.equal(node.children[0].geometry.attributes.position.count,count*2);
  fieldSignal({kind:'site',type:'watcher',owner:0},200,node);assert.equal(node.children[1].visible,true);
  fieldSignal({kind:'site',type:'watcher',owner:-1,darkUntil:220},200,node);assert.equal(node.children[1].visible,false);
  const gate={kind:'site',type:'gate',flareUntil:202};
  fieldSignal(gate,201,node);assert.ok(node.visible && node.children[1].visible);fieldSignal(gate,202,node);assert.equal(node.visible,false);
});

test('four distinct camp silhouettes fill their authoritative standing shot cylinders',async()=>{
  const {fieldModel}=await import('../client/models.js'),{NEUTRAL_PROFILES}=await import('../game/neutrals.js');
  const meshIDs=new Set();
  for(const [type,profile] of Object.entries(NEUTRAL_PROFILES)){
    const model=fieldModel({kind:'neutral',type});
    let height=0,radius=0;
    model.traverse(o=>{
      if(!o.geometry)return;
      meshIDs.add(o.geometry.uuid);
      const pose=o.geometry.attributes.position;
      for(let i=0;i<pose.count;i++){
        height=Math.max(height,pose.getY(i));radius=Math.max(radius,Math.hypot(pose.getX(i),pose.getZ(i)));
      }
    });
    assert.ok(profile.height>=height && profile.height-height<.011,type+' height');
    assert.ok(profile.radius>=radius && profile.radius-radius<.011,type+' radius');
  }
  assert.equal(meshIDs.size,4);
});
