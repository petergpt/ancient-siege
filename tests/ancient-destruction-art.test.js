import test from 'node:test';
import assert from 'node:assert/strict';
import {holdAncientFallCamera} from '../client/ancient-fracture.js';
import {overheadOwner} from '../client/overhead-view.js';
import {homeSanctums} from '../client/home-sanctums.js';

for(const low of [false,true]){
  test('public Ancient damage breaks only the chosen crown and restores original stone · '+(low?'Low':'detailed'),()=>{
    const homes=homeSanctums(low);
    const originals=homes.children.map(mesh=>mesh.geometry);
    const phases=(team,ancientPhase)=>[{team,ancientPhase}];
    for(const team of [0,1]){
      const mesh=homes.children[team*2],opposite=homes.children[2-2*team];
      homes.updateAncients(phases(team,'whole'),0,false);
      assert.equal(mesh.geometry,originals[team*2]);
      homes.updateAncients(phases(team,'fractured'),100,false);
      const fracture=mesh.geometry;
      assert.notEqual(fracture,originals[team*2]);
      assert.equal(opposite.geometry,originals[2-2*team]);
      const position=fracture.attributes.position,whole=originals[team*2].attributes.position;
      assert(position.count>whole.count); // Newly exposed faces cap the broken stone.
      let moving=0;
      for(let i=0;i<whole.count;i++){
        const d=Math.hypot(position.getX(i)-whole.getX(i),position.getY(i)-whole.getY(i),position.getZ(i)-whole.getZ(i));
        if(whole.getY(i)<1.5||Math.hypot(whole.getX(i),whole.getZ(i))>3)assert.equal(d,0);
        if(d>.2)moving++;
      }
      assert(moving>300);
      homes.updateAncients(phases(team,'destroyed'),200,false);
      assert(mesh.morphTargetInfluences[0]>0&&mesh.morphTargetInfluences[0]<1);
      const initial=mesh.morphTargetInfluences[0];
      homes.updateAncients(phases(team,'destroyed'),480,false);
      assert(mesh.morphTargetInfluences[0]>initial);
      homes.updateAncients(phases(team,'destroyed'),761,false);
      const rubble=mesh.geometry;
      assert.notEqual(rubble,fracture);
      rubble.computeBoundingBox();
      assert(rubble.boundingBox.max.y<3.2);
      homes.updateAncients([],810,false);
      assert.equal(mesh.geometry,originals[team*2]);
      homes.updateAncients(phases(team,'destroyed'),850,false);
      assert.equal(mesh.geometry,rubble); // A stale terminal snapshot starts as rubble.
      homes.updateAncients(phases(team,'fractured'),900,true);
      homes.updateAncients(phases(team,'destroyed'),940,true);
      assert.equal(mesh.geometry,rubble); // No animation on the first reduced-motion draw.
      homes.updateAncients([],980,false);
      assert.deepEqual(homes.children.map(mesh=>mesh.geometry),originals);
    }
    homes.disposeAncients();
    for(const m of homes.children)m.geometry.dispose();
    homes.children[0].material.dispose();
  });
}

test('the last living overhead eye may keep its passive result view only on the same destroyed Ancient',()=>{
  const state={phase:'ended',matchId:'same-match',observerId:'p0',sockets:[{team:1,ancientPhase:'destroyed'}],result:{winner:0}};
  const pose={seatId:'p0',overhead:true},owner={id:'p0',hp:62};
  assert.equal(holdAncientFallCamera(state,owner,pose,'same-match'),true);
  assert.equal(overheadOwner(state,owner,pose),false);
  for(const parts of [
    [state,owner,pose,'prior-match'],[state,owner,pose,null],
    [{...state,phase:'live'},owner,pose,'same-match'],[{...state,sockets:[{team:1}]},owner,pose,'same-match'],
    [{...state,sockets:[{ancientPhase:'fractured'}]},owner,pose,'same-match'],
    [{...state,observerId:'p1'},owner,pose,'same-match'],[state,{...owner,hp:0},pose,'same-match'],
    [state,owner,{...pose,seatId:'p1'},'same-match'],[state,owner,{...pose,deathView:{}},'same-match'],
    [state,owner,{...pose,followCamera:{}},'same-match']
  ])assert.equal(holdAncientFallCamera(...parts),false);
});
