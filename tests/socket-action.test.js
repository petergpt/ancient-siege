import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame, snapshot} from '../game/core.js'
import {canStand, heightAt} from '../game/map.js'
import {tickSiege, SIEGE_RULES} from '../game/siege.js'
import {availableSocketAction, inSocketReach} from '../game/socket-action.js'
import {socketHint} from '../client/ui.js'

const step = 1 / 64
function tick(g) {
  g.time += step
  g.tick++
  tickSiege(g, step)
}
function site(team, action, distance) {
  const g = createGame({mode:'private', seed:4309})
  Object.assign(g, {phase:'live', time:15})
  tick(g)
  g.nextWave = Infinity
  const b = g.sockets[team], side = action === 'plant' ? 1-team : team
  const p = g.players.find(p => p.team === side)
  for (const building of g.structures) {
    if (building.team === team && (building.lane === 'mid' || building.tier === 4)) building.hp = 0
  }
  const escort = g.creeps.find(c => c.lane === 'mid' && c.team !== team)
  g.creeps = [escort]
  Object.assign(escort,{x:b.x, z:b.z, y:b.y, progress:g.siegeRoutes[escort.team].mid.length-1, nextShot:Infinity})
  const x = b.x + distance*(team ? -1 : 1)
  assert.ok(canStand(x, b.z, .36, g.structures, side))
  Object.assign(p, {x, z:b.z, y:heightAt(x,b.z), input:{interact:false}})
  if (action === 'defuse') Object.assign(b, {armedAt:g.time, fuseEnd:g.time+SIEGE_RULES.fuse})
  tick(g)
  return {g,b,p,escort}
}
function seatHint(g,b,p,key) {
  const view = snapshot(g,p.id)
  return socketHint(view, view.sockets[b.team], view.players.find(x => x.id === p.id), key)
}

for (const team of [0,1]) for (const action of ['plant','defuse']) {
  const label = action === 'plant' ? 'Plant' : 'Defuse', key = action === 'plant' ? 'J' : 'K'
  for (const distance of [1.49,1.50,1.51,1.55]) {
    test('socket '+team+' '+action+' at '+distance.toFixed(2)+' m agrees in own HUD and authority', () => {
      const {g,b,p} = site(team,action,distance)
      const inside = distance<=1.5, start = g.time+step
      assert.equal(inSocketReach(b,p),inside)
      assert.equal(seatHint(g,b,p,key), inside ? 'Hold '+key+' · '+label+' device' : 'Move closer to '+action+' the device')
      p.input.interact=true
      tick(g)
      if (inside) {
        assert.equal(b.channel.type,action)
        assert.equal(b.channel.start,start)
        assert.equal(b.channel.end,start+(action==='plant'?4:5))
        const other=g.players.find(q=>q.id!==p.id)
        assert.equal(snapshot(g,other.id).sockets[b.team].channel,null)
      } else assert.equal(b.channel,null)
      for(let n=0;n<(action==='plant'?4:5)*64;n++)tick(g)
      const starts=g.events.filter(e=>e.type===action+'_start'&&e.player===p.id)
      assert.equal(starts.length,Number(inside))
      if(inside&&action==='plant')assert.equal(b.fuseEnd,start+4+35)
      if(inside&&action==='defuse')assert.equal(b.fuseEnd,null)
    })
  }
}

for(const team of [0,1])test('socket '+team+' retains shield, clock and faction explanations',()=>{
  const {g,b,p,escort}=site(team,'plant',1.55)
  const defender=g.players.find(q=>q.team===team)
  Object.assign(defender,{x:p.x,z:p.z})
  const inner=g.structures.find(q=>q.team===team&&q.tier===4)
  inner.hp=inner.maxHp
  tick(g)
  assert.equal(seatHint(g,b,p,'J'),'Socket · inner towers')
  assert.equal(seatHint(g,b,defender,'K'),'')
  inner.hp=0;escort.hp=0;b.graceEnd=g.time
  tick(g)
  assert.equal(seatHint(g,b,p,'J'),'Socket · escort required')
  g.time=2361
  tick(g)
  assert.equal(seatHint(g,b,p,'J'),'Socket · clock expired')
  Object.assign(b,{armedAt:g.time,fuseEnd:g.time+35})
  tick(g)
  assert.equal(seatHint(g,b,p,'J'),'Socket · armed')
  assert.equal(seatHint(g,b,defender,'K'),'Move closer to defuse the device')
})

test('unavailable operators and inactive match phases cannot advertise a socket start',()=>{
  const {g,b,p}=site(1,'plant',1.49)
  for(const disabled of [{hp:0},{connected:false},{rearmUntil:g.time+1},{siegeChannel:'plant'}]){
    assert.equal(availableSocketAction(g,b,{...p,...disabled}),null)
    assert.equal(socketHint(g,b,{...p,...disabled},'J'),'')
  }
  for(const disabled of [{phase:'assembly'},{phase:'ended'},{paused:true}]){
    assert.equal(socketHint({...g,...disabled},b,p,'J'),'')
  }
  assert.equal(socketHint(g,b,{...p,x:b.x+2},'J'),'')
})
