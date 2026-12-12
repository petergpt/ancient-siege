import test from 'node:test'
import assert from 'node:assert/strict'
import {assignBinding,bindingGroups} from '../client/binding-editor.js'
import {bindingDefaults,loadBindings} from '../client/weapon-controls.js'
import {settingsPanel,adjacentSettingsGroup,settingValue} from '../client/settings-panel.js'

test('the four binding groups expose each supported action exactly once',()=>{
  assert.deepEqual(bindingGroups.flatMap(([, ,actions])=>actions).sort(),Object.keys(bindingDefaults).sort())
})

test('a key swap preserves the previous table for undo and survives reload',()=>{
  const before=loadBindings()
  const {next,other}=assignBinding(before,'reload',0,'KeyE')
  assert.equal(other,'interact')
  assert.deepEqual(next.reload,['KeyE'])
  assert.deepEqual(next.interact,['KeyR'])
  assert.deepEqual(before,loadBindings())
  assert.deepEqual(loadBindings(next,2),next)
})

test('an empty slot cannot take a last key, but it may use a spare assignment',()=>{
  const before=loadBindings()
  before.knife.push('KeyC')
  before.cry=['KeyI']
  assert.deepEqual(assignBinding(before,'reload',1,'KeyW'),{error:'taken',other:'forward'})
  const next=assignBinding(before,'reload',1,'KeyC').next
  assert.deepEqual(next.knife,['Digit3'])
  assert.deepEqual(next.reload,['KeyR','KeyC'])
  assert.deepEqual(assignBinding(next,'reload',0,'KeyC').next.reload,['KeyC','KeyR'])
  assert.deepEqual(assignBinding(next,'reload',0,'').next.reload,['KeyC'])
  assert.equal(assignBinding(before,'forward',0,'').error,'last')
})

test('optional wheel bindings can be removed and never migrate to non-wheel actions',()=>{
  const before=loadBindings()
  const wheel=assignBinding(before,'nextWeapon',0,'WheelDown').next
  assert.equal(assignBinding(wheel,'forward',1,'WheelDown').error,'wheel')
  assert.equal(assignBinding(wheel,'nextWeapon',0,'KeyW').error,'taken')
  assert.deepEqual(assignBinding(wheel,'nextWeapon',0,'').next,before)
  assert.deepEqual(loadBindings(wheel,2),wheel)
})

test('the menu key cannot silently swap Escape into another action',()=>{
  const before=loadBindings()
  assert.equal(assignBinding(before,'pause',0,'KeyW').error,'taken')
  assert.equal(assignBinding(before,'forward',0,'Escape').error,'reserved')
  assert.equal(assignBinding(before,'forward',0,'Unidentified').error,'reserved')
  assert.deepEqual(assignBinding(before,'pause',1,'KeyP').next.pause,['Escape','KeyP'])
})

test('the selected settings tab is the only tab stop and arrows wrap in either direction',()=>{
  assert.equal(adjacentSettingsGroup('controls','ArrowLeft'),'access')
  assert.equal(adjacentSettingsGroup('access','ArrowDown'),'controls')
  assert.equal(adjacentSettingsGroup('display','Home'),'controls')
  assert.equal(adjacentSettingsGroup('audio','End'),'access')
  assert.equal(adjacentSettingsGroup('audio','Space'),null)
  for(const lang of ['en','es']){
    const html=settingsPanel({subtitleLanguage:lang},'audio','CAMERA','BINDINGS')
    assert.equal((html.match(/role="tab"/g)||[]).length,4)
    assert.equal((html.match(/role="tabpanel"/g)||[]).length,4)
    assert.equal((html.match(/aria-selected="true" tabindex="0"/g)||[]).length,1)
    assert.match(html,/aria-controls="pref-page-audio" aria-selected="true"/)
    assert.match(html,/CAMERA/)
    assert.match(html,/BINDINGS/)
    assert(html.indexOf('data-setting="subtitleLanguage"')<html.indexOf('role="tabpanel"'))
    const names=Array.from(html.matchAll(/data-setting="([^"]+)"/g),m=>m[1])
    assert.equal(names.length,new Set(names).size)
    assert.equal(names.length,30)
  }
  assert.equal(settingValue('scopeMultiplier',.65,'es'),'0,65×')
  assert.equal(settingValue('captionScale',1.5,'es'),'150%')
})
