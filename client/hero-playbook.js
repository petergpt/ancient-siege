import {talentChoices,cooldownPreview} from './hero-talents.js'
import {signatureDescription} from './hero-signatures.js'
import {reinforcementDescription} from './reinforcements.js'
import {assaultThresholds,assaultRewards,talentLevel,levelDiscount} from '../game/hero-talents.js'

const openings={
  scout:['Face the crossing and place the eye. Check its marks on the map before calling Rush. A rival behind cover can still slip past.',
    'Mira hacia el cruce y coloca el ojo. Revisa sus marcas en el mapa antes de usar Carga. Un rival a cubierto puede pasar sin ser visto.'],
  warden:['Set the chime across a clear side path. Leave it watching your flank and call Rush beside your wave on the main road.',
    'Tiende la alarma en un camino lateral despejado. Déjala vigilando tu flanco y usa Carga junto a tu oleada por la vía principal.'],
  quartermaster:['Drop a satchel under cover near the tower. While allies refill, stay beside your troops and call Guard as the tower takes aim at one of them.',
    'Deja la bolsa a cubierto cerca de la torre. Mientras tus aliados se reabastecen, usa Guardia junto a tus súbditos cuando la torre apunte a uno de ellos.'],
  medic:['Use Rush to reach a wounded ally. Both need 4 s free of enemy hero damage. Face them within 3 m, start the dressing and stay close without firing.',
    'Usa Carga para llegar al herido. Ambos deben pasar 4 s sin daño de héroes rivales. Míralo a 3 m o menos, inicia el vendaje y sigue cerca sin disparar.'],
  trickster:['Stand still and aim the echo down a side path. The large diamond shows the landing and the smaller ones trace the false steps. Aim down for a closer start. Call Rush and cross while rivals look away. Results include turns out of sight. A turn can be coincidence.',
    'Detente y orienta el eco hacia un desvío. El rombo grande marca el inicio y los pequeños indican la ruta de los pasos falsos. Apunta hacia abajo para acercar el inicio. Usa Carga y cruza si miran a otro lado. El resultado incluye giros fuera de vista. Un giro puede ser casual.']
}

// Small diagrams of the play, deliberately schematic. The comparison uses
// the same localized ability values as the live talent picker.
const ally=(x,y)=>`<g transform="translate(${x} ${y})"><circle r="8" fill="#102735" stroke="#83ebcd" stroke-width="2"/><path d="M-4 3 0-5 4 3 0 1Z" fill="#83ebcd"/></g>`
const plus=(x,y)=>`<path d="M${x-4} ${y}h8m-4-4v8" stroke="#ffe098" stroke-width="3"/>`
function diagram(role,advanced){
  const aura='<circle cx="70" cy="45" r="38" fill="#70d6b719" stroke="#77dcbb" stroke-dasharray="4 4"/>'
  const rival='<path d="M115 21l7 7-7 7-7-7Z" fill="#ff9077"/>'
  const scenes={
    scout:(advanced?aura:'')+'<path d="M61 50 111 5Q142 36 127 77Z" fill="#e8bb562b" stroke="#ffda84"/>'+rival+'<path d="M49 50Q61 35 73 50Q61 65 49 50Z" fill="#132432" stroke="#ffe09c" stroke-width="2"/><circle cx="61" cy="50" r="4" fill="#ffe09c"/>'+ally(26,71),
    warden:ally(31,45)+'<path d="M73 20V70" stroke="#ffdc8a" stroke-width="2"/><path d="M69 15h8v9h-8zm0 51h8v9h-8z" fill="#ffdc8a"/>'+rival+[25,45,65].map(y=>'<rect x="49" y="'+(y-4)+'" width="8" height="8" fill="#83ebcd"/>'+(advanced?plus(62,y):'')).join(''),
    medic:(advanced?aura:'')+ally(33,60)+ally(70,45)+ally(95,29)+'<path d="M41 57 61 49" stroke="#ffdf8e" stroke-width="2" stroke-dasharray="4 3"/>'+plus(70,26)+(advanced?plus(95,12)+plus(33,43):''),
    quartermaster:(advanced?aura:'')+ally(42,58)+ally(88,25)+ally(98,63)+'<path d="M59 38h22v16H59zm6-5h10v5H65z" fill="#ffe09c"/><path d="M65 42v8m5-8v8m5-8v8" stroke="#172637" stroke-width="2"/>'+(advanced?plus(42,40)+plus(104,24)+plus(113,63):''),
    trickster:ally(26,68)+rival+'<path d="M43 57 110 53" stroke="#ffe09c" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 11" fill="none"/>'+(advanced?[[-17,2,16],[0,-6,21],[15,6,16],[0,11,14]].map(([x,y,r])=>`<circle cx="${65+x}" cy="${44+y}" r="${r}" fill="#d8d4e3" opacity=".65"/>`).join(''):'')
  }
  return `<svg aria-hidden="true" viewBox="0 0 140 90"><path d="M-5 65 145 23M-5 82 145 40" stroke="#688694" opacity=".48"/>${scenes[role]}</svg>`
}
const beacon=`<svg aria-hidden="true" viewBox="0 0 140 90">
  <path d="M-5 66 145 24M-5 83 145 41" stroke="#688694" opacity=".48"/>
  <circle cx="65" cy="43" r="29" fill="#70d6b70d" stroke="#77dcbb" stroke-dasharray="4 4"/>
  <path d="M55 60h20l-4-5H59zm8-7h4V31h-4zM65 11l8 12-8 7-8-7z" fill="#ffe09c"/>
  <path d="M84 47l6-2-4 5M83 48l6-2" stroke="#ffe09c" fill="none"/>
  ${ally(29,68)}${ally(107,31)}${ally(109,54)}
</svg>`

const upgrades={
  scout:['Watch every direction','Vigila todas las direcciones'],
  warden:['Heal the wave','Cura a la oleada'],
  quartermaster:['Share ammunition instantly','Reparte munición al instante'],
  medic:['Heal a group','Cura en grupo'],
  trickster:['Cover an approach with smoke','Cubre un acceso con humo']
}

export function heroPlaybook(role,es,buy,esc){
  const {left,right,choices}=talentChoices(role,levelDiscount(talentLevel),es)
  const cooldown=cooldownPreview(role,'base',3,es)
  const names=es?['Inicio','Talentos','Recarga','Mejora','Baliza']:['Opening','Talents','Cooldown','Upgrade','Beacon']
  const {wave,rally}=assaultRewards
  const start=es?
    `Avanza al choque con tu oleada (+${wave} XP). Ayuda a tus súbditos con un grito (+${rally} la primera vez).`:
    `Move into a wave clash (+${wave} XP). Help troops with a battle cry (+${rally} the first time).`
  const tab=assaultThresholds.map((xp,i)=>`<input type="radio" name="preview-level" id="preview-${i+1}"
      aria-describedby="level-detail-${i+1}" ${i===0?'checked':''}>
    <label for="preview-${i+1}"><span><span class="level-word">${es?'Nivel':'Level'} </span>${i+1}</span> ${names[i]}<small>${xp} XP</small></label>`).join('')
  const stats=choices.map(c=>`<tr><th scope="row">${c.name}</th><td>${c.values[0]}</td><td>${c.values[1]}</td></tr>`).join('')
  return `<fieldset class="hero-book"><legend>${es?'Vista previa por nivel':'Level preview'}</legend>
    ${tab}
    <div class="play-1" id="level-detail-1">${diagram(role,false)}<p><strong>${es?'Primera jugada':'Opening play'}</strong>${openings[role][Number(es)]}</p></div>
    <div class="play-2" id="level-detail-2"><p>${start} <kbd>${esc(buy)}</kbd> ${es?'Cambia gratis en Talentos.':'Switch for free in Talents.'}</p>
    <table><thead><tr><th scope="col">${es?'Talento':'Talent'}</th><th scope="col">${left}</th><th scope="col">${right}</th></tr></thead><tbody>${stats}</tbody></table></div>
    <div class="play-3" id="level-detail-3"><p><strong>${es?'Recarga más corta':'Shorter cooldown'} · ${cooldown} (${es?'Estándar':'Standard'})</strong>${es?'La recarga de tu próximo uso pasa de un 5 % a un 10 % menos. En los niveles 4 y 5 se reduce un 15 % y un 20 %. La baliza tiene su propia recarga.':'Your next ability cooldown drops from 5% to 10% below its base time. The discount reaches 15% at level 4 and 20% at level 5. The beacon keeps its own cooldown.'}</p></div>
    <div class="play-4" id="level-detail-4">${diagram(role,true)}<p><strong>${upgrades[role][Number(es)]} <small>${es?'Automático':'Automatic'}</small></strong>${signatureDescription(role,es)}</p></div>
    <div class="play-5" id="level-detail-5">${beacon}<p><strong><kbd>${esc(buy)}</kbd> ${es?'Refuerzos':'Reinforcements'}</strong>${reinforcementDescription(es)}</p></div>
  </fieldset>`
}
