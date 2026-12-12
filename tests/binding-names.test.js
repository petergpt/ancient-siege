import assert from 'node:assert/strict'
import test from 'node:test'
import {bindingDefaults, bindingButtonName, bindingLabel} from '../client/weapon-controls.js'

test('every binding slot identifies its action, slot and assignment in both supported languages', () => {
  for (const lang of ['en','es']) {
    const names=new Set()
    for (const action of Object.keys(bindingDefaults)) {
      const keys=[bindingDefaults[action]].flat()
      const label=bindingLabel(action,lang)
      for (const index of [0,1]) {
        const code=keys[index], keycap=code?.replace(/^Key|^Digit/,'') || ''
        const name=bindingButtonName(action,index,code,keycap,false,lang)
        assert(name.startsWith(label+', '))
        assert(name.includes(lang==='en' ? (index?'alternate binding':'primary binding') : (index?'asignación alternativa':'asignación principal')))
        assert(name.includes(code ? lang==='en'?'assigned to ':'asignada a ' : lang==='en'?'unassigned':'sin asignar'))
        assert(!names.has(name)); names.add(name)
        assert(captureName(action,index,code,keycap,lang).startsWith(name))
      }
    }
    assert.equal(names.size,Object.keys(bindingDefaults).length*2)
  }
})

function captureName(action,index,code,key,lang) {
  const name=bindingButtonName(action,index,code,key,true,lang)
  assert(name.includes(lang==='es'?'Pulsa una tecla':'Press a key'))
  return name
}

test('assigned modifiers, mouse and wheel controls retain their physical meaning', () => {
  assert.match(bindingButtonName('crouch',0,'ControlLeft','Ctrl',false),/Crouch, primary binding, assigned to Left Control/)
  assert.match(bindingButtonName('fire',0,'Mouse0','LMB',false,'es'),/Disparar.*Botón izquierdo del ratón/)
  assert.match(bindingButtonName('nextWeapon',1,'WheelUp','Wheel ↑',false),/alternate binding, assigned to Wheel up/)
  assert.equal(bindingButtonName('crouch',1,'KeyK','K',false,'es'),'Agacharse, asignación alternativa, asignada a K')
})
