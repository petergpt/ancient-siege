import assert from 'node:assert/strict';
import test from 'node:test';
import {createSoloRematch, starterBasket} from '../client/solo-rematch.js';

const options = {mode:'practice', room:'', variant:'tower-race', roster:'5v5',
  formation:'Bottom lane', starterItems:['rifle']};
const seat = {mode:'practice', variant:'tower-race', roster:'5v5',
  room:'AB12CD', matchId:'first', playerId:'p6', isHost:true};
const next = {...seat, matchId:'second'};

test('rematches keep Mid Rush and Tower Race orders separate in both directions', () => {
  for (const singleLane of [true, false]) {
    const formation = singleLane ? 'Mid lane' : options.formation;
    const draft = createSoloRematch({...options, singleLane, formation}, true, false);
    assert.equal(draft.request({...seat, singleLane:!singleLane}), null);
    assert.equal(draft.request({...seat, singleLane}), 'first-person');
    assert.equal(draft.welcome({...next, singleLane:!singleLane}), null);
    assert.equal(draft.welcome({...next, singleLane}), null);
    draft.request({...seat, singleLane});
    assert.deepEqual(draft.welcome({...next, singleLane}), {
      lane:formation, run:true, order:starterBasket(['rifle'])
    });
  }
});

test('Play Again repeats the draft, with a fresh basket for each new solo round', () => {
  const draft = {...options, starterItems:['rifle']};
  const rematch = createSoloRematch(draft,true,true);
  draft.starterItems[0] = 'smg';
  draft.formation = 'Mid lane';
  assert.equal(rematch.welcome(seat),null);
  assert.equal(rematch.request(seat),'overhead');
  const opening = rematch.welcome(next);
  assert.deepEqual(opening,{lane:'Bottom lane', run:true,
    order:{kind:'basket', items:['rifle'], seq:null, timer:null}});
  opening.order.items.pop();
  opening.order.seq = 457;
  assert.equal(rematch.welcome(next),null);
  assert.equal(rematch.request(next),'overhead');
  assert.deepEqual(rematch.welcome({...next, matchId:'third'}).order,starterBasket(['rifle']));
});

test('Start with pistol and manual departure remain deliberate choices', () => {
  const rematch = createSoloRematch({...options, starterItems:[]},false,false);
  assert.equal(rematch.request(seat),'first-person');
  assert.deepEqual(rematch.welcome(next),{lane:'Bottom lane', run:false, order:null});
  assert.equal(starterBasket([]),null);
  assert.equal(starterBasket(undefined),null);
  assert.equal(starterBasket(['rifle','orb']),null);
});

test('no draft is carried through room joins, drills, shared games or reservations', () => {
  for (const change of [{room:'AB12CD'}, {mode:'private'}, {mode:'unranked'}, {mode:'training'},
    {mode:'duel'}, {mode:'tour'}, {mode:'range'}, {starterItems:undefined}, {starterItems:['rifle','orb']}])
    assert.equal(createSoloRematch({...options,...change},true,true),null);
});

test('only a requested new match in the same solo seat can spend credits or move', () => {
  const rematch = createSoloRematch(options,true,true);
  assert.equal(rematch.welcome(next),null);
  rematch.request(seat);
  rematch.cancel();
  assert.equal(rematch.welcome(next),null);
  for (const change of [{matchId:seat.matchId}, {room:'222222'}, {mode:'private'},
    {isHost:false}, {variant:'ancient-assault'}, {roster:'6v6'}, {playerId:'p7'}]) {
    rematch.request(seat);
    assert.equal(rematch.welcome({...next,...change}),null);
    assert.equal(rematch.welcome(next),null);
  }
  for (const change of [{mode:'private'}, {isHost:false}, {variant:'ancient-assault'}, {roster:'6v6'}]) {
    rematch.request(seat);
    assert.equal(rematch.request({...seat,...change}),null);
    assert.equal(rematch.welcome(next),null);
  }
});
