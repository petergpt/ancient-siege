import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,stepGame,setInput} from '../game/core.js'
import {TOUR_ROUTES} from '../game/map.js'
import {SIEGE_RULES} from '../game/siege.js'
import {lessonGuide} from '../client/lesson-guide.js'
import {tourLeg,lessonPoint,placeMarker} from '../client/lesson-marker.js'

const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function start(mode,team){
  const g=createGame({mode,seed:243}),p=g.players[team*5]
  p.bot=false
  stepGame(g)
  const act=(input={})=>{
    setInput(g,p.id,{seq:p.input.seq+1,yaw:p.yaw,pitch:0,...input})
    stepGame(g)
  }
  const heading=t=>Math.atan2(t.x-p.x,p.z-t.z)
  function shoot(){
    const target=g.players.find(q=>q.id===g._practice.target)
    for(let i=0;i<128&&g.lesson.step===2;i++)
      act({yaw:heading(target),pitch:Math.atan2(target.y+1.25-p.y-1.62,gap(p,target)),fire:true})
    assert.equal(g.lesson.step,3)
  }
  return {g,p,act,heading,shoot}
}

for(const team of [0,1]){
  test('straight ahead reaches the first firing line and a slow first shot leaves a safe escort on team '+team,()=>{
    const {g,p,act,heading,shoot}=start('training',team)
    for(let i=0;i<150&&g.lesson.step===1;i++)act({mz:1})
    assert.equal(g.lesson.step,2)
    for(let i=0;i<64*20;i++)act()
    shoot()
    const mark=g.lesson.goal
    assert(gap(mark,g._practice.threat)>SIEGE_RULES.towerRange+1)
    for(let i=0;i<64*18&&g.lesson.step===3;i++){
      act(gap(p,mark)>1?{yaw:heading(mark),mz:1}:{})
      assert(p.hp>0)
    }
    assert.equal(g.lesson.step,4)
    assert(g.events.some(e=>e.type==='training_escort'&&e.creeps>0))
  })

  test('dying during the escort returns to a nearby checkpoint with the rifle on team '+team,()=>{
    const {g,p,act,shoot}=start('training',team)
    for(let i=0;i<150&&g.lesson.step===1;i++)act({mz:1})
    shoot()
    const mark=g.lesson.goal
    g.damage(p,150,g._practice.threat)
    assert(p.hp<=0)
    for(let i=0;i<64*18&&!g.lesson.transferTick;i++)act()
    assert.equal(g.lesson.step,3)
    assert(g.lesson.transferTick)
    assert.equal(p.weapon,'rifle')
    assert(gap(p,mark)<11)
    assert.equal(p.deaths,1)
  })

  test('the tour can be completed with a new heading just three times a second on team '+team,()=>{
    const {g,p,act,heading}=start('tour',team)
    let yaw=p.yaw
    const steps=new Set()
    for(let i=0;i<64*140&&!g.result;i++){
      if(i%22===0)yaw=heading(g.lesson.goal)
      steps.add(g.lesson.step)
      act({yaw,mz:1})
    }
    assert.equal(steps.size,6)
    assert.equal(g.result?.reason,'Map tour complete')
  })

  test('the map starts at the current bend and limits recovery instructions to the known turn on team '+team,()=>{
    const path=TOUR_ROUTES[team][1]
    const state={mode:'tour',lesson:{step:2,goal:path[2]}}
    assert.deepEqual(tourLeg(state,{team}),path.slice(2))
    state.lesson.goal={x:0,z:0}
    assert.deepEqual(tourLeg(state,{team}),[state.lesson.goal])
  })
}

test('only active private lessons show markers, and a safely held escort marker yields to the cue',()=>{
  const me={hp:100,x:1,z:0},goal={x:0,z:0}
  const state={mode:'training',phase:'live',lesson:{step:3,title:'Escort the wave',goal}}
  assert.equal(lessonPoint(state,me),undefined)
  assert.match(lessonGuide(state,me,()=>'', 'es',true).text,/Espera aquí/)
  assert.match(lessonGuide(state,me,()=>'').text,/Hold here/)
  me.x=10
  assert.equal(lessonPoint(state,me),goal)
  for(const patch of [{result:{}},{mode:'range'},{mode:'practice'},{mode:'private'},{phase:'ended'}])
    assert.equal(lessonPoint({...state,...patch},me),undefined)
  assert.equal(lessonPoint(state,{...me,hp:0}),undefined)
})

test('the rendered pointer stays clear of the crosshair, indicates the side behind and separates a second option',()=>{
  const front={x:0,y:0,z:.5}
  for(const [w,h] of [[1280,720],[720,450],[320,568]]){
    const point=(turn,blue=false)=>placeMarker(front,turn,w,h,false,true,blue)
    assert(point(0).y<=h/2-36)
    assert.equal(point(2).edge,'right')
    assert.equal(point(-2).edge,'left')
    assert(point(2,true).y-point(2).y>=40)
  }
  for(const turn of [-2,2]){
    const icon=placeMarker(front,turn,720,450,false,false,true,true)
    assert(icon.x>145&&icon.x<565,'touch controls need room on both sides')
  }
})

for(const team of [0,1])test('time to read, a real five-second disarm and a recoverable final choice on team '+team,()=>{
  const {g,p,act,heading,shoot}=start('training',team)
  for(let i=0;i<150&&g.lesson.step===1;i++)act({mz:1})
  shoot()
  for(let i=0;i<64*18&&g.lesson.step===3;i++){
    const goal=g.lesson.goal
    act(gap(p,goal)>1?{yaw:heading(goal),mz:1}:{})
  }
  assert.equal(g.lesson.step,4)
  for(let i=0;i<64*6&&g.lesson.step===4;i++)act({interact:true})
  assert.equal(g.lesson.step,5)
  for(let i=0;i<64*45;i++)act()
  assert.equal(g.result,null)
  assert.equal(g.lesson.step,5)
  const began=g.time
  for(let i=0;i<64*6&&g.lesson.step===5;i++)act({interact:true})
  assert(g.time-began>=5)
  assert.equal(g.lesson.step,6)
  const fork={x:p.x,z:p.z}
  for(let i=0;i<64*60;i++)act()
  assert.equal(g.lesson.title,'Call the rotation')
  assert.equal(p.deaths,0)
  assert.equal(p.hp,100)
  assert(gap(p,fork)<.2)
  assert(g._practice.readingAt)
  for(let i=0;i<45;i++)act({yaw:heading(g.lesson.goal),mz:1})
  assert(!g._practice.readingAt)
  g.damage(p,200,g.players.find(q=>q.team!==team))
  assert(p.hp<=0)
  const before=g.lesson.transferTick
  for(let i=0;i<64*18&&g.lesson.transferTick===before;i++)act()
  assert.equal(p.deaths,1)
  assert.equal(p.weapon,'rifle')
  assert(gap(p,fork)<.2)
  assert.equal(g.lesson.title,'Call the rotation')
  act()
  const pit=team===0
  for(let i=0;i<64*55&&!g.result;i++){
    const goal=pit?g.lesson.goal:g._practice.tower
    act({yaw:heading(goal),mz:g._practice.stage===5?1:0})
  }
  assert.equal(g._practice.choice,pit?'pit':'tower')
  assert.match(g.result?.reason??'',/Training complete/)
})

test('touch rotation offers compact directions in both languages without keyboard prompts',()=>{
  for(const language of ['en','es']){
    const state={mode:'training',lesson:{title:'Call the rotation',step:6,goal:{x:1,z:-1}},structures:[{team:0,lane:'mid',tier:1,x:12,z:10}]}
    const guide=lessonGuide(state,{x:0,z:0,yaw:0,team:0},()=> 'KeyM',language,true)
    assert.equal(guide.text.split('\n').length,3)
    assert.match(guide.text,/◇ Roshan/)
    assert.match(guide.text,language==='es'?/Toca el minimapa/:/Tap the minimap/)
    assert.doesNotMatch(guide.text,/KeyM/)
  }
})
