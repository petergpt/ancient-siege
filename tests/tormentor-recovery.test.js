import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGame} from '../game/core.js';
import {STEP} from '../server/protocol.js';
import {tickField} from '../game/field.js';

function encounter() {
  const game=createGame({seed:742});
  game.time=900;
  game.phase='live';
  tickField(game,STEP);
  const boss=game.field.find(f=>f.kind==='boss'&&f.type==='tormentor');
  const attacker=game.players[0];
  const fountain={x:attacker.x,z:attacker.z};
  function hit(amount,distance=1) {
    Object.assign(attacker,{x:boss.x+distance,z:boss.z});
    const dealt=game.damage(boss,amount,attacker);
    Object.assign(attacker,fountain);
    return dealt;
  }
  function until(elapsed) {
    while(game.time<900+elapsed) {
      game.time+=STEP;
      tickField(game,STEP);
    }
    return boss.hp;
  }
  return {boss,hit,until};
}

for(const loss of [34,68,900,1800,3500]) {
  test('a '+loss+' HP Tormentor deficit refills uniformly across seconds six to nine',()=>{
    const {boss,hit,until}=encounter();
    assert.equal(hit(loss),loss);
    const initial=boss.maxHp-loss;
    assert.equal(until(6-STEP),initial);
    assert.equal(until(6),initial);
    for(const elapsed of [6.75,7.5,8.25,9-STEP]) {
      const expected=initial+loss*(elapsed-6)/3;
      assert.ok(Math.abs(until(elapsed)-expected)<1e-9);
      assert.equal(boss.state,'engaged');
    }
    assert.equal(until(9),boss.maxHp);
    assert.equal(boss.state,'idle');
    assert.equal(boss._bucket,0);
    assert.equal(boss.windup,'');
  });
}

test('each admitted hit restarts the wait from the partially recovered shield, including across fractional restarts',()=>{
  const {boss,hit,until}=encounter();
  hit(34);
  const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9);
  let hp=until(6.25);
  near(hp,boss.maxHp-34+34/12);
  assert.equal(hit(68,10.01),0);
  near(until(6.75),boss.maxHp-34+34/4);
  hp=boss.hp;
  assert.equal(hit(68,9.99),68);
  const remaining=hp-68;
  near(until(12.75),remaining);
  near(until(14.25),(remaining+boss.maxHp)/2);
  hp=boss.hp;
  assert.equal(hit(34),34);
  near(until(20.25),hp-34);
  near(until(21.75),(hp-34+boss.maxHp)/2);
  assert.equal(until(23.25),boss.maxHp);
  assert.equal(boss.state,'idle');
});
