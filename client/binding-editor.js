import {acceptsWheel,bindingButtonName,bindingLabel,loadBindings,wheelBinding} from './weapon-controls.js'

export const bindingGroups = [
  ['Movement','Movimiento',['forward','back','left','right','jump','walk','crouch','followLane','recall']],
  ['Actions','Acciones',['interact','tool','cry','guard','recover','useItem','utility1','utility2','throw','drop']],
  ['Equipment','Equipo',['fire','scope','reload','primary','sidearm','knife','lastGun','nextWeapon','previousWeapon']],
  ['Team and menus','Escuadra y menús',['ping','voice','chat','map','camera','buy','scoreboard','pause']],
]

// Resolve a swap before committing either side. The last key for an action
// cannot be displaced by an empty slot or a wheel gesture it cannot use.
export function assignBinding(binds,action,index,code) {
  const keys=[...binds[action]],previous=keys[index]
  if(code==='') {
    if(!previous || (keys.length===1&&!['nextWeapon','previousWeapon','guard'].includes(action)))return {error:'last'}
    return {next:{...binds,[action]:keys.filter(k=>k!==previous)}}
  }
  if(!/^[a-z0-9]{1,32}$/i.test(code)||code==='Unidentified'||code==='Escape'&&action!=='pause')return {error:'reserved'}
  const wheel=k=>k==='WheelUp'||k==='WheelDown'
  if(wheel(code)&&!acceptsWheel(action))return {error:'wheel'}
  const next={...binds}
  const other=Object.keys(binds).find(k=>k!==action&&binds[k].includes(code))
  if(other){
    const remaining=binds[other].filter(k=>k!==code)
    if(!remaining.length&&(!previous||previous==='Escape'||wheel(previous)&&!acceptsWheel(other)))return {error:'taken',other}
    next[other]=remaining.length?remaining:[previous]
  }
  if(keys.includes(code)&&keys[index]!==code)keys[keys.indexOf(code)]=previous
  keys[index]=code
  next[action]=keys.filter(Boolean)
  return {next,other}
}

const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()

export function createBindingEditor({get,save,language,keyName,esc}) {
  let root,active=null,undo=null
  const lang=()=>language()==='es'?'es':'en'
  const t=(en,es)=>lang()==='es'?es:en
  const label=k=>bindingLabel(k,lang())
  const key=code=>({ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',BracketLeft:'[',BracketRight:']',
    WheelUp:t('Wheel ↑','Rueda ↑'),WheelDown:t('Wheel ↓','Rueda ↓'),Space:t('Space','Espacio'),Enter:t('Enter','Intro')
  })[code]||keyName(code)
  const find=s=>root?.querySelector(s)
  const buttons=()=>[...root.querySelectorAll('[data-bind]')]
  const hint=()=>t('Choose a slot, then press a key or mouse button. Use the wheel for equipment selection.',
    'Elige una casilla y pulsa una tecla o un botón del ratón. Puedes usar la rueda para elegir equipo.')
  function render(){
    active=null
    return `<div class="binding-editor" lang="${lang()}">
      <div class="bind-tools">
        <label class="bind-find"><span>${t('Find','Buscar')}</span><input id="bind-search" type="search" autocomplete="off" placeholder="${t('Action or key','Acción o tecla')}" aria-controls="bind-list"></label>
        <button type="button" class="secondary" data-bind-command="undo" disabled>${t('Undo','Deshacer')}</button>
        <button type="button" class="secondary" data-press="default-binds">${t('Restore default keys','Restablecer teclas')}</button>
      </div>
      <div class="bind-feedback">
        <p id="bind-message" role="status" aria-live="polite" aria-atomic="true"></p>
        <div class="bind-options" hidden>
          <button type="button" data-bind-command="cancel">${t('Cancel','Cancelar')} <kbd>Esc</kbd></button>
          <button type="button" data-bind-command="tab">${t('Assign Tab','Asignar Tab')}</button>
          <button type="button" data-bind-command="escape">${t('Assign Esc','Asignar Esc')}</button>
          <button type="button" data-bind-command="clear">${t('Remove','Quitar')}</button>
        </div>
      </div>
      <div id="bind-list">
        ${bindingGroups.map(([en,es,actions])=>`<section class="bind-group">
          <header><h3>${t(en,es)}</h3><span>${t('Primary','Principal')}</span><span>${t('Alternate','Alternativa')}</span></header>
          ${actions.map(k=>`<div class="bind-row"><span>${esc(label(k))}</span>${[0,1].map(i=>`<button type="button" class="bind-button" data-bind="${k}" data-bind-index="${i}"></button>`).join('')}</div>`).join('')}
        </section>`).join('')}
      </div></div>`
  }
  function refresh(text='',error=false) {
    const binds=get()
    const previous=root.querySelector('.bind-row[role=application]')
    previous?.removeAttribute('role')
    previous?.removeAttribute('aria-label')
    for(const b of buttons()){
      const k=b.dataset.bind,i=Number(b.dataset.bindIndex),code=binds[k][i],capturing=b===active
      const title=bindingButtonName(k,i,code,key(code),capturing,lang())
      b.setAttribute('aria-label',title)
      b.title=title
      b.textContent=capturing?t('Press…','Pulsa…'):key(code)||'+'
      b.toggleAttribute('data-empty',!code)
      b.toggleAttribute('data-listening',capturing)
      if(capturing)b.setAttribute('aria-describedby','bind-message')
      else b.removeAttribute('aria-describedby')
    }
    const message=find('#bind-message')
    message.toggleAttribute('data-error',error)
    find('[data-bind-command=undo]').disabled=!undo||!!active
    find('[data-press=default-binds]').disabled=!!active
    find('.bind-options').hidden=!active
    if(active){
      const k=active.dataset.bind,i=Number(active.dataset.bindIndex)
      // Ask assistive technology to pass physical keys through only in this row during capture.
      const row=active.closest('.bind-row')
      row.setAttribute('role','application')
      row.setAttribute('aria-label',t('Assign a key','Asignar una tecla')+' · '+label(k))
      find('[data-bind-command=escape]').hidden=k!=='pause'
      find('[data-bind-command=clear]').hidden=!!assignBinding(binds,k,i,'').error
      text=label(k)+' · '+t('Press a key or mouse button. Esc cancels. Tab opens the options.',
        'Pulsa una tecla o un botón del ratón. Esc cancela. Tab lleva a las opciones.')
    }
    message.textContent=text||hint()
  }
  function filter(){
    const q=fold(find('#bind-search').value)
    let count=0
    for(const group of root.querySelectorAll('.bind-group')){
      for(const row of group.querySelectorAll('.bind-row')){
        const b=row.querySelector('[data-bind]'),k=b.dataset.bind
        const keys=get()[k].flatMap(code=>[key(code),code])
        const terms=[label(k),...(['cry','guard'].includes(k)?['battle cry','grito de guerra']:[]),...keys,...Array.from(row.querySelectorAll('button'),b=>b.title)]
        row.hidden=q.length===1?!keys.some(x=>fold(x)===q):!!q&&!terms.some(x=>fold(x).includes(q))
        if(!row.hidden)count++
      }
      group.hidden=!group.querySelector('.bind-row:not([hidden])')
    }
    find('#bind-list').scrollTop=0
    const message=find('#bind-message')
    message.removeAttribute('data-error')
    const matches=count===1?t('1 matching action','1 acción encontrada'):count+t(' matching actions',' acciones encontradas')
    message.textContent=q?(count?matches:t('No matches. Try another action or key.','Sin resultados. Prueba otra acción o tecla.')):hint()
  }
  function mount(body){
    root=body.querySelector('.binding-editor')
    refresh()
    find('#bind-search').oninput=()=>{active=null;refresh();filter()}
  }
  function finish(text,error=false,focus=true){
    const b=active
    active=null
    refresh(text,error)
    if(focus)b?.focus()
    if(focus)b?.scrollIntoView({block:'nearest'})
  }
  function cancel(focus=true){
    if(active)finish(t('Assignment cancelled.','Asignación cancelada.'),false,focus)
  }
  function apply(code) {
    const k=active.dataset.bind,i=Number(active.dataset.bindIndex)
    const {next,error,other}=assignBinding(get(),k,i,code)
    if(error){
      const reason=error==='taken'?t('Give ','Asigna otra tecla a ')+label(other)+t(' another key first.',' antes de cambiarla.')
        :error==='wheel'?t('The wheel is available for equipment selection only.','La rueda solo sirve para seleccionar equipo.')
        :t('Choose another key.','Elige otra tecla.')
      finish(reason,true)
      return
    }
    undo=get()
    save(next)
    if(code&&next[k][i]!==code)active=find('[data-bind="'+k+'"][data-bind-index="0"]')
    const describe=id=>label(id)+' · '+(next[id].map(key).join(' / ')||t('Unassigned','Sin asignar'))
    finish([describe(k),other&&describe(other)].filter(Boolean).join('   •   '))
  }
  function click(b,e) {
    const command=b.dataset.bindCommand
    if(b.dataset.bind){
      if(active===b&&e.detail>0)apply('Mouse0')
      else {active=b;refresh();b.focus();b.scrollIntoView({block:'nearest'})}
    }else if(command==='cancel')cancel()
    else if(active&&['clear','tab','escape'].includes(command))apply(({clear:'',tab:'Tab',escape:'Escape'})[command])
    else if(command==='undo'&&undo){
      save(undo);undo=null
      find('#bind-search').value='';filter()
      refresh(t('Previous keys restored.','Se han recuperado las teclas anteriores.'))
      find('[data-press=default-binds]').focus()
    }else if(b.dataset.press==='default-binds'){
      undo=get();save(loadBindings())
      find('#bind-search').value='';filter()
      refresh(t('Default keys restored. Undo to recover your previous keys.','Teclas restablecidas. Pulsa Deshacer para recuperar las anteriores.'))
    }else return false
    return true
  }
  function keydown(e) {
    if(!active){
      const search=find('#bind-search')
      if(e.target===search&&e.key==='Escape'&&search.value){search.value='';filter();return true}
      if(e.target===search&&e.key==='Enter'){
        find('.bind-group:not([hidden]) .bind-row:not([hidden]) button')?.focus()
        return true
      }
      return false
    }
    if(e.key==='Escape'){cancel();return true}
    if(e.key==='Tab'){
      const options=[...root.querySelectorAll('.bind-options button:not([hidden])'),active]
      const index=options.indexOf(document.activeElement)
      options[(index+(e.shiftKey?-1:1)+options.length)%options.length].focus()
      return true
    }
    if(e.target!==active&&e.target.closest?.('.bind-options')&&['Enter','Space','NumpadEnter'].includes(e.code))return false
    if(!e.repeat)apply(e.code)
    return true
  }
  function pointer(e){
    if(!active)return false
    if(e.target.closest?.('.bind-options'))return false
    if(e.target.closest?.('button,input')&&e.target.closest('button')!==active){cancel(false);return false}
    if(e.button===0&&e.target.closest?.('[data-bind]')===active)return false
    apply('Mouse'+e.button)
    return true
  }
  function wheel(e){
    const code=active&&wheelBinding(e)
    if(!code)return false
    apply(code)
    return true
  }
  return {render,mount,click,keydown,pointer,wheel,cancel}
}
