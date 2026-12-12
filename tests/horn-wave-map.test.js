import test from 'node:test'
import assert from 'node:assert/strict'
import { LANE_PATHS, LIMIT } from '../game/map.js'
import { drawPendingHornWaves } from '../client/map-hud.js'

function captureFlags(size, large, waves) {
  const at = n => size * (0.035 + 0.93 * (n + LIMIT) / (2 * LIMIT))
  const flags = []
  let points
  const canvas = {
    beginPath() { points = [] },
    moveTo(x, y) { points.push([x, y]) },
    lineTo(x, y) { points.push([x, y]) },
    stroke() {},
    fill() { flags.push(points) },
  }
  drawPendingHornWaves(canvas, at, large, waves)
  return { flags, at }
}

const lanes = ['top', 'mid', 'bottom']
for (const [name, size, large] of [['minimap', 216, false], ['tactical map', 640, true]]) {
  test(name + ' shows each pending Horn at its own side and lane wave origin', () => {
    const { flags, at } = captureFlags(size, large, [lanes, lanes])
    assert.equal(flags.length, 6)
    const width = large ? 9 : 4.5
    for (let i = 0; i < flags.length; i++) {
      const side = Math.floor(i / lanes.length)
      const origin = LANE_PATHS[side][lanes[i % lanes.length]][0]
      const [x, y] = flags[i][0]
      assert.deepEqual([x, y], [at(origin.x), at(origin.z) - width])
      for (const [[otherX, otherY]] of flags.slice(0, i)) {
        assert.ok(Math.hypot(x - otherX, y - otherY) > 2 * width)
      }
    }
    assert.deepEqual(captureFlags(size, large, [[], ['bottom']]).flags, [flags[5]])
    assert.deepEqual(captureFlags(size, large, [[], []]).flags, [])
  })
}
