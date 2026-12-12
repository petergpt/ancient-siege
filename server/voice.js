// coturn's shared-secret mode accepts an expiring username and its HMAC credential.
// The shared secret stays on the signaling host. A browser gets only its temporary credential.
import { createHmac } from 'node:crypto'

export function seatIceServers(room, id, env = process.env, now = Date.now()) {
  const urls = (key, scheme) => (env[key] || '').split(',').map(s => s.trim())
    .filter(s => s.length <= 240 && scheme.test(s) && !/[\s@#]/.test(s)).slice(0, 6)
  const stun = urls('SIEGE_STUN_URLS', /^stuns?:[^/]/i)
  const turn = urls('SIEGE_TURN_URLS', /^turns?:[^/]/i)
  const servers = stun.length ? [{ urls: stun }] : []
  if (turn.length && env.SIEGE_TURN_SECRET) {
    const username = Math.floor(now / 1000 + 7200) + ':' + room + ':' + id
    const credential = createHmac('sha1', env.SIEGE_TURN_SECRET).update(username).digest('base64')
    servers.push({ urls: turn, username, credential })
  }
  return servers
}
