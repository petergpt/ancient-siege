import {heroPlaybook} from './hero-playbook.js'
import {talentChoices} from './hero-talents.js'

const namesEs = {scout:'Explorador',warden:'Guardián',quartermaster:'Intendente',medic:'Médico',trickster:'Embaucador'}
const abilities = {
  scout:['Mark one visible enemy at a time on your team’s map.', 'Marca en el mapa del equipo a un rival visible cada vez.'],
  warden:['Alert your team when the first enemy crosses the wire.', 'Avisa al equipo cuando el primer rival cruce el cable.'],
  quartermaster:['Let each ally refill their primary weapon once.', 'Cada aliado puede reponer munición para su arma principal una vez.'],
  medic:['Heal a nearby ally or tend your own wounds.', 'Cura a un aliado cercano o tus propias heridas.'],
  trickster:['Draw enemies away with false footsteps.', 'Atrae a los rivales con pasos falsos.']
}

export function operatorRoleName(role, language) {
  const key = String(role ?? '')
  if (language === 'es' && Object.hasOwn(namesEs, key)) return namesEs[key]
  return key.charAt(0).toUpperCase() + key.slice(1)
}

function portrait(team,role) {
  const x={scout:0,warden:25,medic:50,quartermaster:75,trickster:100}[role]
  return `<i class="portrait-cut" style="--face:${x}% ${team?100:0}%"></i>`
}

function preferences(pref,roles,es,assigned,name,esc) {
  const backups=Object.keys(roles).filter(role=>role!==pref.role)
  const ranks=es?['Segunda opción','Tercera opción','Cuarta opción','Quinta opción']:['Second choice','Third choice','Fourth choice','Fifth choice']
  const alternatives=ranks.slice(0,pref.backupRoles.length+1).map((label,i)=>{
    const options=backups.map(role=>`<option value="${role}"${role===pref.backupRoles[i]?' selected':''}>${name(role)}${assigned?'':' · '+roles[role][pref.team]}</option>`).join('')
    return `<label>${label}<select data-role-rank="${i}"><option value="">${es?'Cualquier rol libre':'Any available role'}</option>${options}</select></label>`
  }).join('')
  const difficulties=es?['Recluta','Normal','Veterano']:['Recruit','Regular','Veteran']
  const difficulty=assigned?'':`<label>${es?'Dificultad de los bots':'Bot difficulty'}<select id="bot-difficulty">${['recruit','regular','veteran'].map((v,i)=>`<option value="${v}"${pref.difficulty===v?' selected':''}>${difficulties[i]}</option>`).join('')}</select></label>`
  const label=assigned?(es?'Nombre y roles alternativos':'Name and backup roles'):(es?'Nombre, bots y roles alternativos':'Name, bots and backup roles')
  return `<details class="role-preferences" id="role-preferences">
    <summary><span>${label} <b aria-hidden="true">›</b></span><span><b aria-hidden="true">‹</b> ${assigned?(es?'Volver a los roles':'Back to roles'):(es?'Volver a los héroes':'Back to heroes')}</span></summary>
    <div class="profile-options">
      <div><label>${es?'Nombre visible':'Display name'}<input id="operator-handle" maxlength="24" value="${esc(pref.name??'')}" placeholder="${assigned?(es?'Indicativo asignado':'Assigned callsign'):roles[pref.role][pref.team]}"></label>${difficulty}</div>
      <div><h3>${es?'Roles alternativos':'Backup roles'}</h3>
        <p>${es?'Tu primera opción es '+name(pref.role)+'. Si está ocupada, probaremos estos roles por orden.':'Your first choice is '+name(pref.role)+'. If it’s taken, we’ll try these roles in order.'}</p>
        <div class="profile-ranks">${alternatives}</div>
      </div>
    </div>
  </details>`
}

export function operatorPicker(pref,roles,language,esc,icon,keys={}) {
  const es=language==='es', assigned=pref.mode==='unranked', assault=pref.variant==='ancient-assault'
  const name=role=>operatorRoleName(role,language)
  const side=assigned?`<p class="operator-faction-note">${es?'Tu facción se asigna al entrar.':'Your faction is assigned on join.'}</p>`:
    `<div class="operator-factions" role="group" aria-label="${es?'Facción':'Faction'}">${['Radiant','Dire'].map((team,i)=>
      `<button data-team="${i}" aria-pressed="${i===pref.team}"><i aria-hidden="true"></i>${team}</button>`).join('')}</div>`
  const roster=Object.entries(roles).map(([role,callsigns])=>{
    const chosen=role===pref.role
    const title=assigned?name(role):callsigns[pref.team]
    const subtitle=assigned?callsigns.slice(0,2).join(' / '):name(role)
    return `<button class="operator-row" data-role="${role}" aria-pressed="${chosen}" aria-label="${title}, ${subtitle}" aria-controls="operator-ability"${chosen?' aria-describedby="ability-summary"':''}>
      <span class="operator-portrait" aria-hidden="true">${assigned?portrait(0,role)+portrait(1,role):portrait(pref.team,role)}</span>
      <span class="operator-name">${title}<small>${subtitle}</small></span>
      ${chosen?icon('check','tick'):''}</button>`
  }).join('')
  const {ability}=talentChoices(pref.role,0,es)
  const title=assigned?name(pref.role):roles[pref.role][pref.team]
  const subtitle=assigned?roles[pref.role].slice(0,2).join(' / '):name(pref.role)
  return `<div class="profile-layout" data-faction="${assigned?'both':pref.team?'dire':'radiant'}">
    ${side}
    <div class="operator-grid" role="group" aria-label="${es?'Héroes':'Heroes'}">${roster}</div>
    <section id="operator-ability" aria-labelledby="ability-name-preview">
      <div class="profile-intro">
        <div class="profile-identity">${icon(pref.role)} ${title} · ${subtitle}</div>
        <h3 id="ability-name-preview"><kbd>${esc(keys.tool??'Q')}</kbd> ${ability}</h3>
        <p id="ability-summary">${abilities[pref.role][Number(es)]}</p>
      </div>
      ${assault?heroPlaybook(pref.role,es,keys.buy??'B',esc):''}
    </section>
    </div>
    ${preferences(pref,roles,es,assigned,name,esc)}
    <div class="panel-actions operator-finish"><button class="primary" data-press="close">${es?'Listo':'Done'} ${icon('check')}</button></div>`
}

// The same disclosure state controls both the visible title and its content.
// A queued toggle event can arrive after the player is already editing a name.
export function profileHeading(assigned,es) {
  const roster=assigned?(es?'Elige un rol':'Choose a role'):(es?'Elige un héroe':'Choose a hero')
  return `<span class="profile-title">${roster}</span><span class="preferences-title">${es?'Perfil de jugador':'Player profile'}</span>`
}

// Keep Tab and Enter available on every button. Arrow shortcuts move through
// the current row and follow the same click path as a pointer selection.
export function navigateProfile(event) {
  if(event.altKey||event.ctrlKey||event.metaKey)return
  const options=event.target.closest?.('.modalbox')?.querySelector('#role-preferences[open]')
  if(event.key==='Escape'&&options){
    event.preventDefault()
    event.stopImmediatePropagation()
    options.open=false
    options.querySelector('summary').focus()
    return true
  }
  if(event.target.matches?.('#role-preferences summary')&&['Enter',' '].includes(event.key)){
    event.stopImmediatePropagation()
    return true
  }
  const row=event.target.closest?.('.operator-grid,.operator-factions')
  if(!row)return
  const buttons=[...row.querySelectorAll('button')]
  const i=buttons.indexOf(event.target)
  if(i<0)return
  const target={ArrowLeft:(i+buttons.length-1)%buttons.length,ArrowRight:(i+1)%buttons.length,Home:0,End:buttons.length-1}[event.key]
  if(target===undefined)return
  event.preventDefault()
  event.stopImmediatePropagation()
  // drawPanel restores focus to the button that triggered the selection.
  buttons[target].focus()
  buttons[target].click()
  return true
}
