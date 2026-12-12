import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot,snapshotFrame} from '../game/core.js'
import {tickSiege} from '../game/siege.js'
import {seatPlayer} from '../server/protocol.js'
import {coveringDefuse, homeDefuseDuty, nearbyObjectiveHint, socketHint} from '../client/ui.js'

function fixture(team) {
  const game=createGame({mode:'private',seed:4323})
  const [owner,cover]=game.players.filter(p=>p.team===team)
  const opponent=game.players.find(p=>p.team!==team)
  const socket=game.sockets[team]
  Object.assign(game,{phase:'live',time:100,nextWave:Infinity})
  Object.assign(socket,{armedAt:game.time,fuseEnd:game.time+35})
  for(const actor of game.players)Object.assign(actor,{bot:false,input:{},x:80,z:0})
  const place=(p,distance)=>Object.assign(p,{x:socket.x+distance,y:socket.y,z:socket.z})
  place(owner,.3);place(cover,.96)
  function tick(count=1){
    for(let i=0;i<count;i++){
      game.tick++;game.time+=1/64;tickSiege(game,1/64)
    }
  }
  function view(seat,frame=snapshotFrame(game)){
    const state=snapshot(game,seat.id,frame)
    const self=state.players.find(p=>p.id===seat.id)
    const site=state.sockets[team]
    const key=team?'J':'E'
    return {state,site,self,duty:homeDefuseDuty(state,self),covering:coveringDefuse(state,site,self),
      hint:nearbyObjectiveHint(state,self,null,key)}
  }
  return {game,owner,cover,opponent,socket,place,tick,view,key:team?'J':'E'}
}

for(const team of [0,1])test('socket '+team+' changes covering and taking over on the next projected update',()=>{
  const {game,owner,cover,opponent,socket,place,tick,view,key}=fixture(team)
  const ready='Hold '+key+' · Defuse device'
  assert.equal(view(cover).hint,ready)
  assert.equal(view(cover).duty,'available')
  owner.input.interact=true
  tick()
  const frame=snapshotFrame(game)
  const friend=view(cover,frame),active=view(owner,frame),rival=view(opponent,frame)
  assert.equal(friend.covering,true)
  assert.equal(friend.duty,'cover')
  assert.equal(active.duty,'defusing')
  assert.equal(rival.duty,'')
  assert.equal(friend.hint,'Ally defusing · Cover the socket')
  assert.equal(friend.site.channel,null)
  assert.equal(active.site.channel.end-active.site.channel.start,5)
  assert.equal(active.covering,false)
  assert.equal(rival.site.channel,null)
  assert.equal(rival.covering,false)
  assert.equal(rival.site.fuseEnd,socket.fuseEnd)
  assert.ok(!rival.state.players.some(p=>p.team===team && p.siegeChannel==='defuse'))
  assert.ok(!rival.state.events.some(e=>e.type==='defuse_start'))
  assert.ok(!friend.hint.includes(owner.name))
  // This covering player can mute all cues, join after onset, or be beyond the hint disk.
  const silent={...friend.state,events:[]}
  assert.equal(coveringDefuse(silent,friend.site,friend.self),true)
  assert.equal(socketHint(silent,friend.site,friend.self,key),friend.hint)
  place(cover,3)
  assert.equal(view(cover).covering,true)
  assert.equal(view(cover).hint,'')
  place(cover,.96)
  seatPlayer(game,{playerId:cover.id,ack:12},true)
  assert.equal(view(cover).hint,friend.hint)
  cover.input.interact=true
  tick(35)
  assert.equal(socket.channel.playerId,owner.id)
  assert.equal(cover.siegeChannel,null)
  cover.input.interact=false
  owner.input.interact=false
  tick()
  assert.equal(view(cover).covering,false)
  assert.equal(view(cover).duty,'available')
  assert.equal(view(cover).hint,ready)
  assert.equal(view(cover).site.fuseEnd,friend.site.fuseEnd)
  cover.input.interact=true
  tick()
  assert.equal(socket.channel.playerId,cover.id)
  assert.equal(view(owner).hint,friend.hint)
  assert.equal(view(cover).covering,false)
  tick(319)
  assert.equal(socket.channel.playerId,cover.id)
  tick()
  assert.equal(socket.armedAt,null)
  assert.equal(view(owner).hint,'')
  assert.equal(view(owner).covering,false)
  assert.equal(view(cover).site.channel,null)
  assert.equal(view(cover).duty,'')
  assert.equal(game.events.filter(e=>e.type==='defused').length,1)
})

test('perspective, active site, lesson and result gates prevent stale or rival cover instructions',()=>{
  const {game,owner,cover,opponent,view,tick}=fixture(0)
  owner.input.interact=true;tick()
  const {state,site,self}=view(cover)
  for(const replacement of [
    {...site,armedAt:null}, {...site,team:opponent.team},
  ])assert.equal(coveringDefuse(state,replacement,self),false)
  for(const replacement of [
    {...state,phase:'ended',result:{winner:null}}, {...state,result:{winner:1}}, {...state,paused:true},
    {...state,lesson:{title:'Disarm the charge'}}, {...state,players:[]},
  ])assert.equal(coveringDefuse(replacement,site,self),false)
  for(const replacement of [{...state,phase:'ended',result:{winner:null}},
    {...state,result:{winner:1}},{...state,paused:true}])assert.equal(homeDefuseDuty(replacement,self),'')
  for(const replacement of [{...self,hp:0}, {...self,connected:false}])assert.equal(coveringDefuse(state,site,replacement),false)
  assert.equal(coveringDefuse(state,site,view(owner).self),false)
  seatPlayer(game,{playerId:owner.id,ack:12},false)
  assert.equal(view(cover).covering,false)
  assert.equal(view(cover).hint,'Hold E · Defuse device')
})
