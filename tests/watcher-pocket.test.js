import test from 'node:test'
import assert from 'node:assert/strict'
import { BUILDINGS, FOUNTAINS, LANDMARKS } from '../game/map.js'
import { nearbyObjectiveHint } from '../client/ui.js'
import { walkable } from '../game/bot-routes.js'
import { createRecoveryNavigation, resupplyChoice } from '../client/recovery-choice.js'

const station = {x:22.36040749966604, z:39.326322546943985}
const owner = {...station, id:'p0', team:0, hp:20, slot:'primary', deaths:1, primary:{id:'rifle',mag:18,reserve:0}}
const registered = LANDMARKS.find(site=>site.id==='watcher-3-bottom')
const watcher = {...registered,id:'site-'+registered.id,kind:'site',type:'watcher',owner:-1}
const state = {time:90,matchId:'pocket',phase:'live',observerId:'p0',structures:BUILDINGS.map(s=>({...s,hp:100})),events:[]}
const distance = (a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const key = action=>({recall:'Y',interact:'J'}[action])
const pinned = 'watcher:'+watcher.id

test('a ground connector reaches both destinations from the occupied jungle pocket',()=>{
  const s = {...state,field:[watcher]}
  assert.equal(walkable(owner,watcher,s.structures,owner.team),false)
  const nav = createRecoveryNavigation()
  for(const [selection,center,radius] of [[pinned,watcher,2.5],['fountain',FOUNTAINS[owner.team],7]]){
    const result=resupplyChoice(s,owner,key,nav,selection)
    assert.ok(result.route.points.length>=2)
    assert.ok(distance(result.route.destination,center)<=radius)
    assert.ok(result.route.points.every((p,i,points)=>walkable(i?points[i-1]:owner,p,s.structures,owner.team)))
    assert.ok(result.route.distance>0)
    if(selection==='fountain'){
      assert.match(result.text,/Radiant fountain buy zone · [0-9]+ m [NESW]+ · Stand still and hold Y for 6 s to Recall/)
      assert.match(resupplyChoice(s,{...owner,recallUntil:113},key,nav,selection).text,/Recall ready in 23 s/)
    }else assert.match(result.text,/South Watcher 3 · Claim to alert your team to nearby enemies/)
  }
})

test('public Watcher state can be read without a walking path, hidden contacts or supply stock',()=>{
  const noPath={route:()=>null}
  const opaque=(values,denied)=>new Proxy(values,{get(object,property){
    assert.ok(!denied.includes(property),'Unexpected field '+String(property))
    return object[property]
  }})
  const signal = opaque({type:'watcher_signal',site:watcher.id,team:0,t:89,ends:92},['actor','x','z'])
  for(const [site,events,expected] of [
    [{},[],/Claim to alert your team/],
    [{owner:0,activeUntil:94},[],/Allied Watcher active · 4 s left/],
    [{owner:0,activeUntil:94},[signal],/Enemy movement near Watcher · 4 s left/],
    [{owner:1,activeUntil:94},[signal],/Enemy Watcher active · 4 s left/],
    [{darkUntil:119.1},[signal],/Watcher dark · Claim available in 30 s/],
  ]){
    const lens=opaque({...watcher,...site},['charge','actors','contacts','detected','stock'])
    const s=opaque({...state,field:[lens],events},['players','creeps','pickups'])
    const result=resupplyChoice(s,owner,key,noPath,pinned)
    assert.equal(result.kind,'watcher')
    assert.equal(result.route,undefined)
    assert.match(result.text,expected)
    assert.match(result.text,/Walking route unavailable$/)
    assert.doesNotMatch(result.text,/\b\d+ m [NESW]+/)
    if(site.owner!==0)assert.doesNotMatch(result.text,/Enemy movement near/)
  }
  assert.equal(resupplyChoice({...state,field:[]},owner,key,noPath,pinned),null)
  assert.equal(resupplyChoice({...state,field:[watcher],observerId:'p8'},owner,key,noPath,pinned),null)
  assert.equal(resupplyChoice({...state,field:[watcher]}, {...owner,hp:0},key,noPath,pinned),null)
  const near=resupplyChoice({...state,field:[watcher]},{...owner,x:watcher.x,z:watcher.z},key,noPath,pinned)
  assert.equal(near.text,'Hold J · Claim Watcher (2 s) · Alerts your team to nearby enemies')
})

test('Spanish pinned and near Watcher guidance follows the same site state and the actual interact binding',()=>{
  const nav=createRecoveryNavigation()
  const s={...state,field:[watcher]}
  const selected=(site,events=[],route=nav)=>resupplyChoice({...s,field:[site],events},owner,key,route,pinned,{language:'es'})
  const distant=selected(watcher)
  assert.equal(distant.text,distant.route.distance+' m '+distant.route.bearing+' · Vigía sur 3 · Actívalo para alertar a tu equipo de enemigos cercanos')
  const noPath={route:()=>null}
  const active={...watcher,owner:owner.team,activeUntil:94}
  const signal={type:'watcher_signal',site:watcher.id,team:owner.team,t:89,ends:92}
  assert.equal(selected(active,[signal],noPath).text,'Movimiento enemigo cerca del vigía · 4 s restantes · Ruta a pie no disponible')
  for(const change of [{team:1},{site:'other'},{ends:s.time},{t:s.time+1}]){
    assert.equal(selected(active,[{...signal,...change}],noPath).text,'Vigía aliado activo · 4 s restantes · Ruta a pie no disponible')
  }
  const dark=selected({...active,darkUntil:s.time+1.1},[signal],noPath)
  assert.equal(dark.text,'Vigía inactivo · Disponible en 2 s · Ruta a pie no disponible')
  const near={...owner,x:watcher.x,z:watcher.z}
  const hint=(site,held=[])=>nearbyObjectiveHint({...s,field:[site]},{...near,equipmentInteractHeld:!!held.length},null,'J',held,'',null,'es')
  assert.equal(hint(watcher),'Mantén J · Activa el vigía (2 s) · Alerta a tu equipo de enemigos cercanos')
  assert.equal(hint({...active,owner:1},['J']),'Suelta J, luego mantén J · Desactiva el vigía')
  assert.equal(hint({...active,owner:1},['E','J']),'Suelta E + J, luego mantén E · Desactiva el vigía')
  for(const lock of [{phase:'ended'},{result:{}},{paused:true},{observerId:'p9'}]){
    assert.equal(resupplyChoice({...s,...lock},near,key,nav,pinned,{language:'es'}),null)
  }
})
