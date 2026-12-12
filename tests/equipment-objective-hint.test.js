import test from 'node:test'
import assert from 'node:assert/strict'
import { nearbyObjectiveHint } from '../client/ui.js'
import { selectEquipment } from '../game/equipment-interaction.js'
import { WEAPONS } from '../game/combat.js'
import { resupplyChoice } from '../client/recovery-choice.js'

const seat = { id: 'p1', team: 0, hp: 100, x: 0, z: 0, input: {} }
const drop = { id: 'fx1', kind: 'drop', ends: 60, x: 1.2, z: 0, gun: { id: 'rifle', mag: 20, reserve: 80 } }
const watcher = { id: 'w', kind: 'site', type: 'watcher', owner: -1, x: 2.5, z: 0 }
const socket = { id: 's', team: 1, x: 1, z: 0, reason: 'shield closed' }
const live = { phase: 'live', time: 40, sockets: [socket], effects: [drop], field: [watcher] }

test('nearby Spanish status uses the public socket reason; other eyes do not receive local instructions',()=>{
  const state={...live,observerId:seat.id,field:[]}
  for (const [reason,text] of [['armed','Carga armada'],['inner towers','Torres interiores en pie'],
    ['clock expired','Tiempo de colocación agotado'],['escort required','Se necesita escolta']]) {
    state.sockets=[{...socket,reason}]
    assert.equal(nearbyObjectiveHint(state,seat,null,'J',[],'',null,'es'),'Punto de colocación · '+text)
    assert.equal(nearbyObjectiveHint(state,seat,null,'J'),'Socket · '+reason)
  }
  state.sockets=[{...socket,reason:'ready'}]
  state.observerId='other'
  assert.equal(nearbyObjectiveHint(state,seat,null,'J',[],'',null,'es'),'')
})

test('Spanish socket fallback includes the held binding and keeps the 1.50 / 1.51 m distinction',()=>{
  const p={...seat,equipmentInteractHeld:true}
  for (const [site,verb] of [[{...socket,reason:'ready'},'Colocar'],[{...socket,team:0,armedAt:30},'Desactivar']]){
    const hint=x=>nearbyObjectiveHint({...live,sockets:[{...site,x}],field:[]},p,null,'J',['K'],'',null,'es')
    assert.equal(hint(1.5),'Suelta K, luego mantén K · '+verb+' la carga')
    assert.equal(hint(1.51),'Acércate para '+verb.toLowerCase()+' la carga')
  }
})

test('gear yields to an eligible Watcher at actual 2.5 m reach, even beside a locked socket', () => {
  assert.equal(selectEquipment(live, seat, WEAPONS, () => true), null)
  assert.equal(nearbyObjectiveHint(live, seat, null, 'J'), 'Hold J · Claim Watcher (2 s) · Alerts your team to nearby enemies')
  const outside = { ...live, field: [{ ...watcher, x: 2.501 }] }
  assert.equal(selectEquipment(outside, seat, WEAPONS, () => true).id, drop.id)
  assert.equal(nearbyObjectiveHint({ ...live, field: [] }, seat, null, 'J'), 'Socket · shield closed')
})

test('legal socket and field holds precede informational messages in the same cluster', () => {
  const armed = { ...socket, team: 0, armedAt: 30 }
  assert.equal(nearbyObjectiveHint({ ...live, sockets: [armed] }, seat, null, 'F'), 'Hold F · Defuse device')
  const occupied = { ...armed, channel: { playerId: 'p2' } }
  assert.equal(nearbyObjectiveHint({ ...live, sockets: [occupied] }, seat, null, 'F'), 'Hold F · Claim Watcher (2 s) · Alerts your team to nearby enemies')
  const ammo = { id: 'a', kind: 'pickup', type: 'ammo', x: 0.4, z: 0, expires: 60 }
  const pickup = { ...live, field: [watcher, ammo] }
  const rifle = { ...seat, slot: 'primary', primary: { id: 'rifle', reserve: 60 } }
  assert.equal(nearbyObjectiveHint(pickup, rifle, null, 'F'), 'Hold F · Collect ammo')
  assert.equal(nearbyObjectiveHint(pickup, { ...rifle, primary: { id: 'rifle', reserve: 96 } }, null, 'F'),
    'Hold F · Claim Watcher (2 s) · Alerts your team to nearby enemies')
})

test('a Twin Gate keeps its personal ready or cooldown text while an eligible nearby site takes priority', () => {
  const site = { id: 'g', type: 'gate', x: 1.4, z: 0 }
  const gateState = { ...live, field: [site] }
  assert.equal(nearbyObjectiveHint(gateState, seat, {site, hint:'Twin Gate ready · Hold K to cross'}, 'K'),
    'Twin Gate ready · Hold K to cross')
  const feedback = {site, hint:'Twin Gate recharging · 5s remaining'}
  assert.equal(nearbyObjectiveHint(gateState, { ...seat, gateUntil: 45 }, feedback, 'K'), feedback.hint)
  assert.equal(nearbyObjectiveHint({ ...gateState, field: [site, watcher] }, { ...seat, gateUntil: 45 }, feedback, 'K'),
    'Hold K · Claim Watcher (2 s) · Alerts your team to nearby enemies')
})


test('dry camp prompt matches the selected pickup and preserves the physical release/rearm action', () => {
  const ammo = {id:'camp-ammo', kind:'pickup', type:'ammo', x:.3, z:0, expires:60}
  const state = {...live, field:[ammo]}
  const player = {...seat, slot:'sidearm', sidearm:{id:'pistol',mag:0,reserve:0}}
  const choice = resupplyChoice(state,player,()=> 'J')
  assert.deepEqual(choice.campAmmo,{id:ammo.id, weapon:'pistol', rounds:15, duration:.75})
  const hint = (player,keys=[])=>nearbyObjectiveHint(state,player,null,'J',keys,'',choice.campAmmo)
  assert.equal(hint(player), 'Hold J for 0.75 s · 15 Service pistol reserve rounds')
  assert.equal(hint({...player,equipmentInteractHeld:true},['F','J']),
    'Release F + J, then hold F for 0.75 s · 15 Service pistol reserve rounds')
  assert.equal(hint({...player,rearmUntil:41}), '')
  const armed={...socket,team:0,armedAt:30}
  assert.equal(nearbyObjectiveHint({...state,sockets:[armed]},player,null,'J',[],'',choice.campAmmo),
    'Hold J · Defuse device')
  const another={...ammo,id:'other'}
  assert.equal(nearbyObjectiveHint({...state,field:[another]},player,null,'J',[],'',choice.campAmmo),
    'Hold J · Collect ammo')
  assert.equal(nearbyObjectiveHint({...state,field:[{...ammo,type:'horn'}]},player,null,'J',[],'',choice.campAmmo),
    'Hold J · Collect horn')
  assert.equal(nearbyObjectiveHint(state,player,null,'J',[],'Recover rifle',choice.campAmmo), 'Recover rifle')
  const supplied={...player,sidearm:{id:'pistol',mag:3,reserve:8}}
  assert.equal(resupplyChoice(state,supplied,()=> 'J'),null)
  assert.equal(nearbyObjectiveHint(state,supplied,null,'J'), 'Hold J · Collect ammo')
  assert.equal(nearbyObjectiveHint(state,supplied,null,'J',[],'',null,'es'), 'Mantén J · Recoger munición')
  assert.equal(nearbyObjectiveHint(state,{...supplied,equipmentInteractHeld:true},null,'J',['F','J'],'',null,'es'),
    'Suelta F + J, luego mantén F · Recoger munición')
})
