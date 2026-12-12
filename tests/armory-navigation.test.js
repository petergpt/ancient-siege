import assert from 'node:assert/strict'
import test from 'node:test'
import { FOUNTAINS, SOCKETS, LANDMARKS } from '../game/map.js'
import { createGame, setInput, stepGame } from '../game/core.js'
import { fieldAction, recallRestriction } from '../game/equipment-interaction.js'
import { buyWindow } from '../client/armory-savings.js'
import { fieldArmoryGuidance, fountainMapRecovery, shopApproachHint } from '../client/armory-navigation.js'
import { positionLabel } from '../client/map-hud.js'

const live = { time: 30, phase: 'live', mode: 'private' }
const candidate = (team, point) => ({ ...point, team, hp: 100, input: { recall: true } })

for (const team of [0, 1]) {
  const side = team ? 'Dire' : 'Radiant'
  const home = FOUNTAINS[team], other = FOUNTAINS[1 - team]
  const recall = team ? 'Y' : 'T', shop = team ? 'J' : 'B'
  const away = (radius, origin = home) => candidate(team, { x: origin.x + (team ? 1 : -1) * radius, z: origin.z })

  test(side + ' fountain edge and courtyard use the 7 m owner purchase boundary', () => {
    for (const [radius, window, place] of [
      [6.999, 'fountain', 'Fountain'], [7, 'fountain', 'Fountain'],
      [7.001, 'field', 'Fountain courtyard'], [13, 'field', 'Fountain courtyard'],
    ]) {
      const seat = away(radius)
      assert.equal(buyWindow(live, seat), window)
      assert.equal(positionLabel(seat), place)
      const game = createGame({ mode: 'private' })
      game.time = live.time
      game.phase = 'live'
      game.players.forEach(p => { p.bot = false })
      const owner = game.players[5 * team]
      Object.assign(owner, { x: seat.x, z: seat.z })
      setInput(game, owner.id, { seq: 1, buy: ['rifle'] })
      stepGame(game)
      assert.equal(owner.primary?.id === 'rifle', window === 'fountain')
      if (window === 'field') {
        assert.match(fieldArmoryGuidance(live, seat, recall), /toward your fountain to buy/)
        assert.match(shopApproachHint(live, seat, shop, recall), new RegExp(shop + ' armory$'))
      }
    }
    assert.equal(buyWindow(live, candidate(team, other)), 'field')
    assert.equal(positionLabel(candidate(team, other)), 'Enemy fountain')
    assert.notEqual(positionLabel(away(13.01)), 'Fountain courtyard')
    assert.equal(shopApproachHint(live, candidate(team, { x: 0, z: 0 }), shop, recall), '')
  })

  test(side + ' Recall advice follows the same socket/fountain boundaries and authoritative cooldown', () => {
    const nearSocket = (radius, socket) => candidate(team, { x: socket.x + (socket.x < 0 ? 1 : -1) * radius, z:socket.z })
    for (const [p, why, expected] of [
      [away(8), 'fountain', 'within 8 m of a fountain'],
      [away(8.001), null, 'hold ' + recall + ' for 6 s'],
      ...SOCKETS.flatMap(socket => [
        [nearSocket(15, socket), 'ancient', 'within 15 m of an Ancient socket'],
        [nearSocket(15.001, socket), null, 'hold ' + recall + ' for 6 s'],
      ]),
      [{ ...away(20), recallUntil: 30.001 }, 'cooldown', 'Recall ready in 1 s'],
      [{ ...away(20), recallUntil: 30 }, null, 'hold ' + recall + ' for 6 s'],
    ]) {
      assert.equal(recallRestriction(live, p), why)
      assert.equal(fieldAction(live, p, {}, false)?.action === 'recall', why === null)
      assert.ok(fieldArmoryGuidance(live, p, recall).includes(expected))
    }
    const far = LANDMARKS.find(s => s.kind === 'shop' && s.id === (team ? 'shop-bottom' : 'shop-top'))
    const p = candidate(team, far)
    assert.ok(fieldArmoryGuidance(live, p, recall).includes(far.name + ' is a landmark.'))
    assert.ok(fieldArmoryGuidance(live, p, recall).includes('your ' + side + ' fountain'))
    assert.ok(shopApproachHint(live, p, shop, recall).includes('hold ' + recall + ' for 6 s'))
    assert.ok(fieldArmoryGuidance(live, { ...p, fieldChannel:{ action:'recall' } }, recall).includes('Keep holding ' + recall))
    assert.ok(fieldArmoryGuidance({ ...live, time:-1 }, p, recall).includes('at the horn'))
  })
}


test('a wounded map owner learns the fountain action in their language with their bound key', () => {
  const home = FOUNTAINS[1]
  const state = { ...live, observerId: 'p7' }
  const owner = { x: 1.629, z: -0.231, team: 1, id: 'p7', hp: 58, connected: true }
  const read = (change, key = 'J', lang = 'es') =>
    fountainMapRecovery(state, { ...owner, ...change }, key, lang)
  assert.match(read({}), /Recupera salud.*Cierra el mapa.*mantén J durante 6 s.*daño/)
  assert.match(read({}, 'Mouse 5', 'en'), /Heal at your fountain.*Close the map.*hold Mouse 5 for 6 s.*damage/)
  assert.doesNotMatch(read({ recallUntil: state.time + 7 }), /mantén J/)
  assert.match(read({ recallUntil: state.time + 7 }), /en 7 s/)
  assert.match(read({ rearmUntil: state.time + 2 }), /equiparte/)
  assert.match(read({ fieldChannel: { action: 'recall' } }), /Volviendo/)
  assert.match(read({ ...home, x: home.x - 7.01 }), /bloqueado/)
  assert.match(read({ ...home, x: home.x - 7 }), /hasta 25 PV por segundo/)
  assert.equal(read({}, '', 'en'), 'Heal at your fountain.')
  for (const change of [{ hp: 100 }, { hp: 0 }, { connected: false }])
    assert.equal(read(change), null)
  for (const change of [{ observerId: 'p8' }, { paused: true }, { time: -1 }, { result: {} }])
    assert.equal(fountainMapRecovery({ ...state, ...change }, owner, 'T', 'en'), null)
})
