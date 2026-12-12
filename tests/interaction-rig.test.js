import test from 'node:test';
import assert from 'node:assert/strict';
import {WEAPONS} from '../game/combat.js';
import {contactAction,contactMotion,contactRig,poseContact} from '../client/interaction-rig.js';
import {operator,operatorWorkingTorso} from '../client/models.js';

test('an operator uses only their disclosed field or siege channel',()=>{
  const state={time:9,sockets:[{channel:{start:8,end:12,playerId:'another'}}],field:[{id:'reward',type:'aegis'}]};
  assert.equal(contactAction({id:'unknown'},state),null);
  assert.equal(contactAction({id:'unknown',fieldChannel:{action:'take',id:'missing'}},state),null);
  assert.equal(contactAction({fieldChannel:{action:'take',id:'reward'}},state),'aegis');
  assert.equal(contactAction({fieldChannel:{action:'gate'}},state),'gate');
  assert.equal(contactAction({siegeChannel:'defuse',reloadUntil:11,weapon:'pistol'},state),'defuse');
  assert.equal(contactAction({weapon:'pistol',reloadUntil:9},state),null);
  const source={...state,events:[{type:'plant_start',player:'o',t:7}]};
  assert.equal(contactMotion({id:'o'},source,'plant',8),.5);
  assert.equal(contactMotion({id:'anonymous'},source,'plant',8),.25);
});

test('both hand sets follow the identical prop-local contacts through each magazine exchange and device channel',()=>{
  for(const team of [0,1])for(const kind of ['plant','defuse','gate','aegis',...Object.keys(WEAPONS)]){
    const gun=WEAPONS[kind]?kind:null,action=gun?'reload':kind;
    const views=[contactRig(team,true,gun),contactRig(team,false,gun)];
    for(const time of [0,.12,.25,.48,.64,.87,1]){
      for(const rig of views)poseContact(rig,action,time);
      for(const side of [0,1]){
        const [a,b]=views.map(v=>v.userData.limbs[side]);
        assert.deepEqual(a.hand.position.toArray(),b.hand.position.toArray());
        assert(a.upper.scale.y>0&&a.lower.scale.y>0&&b.upper.scale.y>0&&b.lower.scale.y>0);
      }
    }
  }
});

test('working-arm swap shares torso vertices and restores the original draw on release',()=>{
  const mesh=operator({team:1,role:'medic',weapon:'pistol'}).children[0],original=mesh.geometry;
  operatorWorkingTorso(mesh,true);const working=mesh.geometry;
  assert.equal(working.attributes.position,original.attributes.position);
  assert(working.index.count<original.index.count);
  operatorWorkingTorso(mesh,false);assert.equal(mesh.geometry,original);
  operatorWorkingTorso(mesh,true);assert.equal(mesh.geometry,working);
});
