import test from 'node:test'
import assert from 'node:assert/strict'
import {touchLabel} from '../client/touch-controls.js'
import {fieldManual} from '../client/field-manual.js'
import {createLossDisplay} from '../client/death-report.js'
import {shopApproachHint} from '../client/armory-navigation.js'
import {bindingDefaults} from '../client/weapon-controls.js'
import {FOUNTAINS} from '../game/map.js'

test('touch instructions use the visible action labels in both languages and omit desktop camera and keyboard directions',()=>{
  for(const lang of ['en','es']){
    const es=lang==='es'
    for(const variant of ['tower-race','ancient-assault','regular']){
      const html=fieldManual({variant,touch:true,playing:true,lang,binds:bindingDefaults,
        primaryKey:k=>touchLabel(k,es)??'UnsupportedKey'})
      assert.match(html,es?/Pellizca para ampliar/:/Pinch to zoom/)
      assert.match(html,es?/Toca el marcador/:/Tap the score/)
      assert.match(html,es?/Toca Q/:/Tap Q/)
      assert.match(html,es?/Tienda/:/Shop/)
      if(variant==='ancient-assault')assert.match(html,es?/Toca Guardia/:/Tap Guard/)
      assert.doesNotMatch(html,/UnsupportedKey|manual-arena-look|Right-click|Key bindings|Asignación de teclas|Scroll to zoom/)
    }
  }
})

test('crossing the fountain boundary on touch gives a short bearing and keeps the desktop shortcut on desktop',()=>{
  const player={...FOUNTAINS[0],team:0,x:FOUNTAINS[0].x+9}
  assert.equal(shopApproachHint({},player,'Shop','Recall','en',true),'Shop · 2 m W')
  assert.equal(shopApproachHint({},player,'Tienda','Volver','es',true),'Tienda · A 2 m al O')
  assert.match(shopApproachHint({},player,'P','X','en'),/P armory$/)
})

test('an open death recap switches between touch and desktop hints without dropping the original damage details',()=>{
  const nodes={}
  const get=id=>nodes[id]??=( {dataset:{},setAttribute(name,value){this[name]=value}} )
  const display=createLossDisplay(get)
  const state={matchId:'test',time:30,phase:'live'}
  const point={x:0,z:0,heading:0}
  const p={hp:0,deaths:1,id:'p1',team:0,deathRecap:{at:29,span:1,hits:1,damage:41,finalDamage:41,
    first:point,fallen:point,kind:'rifle',attack:'Gunfire',bearing:'ahead'}}
  for(const touch of [true,false,true]){
    assert.ok(display.show(state,p,false,'Tab','M',touch))
    const summary=get('damage-summary')
    assert.match(summary.innerHTML,/41 HP/)
    assert.match(summary['aria-label'],/Damage details/)
    assert.equal(summary.innerHTML.includes('Alt+I'),!touch)
    assert.equal(summary.title.includes('Alt+I'),!touch)
    assert.equal(get('loss-history').innerHTML.includes('Tab'),!touch)
  }
})
