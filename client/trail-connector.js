import { canStand, FOUNTAINS, PATHS } from '../game/map.js'

const reach = 20
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const offsets = [[0, 1], [-1, 0], [1, 0], [0, -1], [-1, 1], [1, 1], [-1, -1], [1, -1]]
const roadPoints = Array.from(new Map(PATHS.flatMap(path =>
  path.points.map(point => [point.x + ',' + point.z, point])
)).values())

export function groundLeg(from, to, structures, team, radius = .37) {
  const steps = Math.ceil(distance(from, to) / .05)
  const enemy = FOUNTAINS[1 - team]
  for (let i = 1; i <= steps; i++) {
    const fraction = i / steps
    const x = from.x + (to.x - from.x) * fraction
    const z = from.z + (to.z - from.z) * fraction
    if (!canStand(x, z, radius, structures, team) || Math.hypot(x - enemy.x, z - enemy.z) < 7) return false
  }
  return true
}

// A trail can lie across a row of trees from the player's position. Search the
// surrounding public terrain on a metre grid for a turn onto that trail.
export function connectToTrail(from, goals, structures, team, roadToGoal) {
  if (!goals.length || !canStand(from.x, from.z, .34, structures, team)) return null
  const nearGoals = goals.filter(goal => distance(from, goal) <= reach)
  const trails = roadPoints.filter(point => distance(from, point) <= reach)
  if (!nearGoals.length && !trails.length) return null

  const start = {x: from.x, z: from.z, i: 0, j: 0, parent: null}
  const queue = [start]
  const visited = new Set(['0,0'])
  // Live momentum can put the actual body inside the extra planning margin.
  const sourceRadius = canStand(from.x, from.z, .37, structures, team) ? .37 : .34
  const safe = (a, b) => groundLeg(a, b, structures, team, a === from || a === start ? sourceRadius : .37)

  function localPath(node, destination) {
    const chain = [destination]
    for (let p = node; p.parent; p = p.parent) chain.push(p)
    chain.reverse()

    const points = []
    let previous = from
    for (let i = 0; i < chain.length;) {
      let j = chain.length - 1
      while (j > i && !safe(previous, chain[j])) j--
      const {x, z} = chain[j]
      points.push({x, z, connector: true})
      previous = chain[j]
      i = j + 1
    }
    return points
  }

  let roadFallback = null
  const failedTrails = new Set()
  for (let at = 0; at < queue.length; at++) {
    const node = queue[at]
    const connects = point => distance(node, point) <= 2.4 && safe(node, point)
    const closeGoal = nearGoals.find(connects)
    if (closeGoal) return localPath(node, closeGoal)
    if (!roadFallback) {
      for (const trail of trails) {
        if (failedTrails.has(trail) || !connects(trail)) continue
        const tail = roadToGoal(trail)
        if (!tail) {
          failedTrails.add(trail)
          continue
        }
        roadFallback = [...localPath(node, trail), ...tail]
        if (!nearGoals.length) return roadFallback
        break
      }
    }
    for (const [di, dj] of offsets) {
      const i = node.i + di, j = node.j + dj, key = i + ',' + j
      if (i * i + j * j > reach * reach || visited.has(key)) continue
      const next = {x: from.x + i, z: from.z + j, i, j, parent: node}
      if (!canStand(next.x, next.z, .37, structures, team) || !safe(node, next)) continue
      visited.add(key)
      queue.push(next)
    }
  }
  return roadFallback
}
