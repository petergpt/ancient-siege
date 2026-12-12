import test from 'node:test'
import assert from 'node:assert/strict'
import { loanTerms, midArrivalText, padName, reinforcementLoan, reinforcementLoanTerms, reinforcementText, returnPadChoice, returnPadHint } from '../client/reinforcement.js'

import { createGame, setInput, snapshot, stepGame } from '../game/core.js'

const dead = { hp: 0, deaths: 4, respawnAt: 51, deathRecap: { at: 42 }, queuedBuy: ['rifle'],
  reinforcement: { status: 'selected', destination: 'fountain' }, padStatus: { top: true, mid: false, bottom: true } }

test('fountain, short pad names and full lane labels use the selected language', () => {
  for (const [lane, en, es, fullEn, fullEs] of [
    ['fountain','Fountain','Fuente','Fountain','Fuente'], ['top','Top','Superior','Top lane','Carril superior'],
    ['mid','Mid','Central','Mid lane','Carril central'], ['bottom','Bottom','Inferior','Bottom lane','Carril inferior'],
  ]) {
    assert.equal(padName(lane),en)
    assert.equal(padName(lane,'es'),es)
    assert.equal(padName(lane,'en',true),fullEn)
    assert.equal(padName(lane,'es',true),fullEs)
  }
  assert.equal(padName('unknown','es',true),'')
})

test('eligibility terms describe the queue, strict balance threshold and bound issue', () => {
  assert.equal(reinforcementLoanTerms(), loanTerms)
  const text = reinforcementLoanTerms('es')
  for (const fragment of ['Primero se tramitan las compras en cola','ranura de arma principal vacía','menos de 1.250 créditos',
    'Compact SMG gratis','un cargador de reserva','vinculada hasta que la reemplaces o mueras']) assert.ok(text.includes(fragment),fragment)
})

test('both languages preserve personal loan selection, settlement and receipt provenance', () => {
  for (const [status, extra, es, en] of [
    ['pending',{},'solicitado','requested'],
    ['declined',{},'Aún puedes cambiar de opción','change your choice'],
    ['granted',{},'Compact SMG en préstamo al volver','issued at reinforcement'],
    ['granted',{source:'fountain'},'Compact SMG en préstamo en la Fuente','claimed at the Fountain'],
    ['ineligible',{reason:'primary'},'Ya tenías un arma principal','primary slot was filled'],
    ['ineligible',{reason:'credits',balance:1550},'Tenías 1.550 créditos','1,550 credits'],
    ['ineligible',{reason:'credits'},'1.250 o más créditos','1,250 or more credits'],
  ]) {
    const player = { ...dead, credits: 7010, loanElection: { death: 4, status, requested: status !== 'declined', ...extra } }
    const english = reinforcementLoan(player,45)
    const spanish = reinforcementLoan(player,45,'es')
    assert.equal(english.choosing,spanish.choosing)
    assert.equal(english.selected,spanish.selected)
    assert.ok(english.text.includes(en),english.text)
    assert.ok(spanish.text.includes(es),spanish.text)
    if (status==='declined') assert.doesNotMatch(reinforcementLoan({...player,hp:100,respawnAt:0},60,'es').text,/cambiar/)
  }
  assert.match(reinforcementLoan(dead,45,'es').text,/Fuente.*puesto de avanzada/)
  assert.equal(reinforcementLoan({...dead,reviveAt:47},45,'es'),null)
  assert.equal(reinforcementLoan({...dead,hp:100,loanElection:{death:3,status:'granted'}},60,'es'),null)
})

test('each reinforcement status names the requested pad and actual destination in Spanish', () => {
  const choice={requested:'top',destination:'mid'}
  assert.match(reinforcementText(null,'es'),/Fuente seleccionada.*1,5 s/)
  for (const [status,reason,wording] of [
    ['selected',undefined,'Has elegido el carril central. Se comprobará el puesto antes de la llegada.'],
    ['warned',undefined,'Puesto reservado en el carril central. Aviso de llegada activo.'],
    ['late',undefined,'Pediste el carril superior demasiado tarde. Volverás al carril central.'],
    ['unavailable',undefined,'Puesto no disponible en el carril superior. Volverás a la Fuente.'],
    ['arrived',undefined,'Has vuelto al carril central.'],
    ['fallback','blocked','El puesto reservado estaba bloqueado. Has vuelto a la Fuente.'],
    ['fallback','late','Pediste el carril superior demasiado tarde. Has vuelto a la Fuente.'],
    ['fallback','unavailable','El puesto en el carril superior no estaba disponible. Has vuelto a la Fuente.'],
  ]) assert.equal(reinforcementText({...choice,status,reason},'es'),wording)
  assert.equal(reinforcementText({status:'arrived',destination:'fountain'},'es'),'Has vuelto a la Fuente.')
  assert.equal(reinforcementText({status:'arrived',destination:'mid'}),'Reinforced at Mid.')
})

test('a fresh partial pad list and the remapped armory key appear only inside the personal window', () => {
  const text=returnPadHint(dead,43,'F8','es')
  assert.match(text,/Fuente seleccionada.*F8.*Superior, Inferior/)
  assert.doesNotMatch(text,/Central/)
  for (const [player,time] of [[dead,42.49],[dead,49.5],[{...dead,padStatus:{}},43],[{...dead,reviveAt:48},43]]) {
    assert.equal(returnPadHint(player,time,'F8','es'),'Fuente seleccionada.')
  }
})

function deathFixture({ aegis = false, credits = 600, team = 0 } = {}) {
  const state = createGame({ mode: 'private', seed: 70142 })
  state.phase = 'live'
  state.time = 64
  state.combatPulse = 2 // The two scheduled income pulses through this time have already settled.
  state.nextWave = Infinity
  const player = state.players[team * 5]
  for (const operator of state.players) {
    operator.bot = false
    if (operator.team !== team) { operator.hp = 0; operator.respawnAt = Infinity }
  }
  player.credits = credits
  if (aegis) player.aegisUntil = state.time + 60
  state.damage(player, 1000)
  assert.equal(player.hp, 0)
  let sequence = 0
  function step() { stepGame(state, 1/64) }
  return {
    player, state,
    owner() { return snapshot(state, player.id).players.find(row => row.id === player.id) },
    control(input) { assert.ok(setInput(state, player.id, { ...input, seq: ++sequence })); step() },
    until(time) { while (state.time < time) step() },
  }
}

test('the Spanish Aegis exception matches the actual marked return, fixed kit and untouched wallet', () => {
  const { state, player, owner, control, until } = deathFixture({ aegis: true, credits: 1249 })
  const deadline = player.reviveAt
  const [mark] = state.events.filter(event => event.type === 'aegis_spent' && event.actor === player.id)
  assert.equal(deadline - state.time, 3)
  control({ buy: ['flare'], deploy: 'bottom', loanChoice: { death: player.deaths, request: true } })
  const during = owner()
  assert.equal(during.armoryReceipt.reason, 'aegis')
  assert.equal(reinforcementLoan(during, state.time, 'es'), null)
  assert.equal(returnPadChoice(during, state.time, 'J', 'es'), '')
  assert.deepEqual(during.queuedBuy, [])
  until(deadline - 1/64)
  assert.equal(owner().hp, 0)
  until(deadline)
  const returned = owner()
  assert.deepEqual([returned.x, returned.z], [mark.x, mark.z])
  assert.deepEqual([returned.hp, returned.weapon, returned.sidearm.mag, returned.sidearm.reserve], [50, 'pistol', 15, 60])
  assert.equal(returned.primary, null)
  assert.deepEqual(returned.utility, [])
  assert.equal(returned.credits, 1249)
  assert.equal(reinforcementLoan(returned, state.time, 'es'), null)
  assert.ok(!state.events.some(event => event.actor === player.id && ['credits','purchase','loan','arrival'].includes(event.type)))
})

test('a late change of lane reports both the requested and retained pad before the actual arrival', () => {
  const { state, player, owner, control, until } = deathFixture({ team: 1 })
  const at = player.respawnAt
  control({ deploy: 'mid' })
  until(at - 1.5)
  const warned = owner().reinforcement
  assert.equal(warned.status, 'warned')
  assert.equal(warned.respawnAt - state.time, 1.5)
  assert.equal(reinforcementText(warned,'es'), 'Puesto reservado en el carril central. Aviso de llegada activo.')
  control({ deploy: 'top' })
  const late = owner().reinforcement
  assert.deepEqual([late.requested, late.destination, late.status], ['top','mid','late'])
  assert.equal(reinforcementText(late,'es'), 'Pediste el carril superior demasiado tarde. Volverás al carril central.')
  until(at)
  assert.equal(reinforcementText(owner().reinforcement,'es'), 'Has vuelto al carril central.')
})

test('post-order owner receipt settles at the strict loan threshold in both languages', () => {
  for (const [credits, status] of [[1549,'granted'],[1550,'ineligible']]) {
    const { state, player, owner, control, until } = deathFixture({ credits })
    const at = player.respawnAt
    control({ buy: ['smoke'], loanChoice: { death: player.deaths, request: true } })
    assert.equal(reinforcementLoan(owner(),state.time,'es').selected,'request')
    until(at)
    const row = owner()
    assert.equal(row.loanElection.status,status)
    assert.equal(row.credits,credits-300)
    assert.deepEqual(row.utility,['smoke'])
    assert.deepEqual(state.events.filter(event => event.actor === player.id && event.type === 'credits').map(event => event.delta), [-300])
    if (status === 'granted') {
      assert.deepEqual([row.primary.id, row.primary.mag, row.primary.reserve, row.primary.loan], ['smg', 28, 28, true])
      assert.match(reinforcementLoan(row,state.time,'es').text,/Compact SMG en préstamo al volver/)
      assert.match(reinforcementLoan(row,state.time).text,/issued at reinforcement/)
    } else {
      assert.equal(row.primary,null)
      assert.match(reinforcementLoan(row,state.time,'es').text,/Tenías 1\.250 créditos al volver/)
      assert.match(reinforcementLoan(row,state.time).text,/1,250 credits at reinforcement/)
    }
  }
})

test('Mid Rush suggests the configured run input and distinguishes safe, chosen and blocked returns',()=>{
  const safe={destination:'mid',status:'arrived'}
  const blocked={destination:'fountain',status:'fallback'}
  assert.equal(midArrivalText(safe,'en','U'),'Back in Mid · U to run')
  assert.equal(midArrivalText(safe,'en',''),'Back in Mid')
  assert.equal(midArrivalText(safe,'es','U',true),'De vuelta en el centro · Toca Correr')
  assert.equal(midArrivalText(blocked,'en','J'),'Fountain · Mid blocked · J to run')
  assert.equal(midArrivalText({destination:'fountain',status:'arrived'},'es','J'),'En la fuente · J para correr')
})
