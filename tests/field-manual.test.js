import test from 'node:test'
import assert from 'node:assert/strict'
import {fieldManual,wireFieldManual} from '../client/field-manual.js'
import {bindingDefaults} from '../client/weapon-controls.js'
import {buybackRules} from '../game/buyback.js'

const render=(options={})=>{
  const binds={...bindingDefaults,...options.binds}
  const primaryKey=key=>String([binds[key]].flat()[0]??'').replace(/^Key|^Digit/,'')
  return fieldManual({variant:'ancient-assault',primaryKey,...options,binds})
}
const plain=html=>html.replace(/<[^>]+>/g,'')

test('the manual links one labelled panel per tab and keeps practice outside every chapter',()=>{
  for(const topic of ['objective','squad','hero','movement','unknown']){
    const html=render({topic})
    const selected=topic==='unknown'?'objective':topic
    assert.equal((html.match(/role="tab"/g)??[]).length,4)
    assert.equal((html.match(/role="tabpanel"/g)??[]).length,4)
    assert.equal((html.match(/aria-selected="true"/g)??[]).length,1)
    for(const id of ['objective','squad','hero','movement']){
      const active=id===selected
      assert(html.includes('id="manual-tab-'+id+'" data-manual-topic="'+id+'" aria-controls="manual-page-'+id+'" aria-selected="'+active+'" tabindex="'+(active?'0':'-1')+'"'))
      assert(html.includes('id="manual-page-'+id+'" aria-labelledby="manual-tab-'+id+'"'+(active?'':' hidden')+'>'))
    }
    const footer=html.slice(html.lastIndexOf('</section>'))
    for(const mode of ['training','range','tour'])assert(footer.includes('data-start="'+mode+'"'))
    assert.match(footer,/data-panel="controls"/)
  }
  const live=render({playing:true})
  assert.doesNotMatch(live,/data-start=/)
  assert.match(live,/data-panel="controls"/)
})

test('each ruleset explains its own finish and an unresolved invitation never guesses',()=>{
  const assault=plain(render())
  assert.match(assault,/Destroy the Ancient/)
  assert.match(assault,/half health/)
  assert.match(assault,/dashed gold ring/)
  assert.match(assault,/Every fourth wave/)
  assert.match(assault,/900 CR/)
  assert.match(assault,/Level 4/)
  assert.match(assault,/Tormentor/)
  assert.doesNotMatch(assault,/Plant or defuse|Win on points/)
  const classic=plain(render({variant:'regular',binds:{interact:'KeyJ'}}))
  assert.match(classic,/Hold J for 4 s to plant or 5 s to defuse/)
  assert.match(classic,/35 s/)
  assert.doesNotMatch(classic,/Destroy the Ancient|dashed gold ring|reinforcement beacon/)
  const race=plain(render({variant:'tower-race'}))
  assert.match(race,/five minutes/)
  assert.match(race,/5 points/)
  assert.match(race,/Land the final hit on an enemy hero for 1/)
  assert.doesNotMatch(race,/tower kills add no points/)
  assert.doesNotMatch(race,/Ancient|Tormentor|defuse|dashed gold ring/)
  const invitation=plain(render({variant:undefined,invited:true}))
  assert.match(invitation,/host chooses the rules/)
  assert.doesNotMatch(invitation,/Plant or defuse|Destroy the Ancient|Win on points|Tormentor/)
  assert.match(render({variant:'loadout'}),/Loadout &amp; loot/)
  assert.match(render({variant:'lane-camp',lang:'es'}),/Carril y campamento/)
})

test('Spanish includes all topics, localized actions, mode guidance and the live overhead hint',()=>{
  const html=render({lang:'es'})
  assert.match(html,/lang="es"/)
  for(const label of ['Objetivo','Escuadra','Héroe','Movimiento','Destruye el Ancestro','Práctica de carril','Campo de tiro','Recorrido del mapa','Asignación de teclas','botiquín','baliza de refuerzo','Égida','Flechas','Inicio'])assert(html.includes(label),label)
  assert.match(html,/id="manual-arena-look"/)
  assert.doesNotMatch(html,/Key bindings|Lane drill|Escort the wave|Overhead camera|Choose talents/)
  assert.match(render({lang:'es',variant:'tower-race'}),/Carrera de torres/)
  assert.match(render({lang:'es',variant:'regular'}),/Planta o desactiva/)
})

test('rebound keys, occupied return shortcuts and missing bindings are reflected safely',()=>{
  const html=render({binds:{followLane:'KeyL',camera:'KeyK',map:'ArrowLeft',buy:[]}})
  assert.match(html,/At base, press <kbd>L<\/kbd>/)
  assert.match(html,/overhead with <kbd>K<\/kbd>/)
  assert.match(html,/map with <kbd>←<\/kbd>/)
  assert.match(html,/wave <kbd>U<\/kbd> or a post <kbd>N<\/kbd>/)
  assert.match(html,/data-unbound>Buy · unbound/)
  assert.match(plain(html),/Hold ↑ → ↓ to pan/)
  assert.doesNotMatch(html,/<kbd><\/kbd>/)
  const escaped=render({primaryKey:()=>'<b onclick="x">&'})
  assert.doesNotMatch(escaped,/onclick="x"/)
  assert.match(escaped,/&lt;b onclick=&quot;x&quot;&gt;&amp;/)
})

test('Buyback follows return pads, explains the locked destination and uses the current armory key in both guides',()=>{
  const {cost,delay,minSaved}=buybackRules
  for(const playing of [false,true])for(const lang of ['en','es']){
    const es=lang==='es'
    const chapter=render({playing,lang,binds:{buy:'KeyP'}}).split('id="manual-page-movement"')[1].split('</section>')[0]
    const title=(es?'Recompra · Fuente en ':'Buyback · Fountain in ')+delay+' s'
    assert(chapter.indexOf(es?'Sal más cerca':'Start closer')>=0)
    assert(chapter.indexOf(title)>chapter.indexOf(es?'Sal más cerca':'Start closer'))
    const row=chapter.slice(chapter.indexOf(title))
    const price=cost.toLocaleString(es?'es-ES':'en-US',{useGrouping:'always'})+' CR'
    assert.match(chapter,/\b(?:request it|solicítalo) <kbd>I<\/kbd>/)
    for(const token of es?['armería <kbd>P</kbd>','Gastar '+price,'fijas la Fuente','puesto avanzado','por plaza y partida','al menos '+minSaved+' s','equipo pedido','Égida']:
      ['armory <kbd>P</kbd>','Spend '+price,'locks in the fountain','forward pad','per seat per match','at least '+minSaved+' s','queued gear','Aegis'])assert(row.includes(token),token)
    for(const variant of [undefined,'regular','tower-race','lane-camp','loadout'])
      assert.doesNotMatch(render({variant,invited:!variant,lang,playing}),/Buyback|Recompra/)
  }
  assert.match(render({binds:{buy:[]}}),/Buyback · Fountain[^]*?data-unbound>Buy · unbound/)
})

test('the Assault objective links to the same battle cries and numbers in the home and match guides',()=>{
  for(const playing of [false,true]){
    const html=render({playing})
    assert.match(html,/data-manual-jump="squad" aria-controls="manual-page-squad"[^>]*><kbd>C<\/kbd> Battle cry/)
    const squad=html.split('id="manual-page-squad"')[1].split('</section>')[0]
    for(const token of ['data-cry-mark="rush"','data-cry-mark="guard"','Rush','Guard','level 1','18 s',
      '6.8 m/s','2 s','3 s','buildings','each troop get a shield','10 m','8 s','Middle mouse button',
      'Hold crouch','<kbd>ControlLeft</kbd> + <kbd>C</kbd>','<kbd>Z</kbd>','<kbd>Tab</kbd>'])assert(squad.includes(token),token)
    const es=render({playing,lang:'es'})
    for(const token of ['Grito de guerra','Carga','Guardia','nivel 1','6,8 m/s','Botón central del ratón',
      'súbditos aliados','escudo de 3 s','18 s','10 m','8 s'])assert(es.includes(token),token)
    assert.doesNotMatch(es,/Battle cry|Middle mouse button|Hold crouch|6\.8 m\/s/)
  }
  for(const variant of ['tower-race','lane-camp','regular','loadout',undefined]){
    for(const lang of ['en','es'])assert.doesNotMatch(render({variant,lang,invited:!variant}),/manual-jump|manual-cry|Battle cry|Grito de guerra/)
  }
})

test('the battle cry guide follows the crouch setting, alternative controls and missing assignments',()=>{
  const options={binds:{cry:['KeyP'],crouch:'KeyI',guard:'KeyU'},holdCrouch:false}
  const html=render(options)
  assert.match(html,/<kbd>P<\/kbd> Battle cry/)
  assert.match(html,/<kbd>I<\/kbd> → <kbd>P<\/kbd>/)
  assert.match(html,/Tap crouch first/)
  assert.match(html,/Bonus Rush[\s\S]*6 s to Rush once with <kbd>P<\/kbd> while standing.*drops your shield.*Normal recharge continues/)
  assert.match(html,/<kbd>U<\/kbd> in either stance/)
  assert.doesNotMatch(html,/<kbd>C<\/kbd>|Middle mouse|Hold crouch/)
  const es=render({...options,lang:'es'})
  assert.match(es,/Pulsa una vez para agacharte/)
  assert.match(es,/Carga extra[\s\S]*6 s para usar Carga una vez de pie con <kbd>P<\/kbd>.*escudo.*recarga normal continúa/)
  assert.match(es,/<kbd>U<\/kbd> en ambas posturas/)
  assert.doesNotMatch(es,/Botón central/)
  const onlyChord=render({binds:{guard:[]}})
  assert.match(onlyChord,/<kbd>ControlLeft<\/kbd> \+ <kbd>C<\/kbd>/)
  assert.doesNotMatch(onlyChord,/Middle mouse|Assign Guard|Guard directly · unbound/)
  const onlyDirect=render({binds:{cry:[],crouch:[]}})
  assert.match(onlyDirect,/Assign Rush/)
  assert.match(onlyDirect,/Middle mouse button/)
  assert.doesNotMatch(onlyDirect,/Hold crouch|<kbd>C<\/kbd>/)
  assert.match(render({binds:{guard:[],crouch:[]},lang:'es'}),/Asigna Guardia/)
})

test('arrow keys wrap tabs, the battle cry shortcut focuses Squad and paging stays inside the chapter',()=>{
  const pages={},handlers={},changes=[]
  let focused
  const buttons=['objective','squad','hero','movement'].map((id,i)=>{
    pages['#page-'+id]={hidden:i!==0,scrollTop:8,clientHeight:200}
    const attr={'aria-controls':'page-'+id,'aria-selected':String(i===0)}
    const button={dataset:{manualTopic:id},tabIndex:i?-1:0,getAttribute:k=>attr[k],setAttribute:(k,v)=>{attr[k]=v},
      closest:()=>button,focus:()=>{focused=button}}
    return button
  })
  const tabs={querySelectorAll:()=>buttons,addEventListener:(type,handler)=>{handlers[type]=handler}}
  const jump={dataset:{manualJump:'squad'},addEventListener:(type,handler)=>{handlers.jump=handler}}
  wireFieldManual({querySelector:key=>key==='.manual-tabs'?tabs:key==='[data-manual-jump]'?jump:pages[key],querySelectorAll:()=>[]},id=>changes.push(id))
  focused=buttons[0]
  const press=(key,extra={})=>{
    let prevented=false,stopped=false
    handlers.keydown({target:focused,key,preventDefault(){prevented=true},stopPropagation(){stopped=true},...extra})
    assert.equal(prevented,stopped)
    return prevented
  }
  assert(press('ArrowLeft'))
  assert.equal(focused,buttons[3])
  assert.equal(pages['#page-movement'].scrollTop,0)
  assert(press('PageDown'))
  assert.equal(pages['#page-movement'].scrollTop,170)
  assert(press('ArrowRight'))
  assert.equal(focused,buttons[0])
  assert(press('End'))
  assert(press('Home'))
  assert(!press('Escape'))
  assert(!press('Tab'))
  assert(!press('ArrowRight',{altKey:true}))
  handlers.click({target:buttons[2]})
  assert.deepEqual(changes,['movement','objective','movement','objective','hero'])
  assert.deepEqual(buttons.map(b=>b.tabIndex),[-1,-1,0,-1])
  assert.deepEqual(Object.values(pages).map(p=>p.hidden),[true,true,false,true])
  assert(press('Home'))
  handlers.jump()
  assert.equal(focused,buttons[1])
  assert.equal(changes.at(-1),'squad')
  assert.equal(pages['#page-squad'].scrollTop,0)
  assert.deepEqual(buttons.map(b=>b.tabIndex),[-1,0,-1,-1])
})

test('match progression explains shared play and the rebound armory entry in both languages',()=>{
  const en=plain(render({binds:{buy:'KeyP'}}))
  assert.match(en,/Wave clash · up to 25 XP/)
  assert.match(en,/once per friendly wave across all lanes until level 4/)
  assert.match(en,/Battle cry · up to 25 XP/)
  assert.match(en,/first cry that reaches a troop earns up to 25 XP/)
  assert.match(en,/face any direction.*moved 1 m.*battle cry in the last 8 s/)
  assert.match(en,/last hit earns 10 XP/)
  assert.match(en,/within 20 m, an allied finish earns you 5/)
  assert.match(en,/15 per different ally/)
  assert.match(en,/Press P to see your progress/)
  assert.match(en,/Level 3 pays 250 CR.*Level 4 pays 400 CR/)
  const es=plain(render({lang:'es',binds:{buy:'KeyU'}}))
  assert.match(es,/Choque de oleadas · hasta 25 XP/)
  assert.match(es,/Hasta llegar al nivel 4.*una vez por oleada aliada entre todos los carriles/)
  assert.match(es,/Grito de guerra · hasta 25 XP/)
  assert.match(es,/primer grito que alcance a un súbdito da hasta 25 XP/)
  assert.match(es,/mirar en cualquier dirección.*últimos 8 s.*avanzaste 1 m.*grito/)
  assert.match(es,/golpe final vale 10 XP/)
  assert.match(es,/15 por aliado distinto/)
  assert.match(es,/Pulsa U para ver tu progreso/)
  assert.match(es,/250 CR en el nivel 3.*nivel 4 da 400 CR/)
  assert.doesNotMatch(plain(render({variant:'loadout'})),/different ally|allied finish|Wave clash/)
})

test('the Race manual explains the shorter wait, armory binding and speed window in both languages',()=>{
  for(const lang of ['en','es']){
    const guide=plain(render({lang,variant:'tower-race',binds:{buy:'KeyP'}}));
    for(const phrase of lang==='es'?['Reapareces en 5 s','equipo con P','12 s','75 %','8 s']:
      ['You respawn in 5 s','Queue gear with P','12 s','+75%','8 s'])assert(guide.includes(phrase),phrase);
  }
  for(const variant of ['regular','loadout','ancient-assault','lane-camp']){
    assert.doesNotMatch(plain(render({variant})),/You respawn in 5 s/);
  }
})

test('practice help follows the drill and removes irrelevant objectives',()=>{
  for(const lang of ['en','es'])for(const mode of ['range','training','duel','tour']){
    const es=lang==='es',html=render({playing:true,variant:'regular',mode,lang})
    const titles=es?{duel:'Gana con 3 bajas',tour:'Visita seis lugares',range:'Agrupa los disparos',training:'Escolta la oleada'}:
      {duel:'First to 3 kills',tour:'Visit six landmarks',range:'Group your shots',training:'Escort the wave'}
    assert(plain(html).includes(titles[mode]))
    assert.equal((html.match(/role="tab"/g)??[]).length,2)
    assert.doesNotMatch(html,/data-start=|Roshan|Tormentor|Battle cry|Grito de guerra/)
    if(mode!=='training')assert.doesNotMatch(html,/plant|defuse|desactiv/i)
    if(mode==='duel')assert(html.includes(es?'suelta y vuelve a pulsar':'release and press again'))
  }
  const range=render({playing:true,mode:'range',variant:'regular',binds:{buy:'KeyP',fire:'KeyH'}})
  assert.match(plain(range),/Use P to change weapons/)
  assert.match(plain(range),/Fire with H/)
})

test('help leads with three steps and reveals advanced topics on demand',()=>{
  const html=render(),objective=html.split('<section role="tabpanel"')[1].split('</section>')[0]
  assert.equal((objective.match(/<h4>/g)??[]).length,3)
  assert.match(objective,/<details><summary>Follow the Vanguard<\/summary>/)
  assert.doesNotMatch(html,/>010</)
  for(const mode of ['duel','range','training','tour','practice']){
    const touch=render({mode,touch:true,playing:true,topic:'movement'})
    assert(touch.includes('gold trigger')&&touch.includes('Tap Walk'))
    const es=render({mode,touch:true,lang:'es',playing:true,topic:'movement'})
    assert(es.includes('gatillo dorado')&&es.includes('Toca Caminar'))
  }
})

test('Mid Rush has one-lane objectives, two champions and separate return rules in both languages',()=>{
  for(const lang of ['en','es']){
    const renderTopic=topic=>plain(render({variant:'tower-race',singleLane:true,lang,topic}))
    const start=renderTopic('objective')
    assert.match(start,lang==='en'?/Three minutes in Mid/:/Tres minutos en el centro/)
    assert.doesNotMatch(start,/five minutes|cinco minutos|lane rotates|carril rota/)
    assert.doesNotMatch(start,/select a lane to run|elige un carril para correr/)
    assert.match(start,lang==='en'?/side paths to flank/:/rutas laterales para flanquear/)
    assert.match(start,lang==='en'?/second Mid tower/:/segunda torre central/)
    assert.doesNotMatch(render({variant:'tower-race',singleLane:true,lang}),/class="manual-side"/)
    assert.match(render({variant:'tower-race',lang}),/class="manual-side"/)
    assert.match(render({variant:'ancient-assault',singleLane:true,lang}),/class="manual-side"/)
  }
})
