import test from 'node:test';
import assert from 'node:assert/strict';
import {weapon,weaponPlate,setModelRenderProfile} from '../client/models.js';

function barrelAndSights(mesh){
  const p=mesh.geometry.attributes.position,vertices=[];
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),z=p.getZ(i);
    if(y>.08||z<-.425)vertices.push([p.getX(i),y,z]);
  }
  return vertices;
}

test('held rifle finishes keep the field barrel, sights, magazine origin and material',()=>{
  for(const team of [0,1])for(const low of [true,false]){
    const field=weapon('rifle',team,true,false,low),held=weapon('rifle',team,true,true,low);
    const next=weapon('rifle',team,true,true,low);
    const [frame,magazine]=held.children;
    assert.equal(held.userData.tip,field.userData.tip);
    assert.deepEqual(barrelAndSights(frame),barrelAndSights(field.children[0]));
    assert.equal(magazine,held.userData.magazine);
    assert.deepEqual(magazine.position,field.userData.magazine.position);
    for(const [i,part] of held.children.entries()){
      assert.notEqual(part.geometry,field.children[i].geometry);
      assert.equal(part.geometry,next.children[i].geometry);
      assert.equal(part.material,field.children[i].material);
      assert.equal(part.geometry.groups.length,0);
    }
    assert.equal(weaponPlate('rifle',team).children.length,0);
  }
});

test('the striker marking rides the moving slide on both sides of the match',()=>{
  for(const team of [0,1])for(const low of [true,false])for(const id of ['heavy','pistol']){
    const gun=weapon(id,team,true,true,low,true);
    const {slide,magazine}=gun.userData;
    assert.equal(gun.children.length,3);
    assert.equal(slide.parent,gun);
    assert.notEqual(slide,magazine);
    assert.equal(slide.material,gun.children[0].material);
    const p=slide.geometry.attributes.position,c=slide.geometry.attributes.color;
    let gold=0;
    for(let i=0;i<p.count;i++){
      if(p.getZ(i)>.0255&&c.getX(i)>.9&&c.getZ(i)<.4)gold++;
    }
    assert.ok(gold>=15,'gold crest missing from '+id+' slide');
    const extra=weaponPlate(id,team);
    assert.ok(!extra.isMesh&&extra.children.length===0);
  }
});

test('other held receivers reuse a single small mesh and the matching body finish',()=>{
  try{
    for(const low of [true,false]){
      setModelRenderProfile(low);
      for(const id of ['carbine','smg','scatter','support','marksman']){
        const plate=weaponPlate(id,0),body=weapon(id,0,false,true,low).children[0];
        assert.ok(plate.isMesh&&plate.geometry.index.count/3<=40);
        assert.equal(plate.geometry,weaponPlate(id,1).geometry);
        assert.equal(plate.material,body.material);
        assert.equal(plate.material.isMeshLambertMaterial===true,low);
      }
    }
  }finally{setModelRenderProfile(false)}
});
