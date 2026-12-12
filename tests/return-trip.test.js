import test from 'node:test'
import assert from 'node:assert/strict'
import {tickReinforcements} from '../game/combat.js'
import {createGame,stepGame,setInput,snapshot} from '../game/core.js'
import {FOUNTAINS,LANES,laneAt,heightAt} from '../game/map.js'
import {projectLane} from '../game/bot-routes.js'
import {createLaneTravel} from '../client/lane-travel.js'
import {returnChoices,returnWindow,returnPadOffer,returnBoard,sameReturnRoute} from '../client/return-destinations.js'
import {returnShortcuts,padShortcut,browseShortcut} from '../client/return-trip.js'
import {overheadAxes} from '../client/overhead-input.js'
import {bindingDefaults} from '../client/weapon-controls.js'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function setup(team=0){
  const g=createGame({mode:'practice',variant:'ancient-assault',seed:4417})
  for(const p of g.players)p.bot=false
  Object.assign(g,{phase:'live',time:80,tick:5120,nextWave:Infinity,mode:'practice',variant:'ancient-assault',
    matchId:'assault',waveFronts:[{},{}]})
  const me=g.players[team*5],ally=g.players[team*5+1]
  const tower=lane=>g.siegeLanes[team][lane].towers[0]
  const wave=lane=>{
    const t=tower(lane),road=LANES[lane]
    const point=laneAt(road,projectLane(road,t).progress+(team?-1:1)*15)
    return {id:'wave-'+lane,kind:'creep',type:'melee',hp:20,lane,team,...point,y:heightAt(point.x,point.z)}
  }
  const frame=()=>{
    const state={...snapshot(g,me.id),mode:g.mode,variant:g.variant,matchId:g.matchId}
    return [state,state.players.find(p=>p.id===me.id)]
  }
  Object.assign(me,{hp:0,deaths:1,respawnAt:89,reinforcement:{status:'selected',destination:'fountain',respawnAt:89}})
  const arrive=()=>{
    Object.assign(g,{time:89,tick:5696,observerId:me.id})
    tickReinforcements(g,1/64)
  }
  return {g,me,ally,frame,wave,tower,arrive}
}

test('a route can offer an optional faster start in either direction, with the fountain sprint included',()=>{
  for(const team of [0,1]){
    const {g,frame,wave}=setup(team)
    g.creeps=[wave('mid')]
    const [s,p]=frame()
    const choices=returnChoices(s,p)
    const plan={lanes:['top','mid','bottom'],forwardOpen:true,fountain:true}
    assert.equal(returnPadOffer(s,p,plan,null),null)
    for(const route of choices){
      const offer=returnPadOffer(s,p,plan,route)
      assert.equal(offer.lane,route.lane)
      assert.equal(offer.from,'fountain')
      const alternate={...p,reinforcement:{...p.reinforcement,destination:route.lane}}
      const shifted={...s,players:s.players.map(a=>a.id===p.id?alternate:a)}
      const next=returnChoices(shifted,alternate).find(r=>r?.id===route.id)
      assert.equal(offer.saved,route.seconds-next.seconds)
      assert(offer.saved>=3&&offer.saved<=16)
      assert.equal(returnPadOffer(s,p,null,route),null)
      assert.equal(returnPadOffer(s,p,{...plan,forwardOpen:false},route),null)
      assert.equal(returnPadOffer(s,p,{...plan,lanes:[]},route),null)
      assert.equal(returnPadOffer(s,p,plan,{...route,life:'old'}),null)
      assert.equal(returnPadOffer(s,p,plan,{...route,id:'gone'}),null)
      alternate.reinforcement.status='warned'
      assert.equal(returnPadOffer(shifted,alternate,{...plan,forwardOpen:false},null).lane,'fountain')
    }
  }
})

test('a wave behind the forward pad does not advertise a time saving',()=>{
  const {g,frame,wave}=setup()
  const near=wave('mid')
  Object.assign(near,laneAt(LANES.mid,13))
  g.creeps=[near]
  const [s,p]=frame(),[choice]=returnChoices(s,p)
  assert.equal(choice.id,near.id)
  assert.equal(returnPadOffer(s,p,{lanes:['mid'],forwardOpen:true,fountain:true},choice),null)
})

test('the optional pad shortcut respects all user bindings and both route shortcuts',()=>{
  assert.equal(padShortcut(bindingDefaults),'KeyP')
  assert.equal(padShortcut({fire:['KeyP','KeyI'],left:'KeyK',right:'KeyL'}),'Digit0')
  assert.equal(padShortcut({fire:['KeyP','KeyI'],left:['KeyU','Digit9'],right:'Digit0'}),undefined)
})

test('return suggestions use allied waves, public tower shields and only fresh team wave sightings',()=>{
  const {g,me,ally,wave,tower,frame}=setup()
  const post=tower('bottom')
  Object.assign(ally,{x:post.x+3,z:post.z,name:'Rowan'})
  g.creeps=[wave('top'),wave('bottom')]
  g.waveFronts[0].bottom={team:1,lane:'bottom',x:post.x+8,z:post.z,at:80,ends:80.75}
  const [s,p]=frame()
  assert.notEqual(s.observerId,me.id)
  const [escort,help]=returnChoices(s,p)
  assert.equal(escort.lane,'top')
  assert.equal(help.lane,'bottom')
  assert.equal(help.ally,'Rowan')
  assert(help.danger&&!help.exposed)
  assert(escort.seconds>0&&help.seconds>0)
  // An ally's first-person enemy draws are never evidence for the owner's route.
  s.players.push({...ally,id:'other',team:1})
  s.creeps.push({...wave('top'),id:'other-creep',team:1})
  s.time=81
  assert.equal(returnChoices(s,p)[1].danger,false)
  assert.equal(returnChoices(s,p)[0].danger,false)
  tower('mid').shieldOpen=true
  assert.equal(returnChoices(...frame())[1].lane,'mid')
  assert.equal(returnChoices(...frame())[1].exposed,true)
  assert.equal(returnChoices(...frame(),help)[1].lane,'bottom','a deliberate destination stays pinned')
})

test('a prepared route never moves on its own and is limited to one ordinary Assault return',()=>{
  const {g,me,frame,arrive}=setup()
  const [s,p]=frame(),travel=createLaneTravel()
  const post=returnChoices(s,p)[1]
  travel.prepareReturn(post)
  assert.equal(travel.steer(s,p),null)
  assert.equal(travel.lane,undefined)
  for(const patch of [{mode:'range'},{mode:'tour'},{variant:'tower-race'},{variant:'regular'},{variant:'loadout'},{delayed:true},{phase:'ended'},{result:{}},{observerId:'p8'}]){
    assert.deepEqual(returnChoices({...s,...patch},p),[])
  }
  p.reviveAt=s.time+2
  assert.equal(returnWindow(s,p),null)
  arrive()
  const [live,owner]=frame()
  assert.equal(returnWindow(live,owner),post.life)
  assert.equal(travel.steer(live,owner),null)
  assert.equal(travel.start({...live,matchId:'other'},owner),false)
  travel.prepareReturn(post)
  assert.equal(travel.start(live,owner),true)
  assert.equal(travel.lane,post.lane)
  assert(travel.steer(live,owner))
  assert(!travel.preference)
  travel.cancel()
  assert.equal(travel.steer(live,owner),null)
  assert.equal(returnWindow({...live,time:102},owner),null)
  me.x=FOUNTAINS[me.team].x+9
  assert.deepEqual(returnChoices(...frame()),[])
  assert.equal(g.players[0].input.seq,0)
})

test('forward-pad travel uses that road, changes to the actual fallback and drops perished objectives',()=>{
  const {g,me,tower,wave,frame,arrive}=setup(1)
  g.creeps.push(wave('top'),wave('mid'))
  me.reinforcement.destination='top'
  const [escort,post]=returnChoices(...frame())
  assert.equal(escort.lane,'top')
  assert.equal(post.lane,'top')
  me.reinforcement.destination='fountain'
  tower('top').shieldOpen=true
  const fromHome=returnChoices(...frame())[1]
  assert(fromHome.seconds>post.seconds)
  arrive()
  const travel=createLaneTravel()
  travel.prepareReturn(escort)
  assert(travel.start(...frame()))
  g.creeps.length=0
  assert.equal(travel.steer(...frame()),null,'stop instead of chasing a vanished wave')
  travel.prepareReturn(fromHome)
  assert(travel.start(...frame()))
  tower('top').hp=0
  assert.equal(travel.steer(...frame()),null,'stop if the named tower falls')
})

test('return shortcuts preserve custom bindings and existing J, B, Enter and weapon keys',()=>{
  assert.deepEqual(returnShortcuts(bindingDefaults),{wave:'KeyK',post:'KeyL'})
  const remapped=returnShortcuts({...bindingDefaults,forward:['KeyK','KeyU'],voice:'KeyL'})
  assert.deepEqual(remapped,{wave:'KeyN',post:'Digit7'})
  assert.equal(returnShortcuts({reserved:['KeyK','KeyL','KeyU','KeyN','Digit7','Digit8','Digit9']}).wave,undefined)
})

for(const team of [0,1])for(const lane of ['top','mid','bottom'])test('return run to '+lane+' tower uses measured travel time from team '+team,()=>{
  const {g,me,frame,arrive,tower}=setup(team)
  tower(lane).shieldOpen=true
  const choice=returnChoices(...frame())[1],travel=createLaneTravel()
  assert.equal(choice.lane,lane)
  travel.prepareReturn(choice)
  arrive()
  const start=g.time
  assert(travel.start(...frame()))
  for(let i=1;i<=1500;i++){
    const axes=travel.steer(g,me)
    if(!axes)break
    const yaw=Math.sin(g.time)
    assert(setInput(g,me.id,{...overheadAxes(axes.mx,axes.mz,yaw),yaw,seq:i}))
    stepGame(g);stepGame(g)
  }
  assert(distance(me,tower(lane))<10,JSON.stringify({lane,team,gap:distance(me,tower(lane))}))
  assert(Math.abs((g.time-start)-choice.seconds)<5,JSON.stringify({lane,team,ETA:choice.seconds,actual:g.time-start}))
})

test('the offered post stays on its key when danger changes and the new threat remains selectable',()=>{
  const {g,me,frame,wave,tower,arrive}=setup()
  const lead=wave('top'),fresh={...lead,id:'next',...laneAt(LANES.top,26)}
  g.creeps=[lead,fresh]
  const [escort,post]=returnChoices(...frame())
  assert.equal(escort.id,'next')
  assert(!escort.group.includes(lead.id))
  assert(escort.moving>escort.seconds)
  const next=post.lane==='bottom'?'mid':'bottom'
  tower(next).shieldOpen=true
  const board=returnBoard(...frame(),null,[escort,post])
  assert.equal(board.choices[1].lane,post.lane)
  assert.equal(board.options[1][0].lane,next)
  assert.equal(board.options[1][0].exposed,true)
  tower(post.lane).hp=0
  assert.equal(returnChoices(...frame(),null,[escort,post])[1].lane,next)
  const guide=createLaneTravel()
  guide.prepareReturn(escort);arrive()
  assert(guide.start(...frame()))
  g.creeps=[fresh]
  assert(guide.steer(...frame()),'losing a different wave does not cancel this escort')
  g.tick++
  g.creeps=[]
  assert.equal(guide.steer(...frame()),null)
  assert.equal(guide.notice.reason,'wave')
  assert.equal(guide.notice.owner,me.id)
})

test('a vanished post, wrong life, flash or pause never starts an unintended route',()=>{
  const {g,frame,tower,arrive}=setup()
  const ticket=returnChoices(...frame())[1]
  arrive()
  const guide=createLaneTravel()
  const [s,p]=frame()
  for(const patch of [{paused:true},{phase:'ended'},{result:{}},{variant:'regular'}]){
    guide.prepareReturn(ticket)
    assert(!guide.start({...s,...patch},p))
  }
  p.flashUntil=s.time+1
  guide.prepareReturn(ticket)
  assert(!guide.start(s,p))
  p.flashUntil=0
  p.deaths++
  guide.prepareReturn(ticket)
  assert(!guide.start(s,p))
  tower(ticket.lane).hp=0
  guide.prepareReturn(ticket)
  assert(!guide.start(...frame()))
  assert.equal(guide.steer(g,g.players[0]),null)
})

test('visible danger stops a return route immediately without leaving a queued movement',()=>{
  const {frame,arrive}=setup()
  const ticket=returnChoices(...frame())[1]
  const guide=createLaneTravel()
  guide.prepareReturn(ticket);arrive()
  const [s,p]=frame()
  assert(guide.start(s,p))
  const enemy={team:1,id:'visible',hp:100,x:p.x+17,z:p.z}
  assert.equal(guide.steer({...s,players:[...s.players,enemy]},p),null)
  assert.equal(guide.notice.reason,'danger')
  assert.equal(guide.preference,null)
  assert.equal(guide.steer(s,p),null)
})

for(const team of [0,1])test('a moving escort closes the last bend to the actual friendly group on team '+team,()=>{
  const {g,me,frame,arrive,tower}=setup(team)
  const lane=team?'bottom':'top',path=LANES[lane],sign=team?-1:1
  const base=projectLane(path,tower(lane)).progress
  const unit={id:'moving-escort',kind:'creep',type:'melee',hp:80,team,lane}
  const guide=createLaneTravel()
  const update=seconds=>Object.assign(unit,laneAt(path,base+sign*Math.min(9,seconds*2.8-39),-6))
  const view=()=>({...g,creeps:[{...unit}]})
  update(0)
  const [s,p]=frame()
  s.creeps=[{...unit}]
  guide.prepareReturn(returnChoices(s,p)[0])
  arrive()
  const [live,owner]=frame()
  live.creeps=s.creeps
  assert(guide.start(live,owner))
  for(let i=1;i<=1400;i++){
    update(g.time-89)
    const axes=guide.steer(view(),me)
    if(!axes)break
    const yaw=Math.cos(g.time)
    assert(setInput(g,me.id,{...overheadAxes(axes.mx,axes.mz,yaw),yaw,seq:i}))
    stepGame(g);stepGame(g)
  }
  assert.equal(guide.notice?.reason,'joined')
  assert(distance(me,unit)<6.1)
})

test('a confirmed Bottom response retires the saved Mid return before either a HUD paint or the next J',()=>{
  const {frame,arrive,tower}=setup()
  tower('mid').shieldOpen=true
  const saved=returnChoices(...frame())[1]
  assert.equal(saved.lane,'mid')
  const guide=createLaneTravel()
  guide.prepareReturn(saved)
  arrive()
  const [s,p]=frame()
  const {x,z}=tower('bottom')
  s.counterRoute={kind:'defend',lane:'bottom',x,z,wave:4,until:140}
  assert.equal(returnWindow(s,p),null)
  assert.deepEqual(returnChoices(s,p,saved),[])
  assert.equal(guide.steer(s,p),null)
  assert(guide.start(s,p))
  assert.equal(guide.lane,'bottom')
  assert.equal(guide.preference,null)
  assert(guide.steer(s,p))
  assert.equal(guide.steer({...s,siegePlan:{launched:[null,{wave:4,applied:false}]}},p),null)
  assert.equal(guide.lane,undefined)
  assert.equal(guide.preference,null)
})

test('an expired response or unrelated squad call cannot discard a deliberate return choice',()=>{
  const {frame,arrive,tower}=setup()
  assert.equal(returnWindow(null,null),null)
  tower('mid').shieldOpen=true
  const saved=returnChoices(...frame())[1]
  arrive()
  const [s,p]=frame(),{x,z}=tower('bottom')
  s.counterRoute={kind:'defend',lane:'bottom',x,z,until:s.time}
  s.squadOrder={...s.counterRoute,until:140}
  const guide=createLaneTravel()
  guide.prepareReturn(saved)
  assert.equal(returnWindow(s,p),saved.life)
  assert(guide.start(s,p))
  assert.equal(guide.lane,'mid')
})

test('a queued return is opt-in, cancellable, consumed once and scoped to the selected life',()=>{
  const {frame,arrive}=setup()
  const post=returnChoices(...frame())[1],guide=createLaneTravel()
  guide.prepareReturn(post)
  assert.equal(guide.returnRun,false)
  guide.toggleReturnRun()
  assert(guide.returnRun)
  assert.equal(guide.steer(...frame()),null)
  guide.toggleReturnRun()
  assert(!guide.returnRun)
  guide.toggleReturnRun()
  guide.clearReturnRun()
  assert(!guide.returnRun)
  assert.equal(guide.preference,post)
  guide.toggleReturnRun()
  guide.prepareReturn(null)
  assert(!guide.returnRun)
  guide.prepareReturn(post)
  guide.toggleReturnRun()
  arrive()
  const [s,p]=frame()
  assert(!guide.takeReturnRun({...s,matchId:'old'},p))
  assert(!guide.takeReturnRun(s,p))
  guide.toggleReturnRun()
  assert(guide.takeReturnRun(s,p))
  assert(!guide.takeReturnRun(s,p))
  assert(guide.start(s,p))
  assert(guide.steer(s,p))
})

test('a fresh group never inherits the queued run, even if it overtakes on the same road',()=>{
  const {frame,g,wave,arrive}=setup()
  const first=wave('mid'),mate={...first,id:'mate'},next={...first,id:'next',...laneAt(LANES.mid,31)}
  g.creeps=[first,mate]
  const saved=returnChoices(...frame())[0]
  g.creeps=[mate,next]
  const live=returnChoices(...frame(),saved)[0]
  assert(sameReturnRoute(saved,live))
  assert.deepEqual(live.group,['mate'])
  g.creeps=[next]
  assert(!sameReturnRoute(saved,returnChoices(...frame(),saved)[0]))
  const guide=createLaneTravel()
  guide.prepareReturn(saved);guide.toggleReturnRun();arrive()
  assert(guide.takeReturnRun(...frame()))
  assert(!guide.start(...frame()))
  assert.equal(guide.lane,undefined)
  assert.equal(guide.steer(...frame()),null)
})

test('joined wave is offered first, ahead of nearer waves, with an estimate allowing for its head start',()=>{
  const {frame,wave}=setup()
  const [s,p]=frame()
  const marked={...wave('top'),wave:9,...laneAt(LANES.top,38)}
  const near={...marked,wave:10,id:'near',...laneAt(LANES.top,20)}
  s.creeps=[near,marked,wave('mid')]
  s.squadCall={actor:'other',joined:[p.id],until:s.time+10,lane:'top',rally:9}
  const board=returnBoard(s,p)
  assert.equal(board.choices[0].id,marked.id)
  assert.equal(board.choices[0].rally,true)
  const later=returnChoices({...s,time:s.time+8},p)
  assert(board.choices[0].moving>later[0].moving)
  s.squadCall.joined=[]
  assert.equal(returnBoard(s,p).rally,null)
  assert.equal(returnBoard(s,p).options[0].find(r=>r.lane==='top').id,near.id)
})

test('browsing leaves every existing binding and the three return shortcuts available',()=>{
  assert.equal(browseShortcut(bindingDefaults),'KeyI')
  assert.equal(browseShortcut({...bindingDefaults,buy:'KeyI',voice:'Digit0'}),'Digit9')
  assert.equal(browseShortcut({used:['KeyI','Digit0','Digit9','Digit8']}),undefined)
})

test('adjacent horns stay distinct when their troops bunch together',()=>{
  const {frame,wave}=setup()
  const [s,p]=frame(),unit=wave('mid')
  s.creeps=[{...unit,id:'a',wave:4},{...unit,id:'b',wave:5}]
  const saved=returnChoices(s,p)[0]
  assert.deepEqual(saved.group,['a'])
  s.creeps.shift()
  assert(!sameReturnRoute(saved,returnChoices(s,p,saved)[0]))
})

test('the same road can offer a much earlier regroup without changing the existing key',()=>{
  const {g,frame,wave}=setup()
  const lead={...wave('bottom'),wave:5}
  g.creeps=[lead]
  const first=returnChoices(...frame())
  const fresh={...lead,id:'fresh',wave:6,...laneAt(LANES.bottom,28)}
  g.creeps.push(fresh)
  const board=returnBoard(...frame(),null,first)
  assert.equal(board.choices[0].id,lead.id)
  assert.equal(board.faster.id,fresh.id)
  assert(board.faster.moving+3<=board.choices[0].seconds)
  const swapped=returnBoard(...frame(),null,[board.faster])
  assert.equal(swapped.choices[0].id,fresh.id)
  assert(swapped.options[0].some(r=>r.id===lead.id))
})
