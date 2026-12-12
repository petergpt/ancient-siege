import test from 'node:test'
import assert from 'node:assert/strict'
import {operatorPicker,navigateProfile} from '../client/operator-picker.js'
import {signatureDescription} from '../client/hero-signatures.js'
import {talentChoices} from '../client/hero-talents.js'
import {reinforcementDescription} from '../client/reinforcements.js'
import {assaultThresholds,assaultRewards} from '../game/hero-talents.js'

test('each Assault opening pairs a level-one role action with a named cry in both languages',()=>{
  const examples={
    scout:[/eye.*marks.*Rush/,/ojo.*marcas.*Carga/],
    warden:[/chime.*flank.*Rush/,/alarma.*flanco.*Carga/],
    quartermaster:[/satchel.*refill.*Guard.*tower takes aim/,/bolsa.*reabastecen.*Guardia.*torre apunte/],
    medic:[/Rush.*4 s.*3 m.*dressing.*without firing/,/Carga.*4 s.*3 m.*vendaje.*sin disparar/],
    trickster:[/echo.*false steps.*Rush/,/eco.*pasos falsos.*Carga/]
  }
  const roles=Object.fromEntries(Object.keys(examples).map(role=>[role,['R','D']]))
  for(const [role,plays] of Object.entries(examples))for(const es of [false,true]){
    const html=operatorPicker({mode:'practice',team:0,role,backupRoles:[],variant:'ancient-assault'},roles,es?'es':'en',String,()=>'',{tool:'F3'})
    const opening=html.match(/id="level-detail-1">.*?<p>(.*?)<\/p>/)[1]
    assert.match(opening,plays[Number(es)])
    assert.doesNotMatch(opening,/\b[QBV]\b/)
  }
})

test('profile previews every Assault level, role and binding from the current rules in both languages',()=>{
  const roles=Object.fromEntries(['scout','warden','medic','quartermaster','trickster'].map(role=>[role,['R','D']]))
  for(const role of Object.keys(roles))for(const es of [false,true]){
    const show=variant=>operatorPicker({mode:'practice',team:0,role,backupRoles:[],variant},roles,es?'es':'en',String,()=>'',{tool:'F3',buy:'F5'})
    const page=show('ancient-assault')
    for(const [index,xp] of assaultThresholds.entries()){
      assert(page.includes('for="preview-'+(index+1)+'"'))
      assert(page.includes('class="play-'+(index+1)+'"'))
      assert(page.includes('>'+xp+' XP<'))
      assert(page.includes('aria-describedby="level-detail-'+(index+1)+'"'))
      assert(page.includes('id="level-detail-'+(index+1)+'"'))
    }
    assert.match(page,es?/2<\/span> Talentos/:/2<\/span> Talents/)
    const second=page.match(/id="level-detail-2">([\s\S]*?)<\/div>/)[1]
    assert.match(second,es?/oleada.*grito.*primera vez/:/wave clash.*battle cry.*first time/)
    assert(second.includes('+'+assaultRewards.wave+' XP')&&second.includes('+'+assaultRewards.rally))
    assert.equal(assaultRewards.wave+assaultRewards.rally,assaultThresholds[1])
    assert(page.includes('<kbd>F3</kbd>')&&page.includes('<kbd>F5</kbd>'))
    assert(page.includes(signatureDescription(role,es)))
    assert(page.includes(reinforcementDescription(es)))
    for(const c of talentChoices(role,5,es).choices)for(const v of c.values)assert(page.includes('<td>'+v+'</td>'))
    assert(!show('tower-race').includes('preview-level'))
  }
})

test('each faction keeps a complete labelled roster, one selection and all four backups',()=>{
  const roles={scout:['Finch','Rook'],warden:['Lock','Latch'],quartermaster:['Pack','Mule'],medic:['Patch','Stitch'],trickster:['Cue','Echo']}
  for(const team of [0,1]){
    const page=operatorPicker({mode:'private',team,role:'medic',difficulty:'veteran',name:'A & B',
      backupRoles:['scout','trickster','warden','quartermaster'],variant:'tower-race'},
      roles,'es',s=>s.replaceAll('&','&amp;'),()=>'',{tool:'F3'})
    assert.equal(page.match(/aria-controls="operator-ability"/g).length,5)
    assert.equal(page.match(/aria-describedby="ability-summary"/g).length,1)
    assert.equal(page.match(/data-role-rank=/g).length,4)
    assert(page.includes('aria-label="'+roles.medic[team]+', Médico"'))
    assert(page.includes('value="A &amp; B"'))
    assert(page.includes('value="veteran" selected'))
    assert(page.includes('<kbd>F3</kbd> Vendaje'))
    assert(!page.includes('preview-level'))
  }
})

test('profile arrows wrap in their own row, focus before choosing and leave ordinary Tab untouched',()=>{
  const log=[]
  const buttons=[0,1,2].map(i=>({focus:()=>log.push('focus '+i),click:()=>log.push('pick '+i),
    closest:s=>s.includes('.operator-grid')?{querySelectorAll:()=>buttons}:null}))
  const press=(i,key,extra)=>navigateProfile({target:buttons[i],key,...extra,preventDefault(){},stopImmediatePropagation(){}})
  press(0,'ArrowLeft');press(2,'ArrowRight');press(1,'Home');press(1,'End')
  press(0,'Tab');press(1,'ArrowLeft',{altKey:true})
  assert.deepEqual(log,['focus 2','pick 2','focus 0','pick 0','focus 0','pick 0','focus 2','pick 2'])
})

test('assigned factions show both callsigns without exposing untranslated role notes or promising a side',()=>{
  const roles={scout:['Finch','Rook','English-only legacy note']}
  const page=operatorPicker({mode:'unranked',team:1,role:'scout',backupRoles:[],variant:'ancient-assault'},roles,'es',String,()=>'')
  assert(page.includes('Finch / Rook'))
  assert(page.includes('Explorador'))
  assert(!page.includes('English-only legacy note'))
  assert(!page.includes('data-team='))
  assert(!page.includes('bot-difficulty'))
})

import {routeHeading,centerKeyLabel} from '../client/overhead-look.js'
test('face path uses only the next five metres and respects keys already bound',()=>{
  const p={x:0,z:0}
  assert.equal(routeHeading(p,[]),null)
  assert.equal(routeHeading(p,[p]),null)
  assert.equal(routeHeading(p,[{x:5,z:0},{x:5,z:40}]),Math.PI/2)
  assert.equal(routeHeading(p,[{x:0,z:-2},{x:5,z:-2}]),Math.atan2(3,2))
  assert.equal(centerKeyLabel({},false),'Home')
  assert.equal(centerKeyLabel({tool:['Home']},true),'Fin')
  assert.equal(centerKeyLabel({tool:['Home','End'],chat:'Numpad5'},false),undefined)
})
