import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot,stepGame,setInput} from '../game/core.js'
import {FOUNTAINS,LANDMARKS,canStand,heightAt} from '../game/map.js'
import {sightClear} from '../game/combat.js'
import {createRecoveryNavigation,resupplyChoice,supplyPlinths,supplyStock} from '../client/recovery-choice.js'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function setup(team){
  const g=createGame({mode:'private',seed:600222697}),p=g.players[5*team]
  Object.assign(g,{time:27,phase:'live',nextWave:Infinity})
  for(const seat of g.players)seat.bot=false
  stepGame(g)
  p.sidearm.mag=p.sidearm.reserve=0
  const view=()=>{const s=snapshot(g,p.id);return [s,s.players.find(v=>v.id===p.id)]}
  return {g,p,view}
}
function move(p,pos){Object.assign(p,{x:pos.x,y:heightAt(pos.x,pos.z),z:pos.z})}
function face(p,site){
  p.yaw=Math.atan2(site.x-p.x,p.z-site.z)
  p.pitch=Math.atan2(site.y+.15-p.y-1.62,distance(site,p))
  Object.assign(p.input,{yaw:p.yaw,pitch:p.pitch})
}
function approach(g,p,site){
  for(let deg=0;deg<360;deg+=5){
    const a=deg*Math.PI/180,x=site.x+Math.cos(a)*7,z=site.z+Math.sin(a)*7,y=heightAt(x,z)
    if(canStand(x,z,.37,g.structures,p.team)&&sightClear(g,{x,y:y+1.62,z},{...site,y:site.y+.15}))return {x,z}
  }
  throw Error('no legal approach')
}
for(const team of [0,1]){
  test('both public plinths have separate single routes and remote charge is unknown for team '+team,()=>{
    const {g,p,view}=setup(team)
    for(const plinth of supplyPlinths){
      const site=g.field.find(f=>f.id===plinth.id),nav=createRecoveryNavigation()
      for(const charge of [0,1]){
        site.charge=charge
        const [s,me]=view(),choice=resupplyChoice(s,me,()=> 'T',nav,'supply:'+plinth.id)
        assert.equal(choice.route.id,site.id);assert.match(choice.text,/Stock unknown/);assert(!choice.text.includes('Touch'))
        assert(distance(choice.route.destination,site)<=1.3);assert(canStand(choice.route.destination.x,choice.route.destination.z,.37,g.structures,team))
      }
    }
    const shop=LANDMARKS.find(l=>l.kind==='shop'&&distance(l,FOUNTAINS[team])<15)
    assert(distance(shop,FOUNTAINS[team])>7)
    move(p,shop)
    const [s,me]=view(),choice=resupplyChoice(s,me,()=> 'T',createRecoveryNavigation(),'fountain')
    assert.equal(choice.route.id,'fountain-'+team);assert(distance(choice.route.destination,FOUNTAINS[team])<=7)
    move(p,FOUNTAINS[team]);const [s2,me2]=view()
    assert.match(resupplyChoice(s2,me2,()=> 'T',createRecoveryNavigation(),'fountain').text,/Inside 7 m/)
  })
  test('visible stock, real touch, exhausted control and concealed state for team '+team,()=>{
    const {g,p,view}=setup(team),plinth=supplyPlinths[team],site=g.field.find(f=>f.id===plinth.id)
    move(p,approach(g,p,site));face(p,site)
    let [s,me]=view();assert.equal(supplyStock(s,me,plinth),'Ammo available')
    assert.equal(supplyStock(s,{...me,flashUntil:g.time+1},plinth),'Stock unknown')
    assert.equal(supplyStock(s,{...me,yaw:me.yaw+Math.PI},plinth),'Stock unknown')
    assert.equal(supplyStock({...s,observerId:'other'},me,plinth),'Stock unknown')
    move(p,site);stepGame(g);assert.equal(p.sidearm.mag,0);assert.equal(p.sidearm.reserve,15);assert.equal(site.charge,0)
    ;[s,me]=view();assert.equal(supplyStock(s,me,plinth,{inCamera:()=>false}),'Empty')
    assert.equal(supplyStock({...s,events:s.events.map(e=>({...e,actor:'other'}))},me,plinth,{inCamera:()=>false}),'Stock unknown')
    const stale={...s,time:180,events:[{type:'rune_taken',effect:'supply',entity:site.id,actor:p.id,t:179.99}]}
    assert.equal(supplyStock(stale,me,plinth,{inCamera:()=>false}),'Stock unknown')
    move(p,approach(g,p,site));face(p,site);[s,me]=view()
    assert.equal(supplyStock({...s,events:[]},me,plinth),'Empty')
    const remote=supplyStock({...s,events:[]},me,plinth,{inCamera:()=>false})
    assert.equal(remote,'Stock unknown')
  })
}

test('the displayed route survives actual running inertia from the dry 7A54FD position',()=>{
  const {g,p,view}=setup(0),nav=createRecoveryNavigation()
  move(p,{x:-69.84193766720647,z:73.00755990969395})
  for(let tick=0;tick<64*40&&p.sidearm.reserve===0;tick++){
    if(tick%3===0){
      const [state,me]=view(),route=resupplyChoice(state,me,()=> 'T',nav,'supply:site-bounty-bottom').route
      assert(route,'guidance disappeared at '+p.x+', '+p.z)
      assert(setInput(g,p.id,{seq:p.input.seq+1,mz:1,yaw:Math.atan2(route.next.x-p.x,p.z-route.next.z),pitch:0}))
    }
    stepGame(g)
  }
  assert.equal(p.sidearm.mag,0);assert.equal(p.sidearm.reserve,15)
  assert(g.events.some(e=>e.type==='rune_taken'&&e.actor===p.id&&e.entity==='site-bounty-bottom'))
})
