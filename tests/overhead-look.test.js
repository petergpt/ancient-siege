import test from 'node:test';
import assert from 'node:assert/strict';
import {createOverheadLook, overheadLookKeys, overheadLookText} from '../client/overhead-look.js';
import {bindingDefaults} from '../client/weapon-controls.js';

const defaults = overheadLookKeys(bindingDefaults);

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, received ${actual}`);
}

function stepMany(look, count, seconds = .05) {
  for (let i = 0; i < count; i++) look.step(seconds);
}

test('pan and recenter use only keys free in both primary and alternate game bindings', () => {
  assert.deepEqual(defaults, {
    north: 'ArrowUp', east: 'ArrowRight', south: 'ArrowDown', west: 'ArrowLeft', center: 'Home'
  });
  const binds = {forward: ['KeyW', 'ArrowUp'], primary: 'Home', useItem: ['ArrowLeft', 'KeyG']};
  const keys = overheadLookKeys(binds);
  assert.ok(keys.north == null);
  assert.ok(keys.west == null);
  assert.equal(keys.south, 'ArrowDown');
  assert.equal(keys.east, 'ArrowRight');
  assert.equal(keys.center, 'End');
  assert.equal(overheadLookKeys({...binds, scope: ['Mouse2', 'End']}).center, 'Numpad5');
  assert.ok(overheadLookKeys({...binds, scope: ['Numpad5', 'End']}).center == null);
  const look = createOverheadLook();
  for (const code of ['ArrowUp', 'ArrowLeft', 'Home', 'KeyQ']) {
    assert.ok(!look.press(code, keys));
  }
  look.step(.05);
  assert.deepEqual(look.offset, {x: 0, z: 0});
});

test('cardinal pans follow the map axes, with the same speed as a diagonal', () => {
  for (const [direction, x, z] of [
    ['north', 0, -.45], ['south', 0, .45], ['east', .45, 0], ['west', -.45, 0]
  ]) {
    const look = createOverheadLook();
    assert.equal(look.press(defaults[direction], defaults), true);
    look.step(.05);
    close(look.offset.x, x);
    close(look.offset.z, z);
  }
  const look = createOverheadLook();
  look.press(defaults.east, defaults);
  look.press(defaults.north, defaults);
  look.step(.05);
  close(look.offset.x, .45 / Math.sqrt(2));
  close(look.offset.z, -.45 / Math.sqrt(2));
});

test('opposite held keys cancel, repeated down has no multiplier, released look persists', () => {
  const look = createOverheadLook();
  look.press(defaults.west, defaults);
  look.press(defaults.west, defaults);
  look.press(defaults.east, defaults);
  look.step(.075);
  close(look.offset.x, 0);
  look.release(defaults.east);
  look.step(.075);
  close(look.offset.x, -.675);
  look.release(defaults.west);
  stepMany(look, 40);
  close(look.offset.x, -.675);
  close(look.offset.z, 0);
});

test('long frames cannot jump the look offset, and the five-metre boundary is circular', () => {
  const look = createOverheadLook();
  look.press(defaults.north, defaults);
  look.press(defaults.east, defaults);
  look.step(30);
  close(Math.hypot(look.offset.x, look.offset.z), 9 * .08);
  for (let i = 0; i < 100; i++) {
    look.step(.05);
    assert.ok(Math.hypot(look.offset.x, look.offset.z) <= 5 + 1e-9);
  }
  close(look.offset.x, 5 / Math.sqrt(2));
  close(look.offset.z, -5 / Math.sqrt(2));
  look.release(defaults.north);
  look.release(defaults.east);
  look.press(defaults.west, defaults);
  look.step(.05);
  assert.ok(Math.hypot(look.offset.x, look.offset.z) < 5);
});

test('recenter applies immediately and lifecycle reset clears held as well as accumulated look', () => {
  const keys = overheadLookKeys({interact: ['KeyE','Home']});
  const look = createOverheadLook();
  look.press(keys.south, keys);
  stepMany(look, 5);
  look.release(keys.south);
  assert.ok(!look.press('Home', keys));
  close(look.offset.z, 2.25);
  assert.equal(look.press('End', keys), true);
  assert.deepEqual(look.offset, {x: 0, z: 0});
  look.release('End');
  look.press(keys.east, keys);
  look.step(.05);
  look.reset();
  stepMany(look, 20);
  assert.deepEqual(look.offset, {x: 0, z: 0});
});

test('localized play hints and help agree with the actual available keys', () => {
  assert.match(overheadLookText(bindingDefaults, 'en'), /Arrows.*Pan.*Home.*Center/s);
  assert.match(overheadLookText(bindingDefaults, 'es'), /Flechas.*Mirar.*Inicio.*Centrar/s);
  const partial = {forward: ['KeyW', 'ArrowUp'], drop: 'Home'};
  const hint = overheadLookText(partial, 'es');
  for (const key of ['→', '↓', '←', 'Fin']) assert.ok(hint.includes(key));
  assert.doesNotMatch(hint, /↑|Inicio|Flechas/);
  assert.match(overheadLookText(partial, 'es', true), /Al soltar.*Fin/);
  const occupied = {movement: Object.values(defaults), tool: ['End', 'Numpad5']};
  for (const language of ['en', 'es']) assert.equal(overheadLookText(occupied, language), '');
  assert.match(overheadLookText(occupied, 'en', true), /Key bindings.*Home, End or Numpad 5/);
  assert.match(overheadLookText(occupied, 'es', true), /Asignación de teclas.*Inicio, Fin o 5 numérico/);
});

test('edge look needs a sustained pointing gesture and respects aim, recenter and focus reset', () => {
  const look = createOverheadLook(), right = {x:.98,y:0}, middle = {x:0,y:0};
  look.step(.08,right);
  look.step(.08,right);
  close(look.offset.x,0);
  look.step(.08,right);
  close(look.offset.x,.72);
  look.step(.08,middle);
  close(look.offset.x,.72);
  for(let i=0;i<20;i++)look.step(.08,right,false);
  close(look.offset.x,.72);
  look.press('Home',defaults);
  for(let i=0;i<20;i++)look.step(.08,right);
  assert.deepEqual(look.offset,{x:0,z:0});
  look.step(.08,middle);
  for(let i=0;i<15;i++)look.step(.08,{x:0,y:1});
  close(look.offset.z,-5);
  look.reset();
  assert.deepEqual(look.offset,{x:0,z:0});
});
