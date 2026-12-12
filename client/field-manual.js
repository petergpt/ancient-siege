import {RETURN_ARMOR,CAMP_REACH} from '../game/encounters.js'
import {RACE_RESPAWN_SECONDS} from '../game/tower-race.js'
import {FOUNTAIN_RUN} from '../game/fountain-run.js'
import {assaultRewards as xp,waveXpRules,levelCredits} from '../game/hero-talents.js'
import {waveXpGuide,cryXpGuide} from './assault-rank.js'
import {cryRules} from '../game/battle-cry.js'
import {CAMP_BANNER_HP} from '../game/camp-banner.js'
import {buybackRules} from '../game/buyback.js'
import {cryMark} from './battle-cry-hud.js'
import {overheadLookText} from './overhead-look.js'
import {returnShortcuts,padShortcut} from './return-trip.js'
import {returnCredits} from './return-armory.js'
import {bindingKeyName,bindingLabel} from './weapon-controls.js'
import {practiceGuide,touchGuide} from './practice-guide.js'

const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))

// The lane sketch is schematic. It stays the same from either team's perspective.
const lanes=midOnly=>`<svg class="manual-lanes" viewBox="0 0 220 134" fill="none" aria-hidden="true">
  <path class="manual-grid" d="M110 2 211 67 110 132 9 67Z M110 14 193 67 110 120 27 67Z M60 34l101 65M60 100l101-65M9 67h202M110 2v130"/>
  <path class="manual-river" d="M83 16 91 45 110 60 110 76 129 91 137 118"/>
  ${midOnly?'':'<path class="manual-side" d="M36 67 110 20 184 67 110 114Z"/>'}
  <path class="manual-mid" d="M42 67h136"/>
  <g class="manual-posts">
    ${midOnly?'':'<path d="m65 49 4-4 4 4-4 4zm41-27 4-4 4 4-4 4zm41 27 4-4 4 4-4 4zm-82 36 4-4 4 4-4 4zm41 27 4-4 4 4-4 4zm41-27 4-4 4 4-4 4z"/>'}
    <path d="m67 67 5-5 5 5-5 5zm76 0 5-5 5 5-5 5z"/>
  </g>
  <path class="manual-wave" d="m98 61 6 6-6 6m11-12 6 6-6 6m11-12 6 6-6 6"/>
  <path class="manual-home" d="m24 60 6 3 6-9 6 9 6-3-3 15H27Z"/>
  <path class="manual-away" d="m172 60 6 3 6-9 6 9 6-3-3 15h-18Z"/>
</svg>`

function crest(symbol){
  return `<div class="manual-crest" aria-hidden="true"><i></i>${symbol}</div>`
}

// Match the lane sketch. The teal arrow is the caller. Only the gold troops
// inside the ring receive the cry in this clear-ground example.
function cryRange(radius){
  return `<svg class="manual-lanes" viewBox="0 0 220 134" fill="none" aria-hidden="true">
    <path d="M0 42h220M0 92h220" stroke="var(--as-line)"/>
    <circle cx="101" cy="67" r="56" fill="#72d8be0c" stroke="var(--as-teal)" stroke-dasharray="4 4"/>
    <path d="m92 57 21 10-21 10 4-10z" fill="var(--as-teal)"/>
    <path d="M115 67h42m0-4v8" stroke="var(--as-teal)"/>
    <text x="135" y="59" text-anchor="middle" fill="var(--as-text)" font-size="14" font-weight="600">${radius} m</text>
    <path d="m74 44 6 6-6 6-6-6zm10 33 6 6-6 6-6-6zm42 6 6 6-6 6-6-6z" fill="var(--as-gold)"/>
    <path d="m181 46 6 6-6 6-6-6zm17 25 6 6-6 6-6-6z" stroke="var(--as-muted)"/>
  </svg>`
}

// Show only gestures this player can perform. Guard has a separate optional
// binding and can also be chosen by stance, including with toggle crouch.
function battleGuide(t,es,binds,key,holdCrouch,touch){
  const {cooldown,radius,lock,heroSpeed,heroSeconds,waveSeconds,guardSeconds,followSeconds}=cryRules
  const speed=String(heroSpeed).replace('.',es?',':'.')
  const bound=action=>!touch&&[binds[action]].flat()[0]?key(action,true):''
  const cry=bound('cry'),guard=bound('guard'),crouch=bound('crouch'),board=bound('scoreboard')
  const chord=cry&&crouch?crouch+(holdCrouch?' + ':' → ')+cry:''
  const label=t('Battle cry','Grito de guerra')
  const guide=t('Battle cry in Squad','Grito de guerra en Escuadra')
  const title=(kind,name,keys)=>`<span class="manual-cry">${cryMark(kind)}${name} ${keys&&'<span>'+keys+'</span>'}</span>`
  const stance=holdCrouch?t('Hold crouch as you call.','Mantén pulsado para agacharte.'):
    t('Tap crouch first.','Pulsa una vez para agacharte.')
  const direct=guard?t(` Or use ${guard} in either stance.`,` O usa ${guard} en ambas posturas.`):''
  const guardKeys=chord||guard
  const guardHow=touch?t('Tap Guard beside your health.','Toca Guardia junto a tu salud.'):chord?stance+direct:guard?
    t('Use in either stance.','Funciona de pie o en cuclillas.'):
    t('Assign Guard in Key bindings.','Asigna Guardia en Asignación de teclas.')
  const rushHow=touch?t('Tap Rush beside your health.','Toca Carga junto a tu salud.'):cry?t('Use while standing.','Úsala de pie.'):
    t('Assign Rush in Key bindings.','Asigna Carga en Asignación de teclas.')
  return {
    label,
    art:cryRange(radius),
    jump:`<button type="button" class="manual-jump" data-manual-jump="squad" aria-controls="manual-page-squad" title="${guide}">${cry} ${label}<span aria-hidden="true">→</span></button>`,
    intro:t(`Both cries work solo from level 1. They share an ${cooldown} s cooldown.`,
      `Puedes gritar a solas desde el nivel 1. La recarga de ${cooldown} s es compartida.`),
    rows:[
      [title('rush',t('Rush','Carga'),cry),
        t(`${rushHow} Run at ${speed} m/s for ${heroSeconds} s. Your troops charge past distractions for ${waveSeconds} s and still attack buildings.`,
          `${rushHow} Corres a ${speed} m/s durante ${heroSeconds} s. Tus súbditos cargan durante ${waveSeconds} s sin distraerse y siguen atacando edificios.`)],
      [title('guard',t('Guard','Guardia'),guardKeys),
        t(`${guardHow} You and each troop get a shield. Each blocks the next tower or lane bolt within ${guardSeconds} s. See how many worked in Match overview${board?' '+board:''}.`,
          `${guardHow} Un escudo de ${guardSeconds} s te protege del próximo proyectil de torre o súbdito. Cada súbdito tiene el suyo. Consulta los bloqueos en Estado de la partida${board?' '+board:''}.`)],
      [t('Last escort','Último escolta'),
        t('A gold shield marks the last troop holding the tower open. Time Guard to save it. If it falls, the orange ring counts down four seconds. Defending? Clear the wave and keep the tower standing until its shield returns.',
          'Un escudo dorado marca al último súbdito que mantiene la torre vulnerable. Usa Guardia para salvarlo. Si cae, el círculo naranja marca los cuatro segundos restantes. ¿Defiendes? Despeja la oleada y mantén la torre en pie hasta que recupere el escudo.')],
      [t('Who joins the cry?','¿A quién alcanza el grito?'),
        t(`The count includes friendly lane troops in clear sight within ${radius} m when you call. Other callers must wait ${lock} s for those troops. Before level ${waveXpRules.throughLevel+1}, your first cry that reaches a troop earns up to ${xp.rally} XP.`,
          `El contador incluye a los súbditos aliados a ${radius} m o menos sin obstáculos al gritar. Otros héroes deben esperar ${lock} s para llamarlos. Antes del nivel ${waveXpRules.throughLevel+1}, tu primer grito que alcance a un súbdito da hasta ${xp.rally} XP.`)],
      [t('Bonus Rush','Carga extra'),
        t(`The first troop to block with your Guard gives you ${followSeconds} s to Rush once${cry?' with '+cry+' while standing':''}. Check who can join. Rushing drops your shield and theirs. Waiting keeps them. Death ends the chance. Normal recharge continues.`,
          `El primer súbdito que bloquee con tu Guardia te da ${followSeconds} s para usar Carga una vez${cry?' de pie con '+cry:''}. Mira quién puede unirse. La carga quita tu escudo y el de quienes te sigan. Espera para conservarlo. Morir cancela la oportunidad. La recarga normal continúa.`)],
    ],
  }
}

export function fieldManual({variant,singleLane=false,mode:exerciseMode,touch=false,invited=false,playing=false,lang='en',binds={},holdCrouch=true,primaryKey=()=>'',icon=()=>'',topic='objective'}={}){
  const es=lang==='es',t=(en,spanish)=>es?spanish:en
  const assault=variant==='ancient-assault',race=variant==='tower-race',unknown=invited&&!variant
  singleLane=race&&singleLane
  const keys={...returnShortcuts(binds),pad:padShortcut(binds)}
  const cap=value=>'<kbd>'+escape(value)+'</kbd>'
  const key=(action,spellMouse=false)=>{
    const code=[binds[action]].flat()[0]
    const arrow={ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓'}[code]
    const label=spellMouse&&/^Mouse\d+$/.test(code)?bindingKeyName(code,primaryKey(action),lang):arrow||primaryKey(action)
    return label?cap(label):`<kbd data-unbound>${escape(bindingLabel(action,lang))} · ${t('unbound','sin tecla')}</kbd>`
  }
  const shortcut=kind=>!touch&&keys[kind]?' '+cap(keys[kind].replace(/^(Key|Digit)/,'')):''
  const follow=key('followLane'),map=key('map'),board=key('scoreboard'),buy=key('buy')
  const {cost,delay,minSaved}=buybackRules
  const price=returnCredits(cost,lang)+' CR'
  const battle=assault?battleGuide(t,es,binds,key,holdCrouch,touch):null
  const defenses=touch?t('Tap the score to check both teams.','Toca el marcador para ver ambos equipos.'):
    t(`Hold ${board} to check both teams’ defenses.`,`Mantén ${board} para ver las defensas de ambos equipos.`)
  const mark=touch?t('Tap the minimap to call a play.','Toca el minimapa para dar una orden.'):
    t(`Mark a contact for your team with ${key('ping')}.`,`Marca un contacto para tu equipo con ${key('ping')}.`)
  const objectives=[
    [t('Escort the wave','Escolta la oleada'),
      touch?t('Tap Run lane to follow your troops. Move the stick to take over.',
        'Toca Correr para seguir a tus tropas. Mueve la palanca para tomar el control.'):
      t(`At base, press ${follow} to follow the marked lane. Move to take over.`,
        `En la base, pulsa ${follow} para seguir el carril. Muévete para cancelar.`)],
    [t('Lower the tower shield','Baja el escudo de la torre'),
      t('Escort a friendly troop from that lane to within 16 m of the tower.',
        'Lleva un súbdito aliado de ese carril a 16 m de la torre.')+
        (assault?t(' Fire when the dashed gold ring turns green.',
          ' Dispara cuando el anillo dorado discontinuo se vuelva verde.'):'')],
  ]
  let mode,goal
  if(assault){
    mode=t('Ancient Assault','Asalto al Ancestro')
    goal=t('Destroy the Ancient','Destruye el Ancestro')
    objectives.push([t('Bring a second wave','Trae otra oleada'),
      t('Clear a lane and both inner towers. Attack the Ancient from within 24 m. At half health, bring another wave.',
        'Despeja un carril y ambas torres interiores. Ataca al Ancestro a 24 m o menos. A media vida, trae otra oleada.')])
  }else if(race){
    mode=singleLane?t('Mid Rush','Asalto central'):t('Tower Race','Carrera de torres')
    goal=t('Win on points','Gana por puntos')
    objectives.push([t('Score for your team','Suma puntos para tu equipo'),
      (singleLane?t('Three minutes in Mid. ','Tres minutos en el centro. '):
        t('You have five minutes. ','Tienes cinco minutos. '))+
      t('Destroy a tower for 5 points. Land the final hit on an enemy hero for 1.',
        'Destruye una torre para sumar 5 puntos. Remata a un héroe rival para sumar 1.')])
  }else if(unknown){
    mode=t('Private room','Sala privada')
    goal=t('Advance together','Avanza en equipo')
    objectives.push([t('Check the room objective','Consulta el objetivo de la sala'),
      t('The host chooses the rules. Open this manual again after joining to see how your team wins.',
        'El anfitrión elige las reglas. Vuelve a abrir el manual al entrar para ver cómo gana tu equipo.')])
  }else{
    mode=variant==='lane-camp'?t('Lane &amp; camp','Carril y campamento')
      :variant==='loadout'?t('Loadout &amp; loot','Equipamiento y botín')
      :t('Classic siege','Asedio clásico')
    goal=t('Plant or defuse','Planta o desactiva')
    objectives.push([t('Resolve the final objective','Completa el objetivo final'),
      t(`Clear one lane and both inner towers. Hold ${key('interact')} for 4 s to plant or 5 s to defuse. The countdown lasts 35 s.`,
        `Despeja un carril y las dos torres interiores. Mantén ${key('interact')} durante 4 s para plantar o 5 s para desactivar. La cuenta atrás dura 35 s.`)])
  }
  if(assault||race)objectives.push(
    [t('Follow the Vanguard','Sigue a la vanguardia'),
      singleLane?t('At 1:00 and 2:00, a champion joins each side in Mid. Escort yours to open a tower. Defeat theirs for a shared 300 CR.',
        'Al primer y segundo minuto sale un campeón por bando en el centro. Escolta al tuyo hasta una torre o frena al rival para compartir 300 CR.'):
      t('A champion joins each side every minute. The lane rotates Mid, Top, Bottom. Escort yours to open a tower or stop the enemy champion for a shared 300 CR bounty.',
        'Cada minuto sale un campeón por bando. El carril rota entre central, superior e inferior. Escolta al tuyo hasta una torre o frena al rival para compartir 300 CR.')],
    [t('Choose a lane bonus','Elige una ventaja de carril'),
      t(`At ${buy}, compare the effects on each item. Visible creep finishes can pay extra credits or restore health. Arc jumps to two nearby creeps once per second. Mend heals a wounded ally creep within 10 m. Giant deals double damage to Vanguards, engines and hard or ancient camps.`,
        `En ${buy}, compara los efectos. Las bajas de súbditos visibles pueden dar créditos o salud. Arco salta a dos súbditos cada segundo. Cura sana a un súbdito aliado a 10 m. Coloso duplica el daño contra vanguardias, máquinas y campamentos difíciles o ancestrales.`)],
    [t('Concussion Orb','Orbe de conmoción'),
      touch?t('Tap Orb to throw it. A direct hit deals 140 damage to an open tower. A shield blocks the orb.',
        'Toca Orbe para lanzarlo. Un impacto directo causa 140 de daño a una torre sin escudo. El escudo bloquea el orbe.'):
      t(`Choose the orb with ${key('utility1')} or ${key('utility2')} and cast it with ${key('throw')}. A direct hit removes 140 HP from an open tower. A shield blocks the orb.`,
        `Elige el orbe con ${key('utility1')} o ${key('utility2')} y lánzalo con ${key('throw')}. Un impacto directo quita 140 PV a una torre sin escudo. El escudo bloquea el orbe.`)])
  const squad=[
    ...(assault?[[t('Rally on a wave','Reunirse con una oleada'),
      t(`After the horn, open ${map} and call a numbered wave. Allies can choose Join wave. Close the map and use ${follow} to meet it, even after a death. After arrival, press again to keep pace. Move to cancel. Take over near danger or an enemy tower. Allies within 10 m of the same troop at a tower can share a replay. Check the map for total lane damage.`,
        `Tras el cuerno, abre ${map} y elige una oleada numerada. Tus aliados pueden pulsar Unirme. Cierra el mapa y usa ${follow} para alcanzarla, incluso al reaparecer. Al llegar, repite para escoltarla. Muévete para cancelar. Toma el control si hay peligro o una torre rival. Dos aliados a 10 m del mismo súbdito junto a una torre pueden compartir una repetición. El mapa muestra el daño total en el carril.`)]]:[]),
    ...(battle?.rows??[]),
    [t('Call a push or a defense','Pide un avance o una defensa'),
      singleLane?t(`Use ${map} to call a push, defense or regroup in Mid. Use the side paths to flank.`,
        `Usa ${map} para pedir un avance, una defensa o una reunión en el centro. Usa las rutas laterales para flanquear.`):
      t(`Open the map with ${map} to call a lane push, defend or group up. Under My route, select a lane to run and pin it through respawns. Select it again to unpin. Use ${follow} to run.`,
        `Abre el mapa con ${map} para pedir un avance, una defensa o una reunión. En Mi ruta, elige un carril para correr y guardarlo al reaparecer. Vuelve a pulsarlo para soltarlo. Usa ${follow} para correr.`)+(battle?' '+mark:'')],
    [t('Break the caster’s protection','Rompe la protección del mago'),
      t('The caster protects nearby melee creeps in its wave. Defeat the caster or get within 12 m of the protected creep.',
        'El mago protege a los súbditos cuerpo a cuerpo cercanos de su oleada. Derrótalo o acércate a 12 m o menos del súbdito protegido.')],
  ]
  if(assault)squad.push([t('Take time to plan','Tómate tiempo para planear'),
    t(`In Solo, open the map with ${map} and choose Plan at ¼×. The whole match slows while you read the lanes. Close the map to return to full speed. Shared matches always run at normal speed.`,
      `En solitario, abre el mapa con ${map} y elige Planear a ¼×. Toda la partida se ralentiza mientras estudias los carriles. Al cerrar el mapa vuelve la velocidad normal. Las partidas compartidas siempre siguen a velocidad normal.`)])
  if(assault)squad.push([t('Win a camp banner','Gana un estandarte'),
    t(`From 1:00, mark a gold flag on ${map}. Help clear the camp and finish within ${CAMP_REACH} m. Your nearest lane sends regular melee creeps with +${CAMP_BANNER_HP} HP each for 1, 2, 3 or 4 waves. Bigger camps last longer. More clears add waves.`,
      `Desde 1:00, marca una bandera dorada en ${map}. Ayuda a despejar el campamento y termina a ${CAMP_REACH} m o menos. La infantería normal del carril más cercano gana +${CAMP_BANNER_HP} PS por unidad durante 1, 2, 3 o 4 oleadas. Los campamentos grandes duran más. Cada victoria añade oleadas.`)])
  if(assault)squad.push([t('Ring the River Bell','Toca la campana del río'),
    t(`At 2:00 the north rune opens for 25 s. Hold its ring for 4 s. Rivals pause progress. The winners get an extra engine at 2:30 if the lane has room. It goes Top unless a living teammate chooses a lane on ${map}. The first choice locks for both sides to see. Use Meet engine on the map after launch to join it. The Bell switches banks every two minutes.`,
      `A las 2:00 se abre el círculo de la runa norte durante 25 s. Mantenlo 4 s sin rivales. El equipo ganador envía una máquina extra a las 2:30 si hay espacio. Va arriba salvo que un aliado vivo elija el carril en ${map}. La primera orden es definitiva y pública. Tras la salida, usa Ir a la máquina en el mapa. La campana alterna orillas cada dos minutos.`)])
  if(assault)squad.push([t('Hire a Vanguard','Contrata una vanguardia'),
    t(`At 4:15 open ${map} and choose a lane. One teammate can pay 1,500 CR for an extra Vanguard at 5:00. Double up on Top or push a second lane. Both teams see the orders. A full lane refunds the cost. The offer repeats every five minutes.`,
      `A los 4:15 abre ${map} y elige un carril. Alguien del equipo puede pagar 1.500 CR por otra vanguardia a los 5:00. Refuerza el carril superior o presiona en otro. Las órdenes son públicas. Si el carril está lleno se devuelve el coste. Se repite cada cinco minutos.`)])
  if(assault)squad.push([t('Choose a siege lane','Elige el carril de asedio'),
    t(`Every fourth wave, use ${map} to send two siege engines down one lane and leave another empty of engines. Orders close 10 s before launch. Both teams see the choice. Defend the double push or advance where the enemy is thin.`,
      `Cada cuarta oleada, usa ${map} para enviar dos máquinas de asedio por un carril y dejar otro sin ellas. Decide hasta 10 s antes de la salida. Ambos equipos ven la elección. Defiende el avance doble o ataca el carril debilitado.`)])
  if(!race&&!unknown)squad.push([t('Field objectives','Objetivos del mapa'),
    t('Roshan’s Aegis revives its bearer once. The Tormentor appears at 15:00. Its horn strengthens your next wave in every lane.',
      'La Égida de Roshan revive una vez a quien la porta. El Torturador aparece en el minuto 15. Su cuerno refuerza la siguiente oleada de los tres carriles.')+(battle?' '+defenses:'')])
  const hero=[
    [t('Recover together','Recupera vida en equipo'),
      t('After 4 s out of combat, stay within 8 m of a visible ally to heal until you reach 60 HP. Clear camps together for health and credits.',
        'Tras 4 s sin combatir, quédate a 8 m o menos de un aliado visible para recuperar vida hasta llegar a 60. Completa campamentos en equipo para ganar vida y créditos.')],
  ]
  if(assault||race)hero.push([t('Return armor','Armadura al volver'),
    t(`You respawn with ${RETURN_ARMOR} armor. The shield beside your health absorbs half of each enemy hit, rounded down, until empty. Both supply slots stay free.`,
      `Al reaparecer recibes ${RETURN_ARMOR} puntos de armadura. El escudo junto a tu vida absorbe la mitad de cada golpe enemigo, redondeada hacia abajo, hasta agotarse. Las dos ranuras de suministros quedan libres.`)+
      (assault?t(' Aegis revives you without armor.',' La Égida te revive sin armadura.'):'')])
  if(assault)hero.push(
    [t('Share supplies','Comparte suministros'),
      t(`Collect a fallen hero’s crest to resupply and heal nearby allies. While alive, open Field aid anywhere with ${buy}. A kit costs 900 CR. Outside the fountain, an ally at 70 HP or less recovers 30 HP after 4 s out of combat.`,
        `Recoge el emblema de un héroe caído para reabastecerte y curar a aliados cercanos. Mientras vivas, abre el botiquín con ${buy} desde cualquier lugar. Por 900 CR, un aliado fuera de la fuente con 70 de vida o menos recupera 30 tras 4 s sin combatir.`)],
    [t(`Wave clash · up to ${xp.wave} XP`,`Choque de oleadas · hasta ${xp.wave} XP`),waveXpGuide(es)],
    [t(`Battle cry · up to ${xp.rally} XP`,`Grito de guerra · hasta ${xp.rally} XP`),cryXpGuide(es)],
    [t('Earn match XP','Gana experiencia'),
      t(`Face a creep as it falls. The last hit earns ${xp.finish} XP. If you helped in the last 6 s and stay alive within 20 m, an allied finish earns you ${xp.laneAssist}. Restore health with Field aid or a Medic dressing for ${xp.heal} per different ally, once each match.`,
        `Mira al súbdito cuando caiga. El golpe final vale ${xp.finish} XP. Si lo dañaste en los últimos 6 s y sigues con vida a 20 m o menos, ganas ${xp.laneAssist} si lo remata tu bando. Curar con un botiquín o vendaje otorga ${xp.heal} por aliado distinto, una vez por partida.`)],
    [t('Level up together','Sube de nivel en equipo'),
      t(`Defeat a hero for ${xp.hero} XP, assist for ${xp.assist}, claim a new Watcher for ${xp.watcher} or help clear a camp for ${xp.camp}. Watch your wave hit a tower from within 16 m for ${xp.escort} once per tower. Levels last through death and reset each match.`,
        `Gana ${xp.hero} XP por una baja de héroe, ${xp.assist} por asistencia, ${xp.watcher} por un Vigilante nuevo o ${xp.camp} por ayudar a despejar un campamento. Ver a tu oleada golpear una torre a 16 m o menos da ${xp.escort} una vez por torre. Conservas el nivel al morir. Se reinicia en cada partida.`)],
    [t('Choose talents','Elige talentos'),
      t(`Press ${buy} to see your progress. Each level shortens your next hero ability cooldown by 5%, up to 20%. At level 2 (50 XP), open Talents to change how your next ability works. Switch for free, even in the field. Level 3 pays ${levelCredits[3]} CR. Level 4 pays ${levelCredits[4]} CR and adds a team effect. At level 5, protect a reinforcement beacon to call two soldiers.`,
        `Pulsa ${buy} para ver tu progreso. Cada nivel reduce la próxima recarga de tu habilidad de héroe un 5 %, hasta un 20 %. En el nivel 2 (50 XP), abre Talentos para cambiar tu próximo uso. Puedes cambiar gratis en pleno combate. Ganas ${levelCredits[3]} CR en el nivel 3. El nivel 4 da ${levelCredits[4]} CR y añade un efecto de equipo. En el 5, protege una baliza de refuerzo para llamar a dos soldados.`)])
  else hero.push([t('Prepare at base','Prepárate en la base'),
    t(`Open the armory with ${buy} to check your credits and equipment. Use the map ${map} to find your squad before leaving base.`,
      `Abre la armería con ${buy} para consultar tus créditos y equipo. Localiza a tu escuadra en el mapa ${map} antes de salir de la base.`)])
  const movement=touch?[]:[
    [t('Follow a lane','Sigue un carril'),
      t(`Use ${follow} to follow the current call or the route offered at base. You can switch views on the way. Move manually to cancel. If travel stops during a connection loss, choose the route again once controls return.`,
        `Usa ${follow} para seguir una orden o la ruta que se ofrece en la base. Puedes cambiar de vista por el camino. Muévete para cancelar. Si la conexión interrumpe la marcha, vuelve a elegir la ruta cuando recuperes el control.`)],
    [t('Overhead camera','Cámara elevada'),escape(overheadLookText(binds,lang,true)),'manual-arena-look'],
  ]
  if(race)movement.push([t('Get back to the fight','Vuelve al combate'),
    singleLane?t(`After ${RACE_RESPAWN_SECONDS} s you return near your second Mid tower when safe, or at the fountain. You keep your purchased primary with fresh ammo.`,
      `Tras ${RACE_RESPAWN_SECONDS} s vuelves junto a la segunda torre central si es seguro, o en la fuente. Conservas tu arma principal comprada y recuperas la munición.`):
    t(`You respawn in ${RACE_RESPAWN_SECONDS} s. Queue gear with ${buy} while down or shop at the fountain. Start running from the fountain within ${FOUNTAIN_RUN.ready} s for up to ${FOUNTAIN_RUN.seconds} s at +75% speed. Combat and jumps end the sprint.`,
      `Reapareces en ${RACE_RESPAWN_SECONDS} s. Encarga equipo con ${buy} mientras esperas o compra en la fuente. Empieza a correr desde la fuente en los primeros ${FOUNTAIN_RUN.ready} s para ganar un 75 % de velocidad durante un máximo de ${FOUNTAIN_RUN.seconds} s. El combate y los saltos cortan el impulso.`)])
  if(assault)movement.push([t('Plan your return','Prepara tu regreso'),
    t(`Off the road with no order, ${follow} guides you to a nearby lane. After a death, choose a wave${shortcut('wave')} or a post${shortcut('post')}. Arrival estimates include the wait. Pick again to clear and browse other routes. Press ${follow} while down to run on respawn, or wait and press it after returning. Press again or move to cancel. Opening a menu or losing the route or connection cancels the queued run. From the fountain, start within 12 s for up to 8 s at +75% speed. Combat and jumps end the sprint.`,
      `Si te alejas del camino sin una orden activa, ${follow} te guía a un carril cercano. Tras morir, elige una oleada${shortcut('wave')} o una torre${shortcut('post')}. La llegada estimada incluye la espera. Repite para borrar y ver otras rutas. Pulsa ${follow} mientras esperas para correr al volver o púlsalo después de volver. Repite o muévete para cancelar. Abrir un menú o perder la ruta o la conexión cancela la salida automática. En la Fuente, corre en los primeros 12 s para ganar un 75 % de velocidad durante un máximo de 8 s. El combate y los saltos cortan el impulso.`)],
    [t('Start closer','Sal más cerca'),
      t(`If the route offers a faster start, request it${shortcut('pad')} before the last 1.5 s. Use the same control to switch back. Both towers must stand and the pad must stay clear. You start at your second tower without spawn protection or sprint. If the pad closes, you return to the fountain.`,
        `Si la ruta ofrece un atajo, solicítalo${shortcut('pad')} antes de los últimos 1,5 s. Repite para cancelar. Las dos torres deben seguir en pie y la zona debe estar despejada. Sales en tu segunda torre sin protección de regreso ni impulso. Si el puesto se cierra, vuelves a la Fuente.`)],
    [t(`Buyback · Fountain in ${delay} s`,`Recompra · Fuente en ${delay} s`),
      t(`While dead, open the armory ${buy}, choose Buyback and confirm with “Spend ${price}”. This locks in the fountain for this return and cancels any forward pad. Once per seat per match. You must save at least ${minSaved} s and cover queued gear. Unavailable during Aegis revival.`,
        `Tras morir, abre la armería ${buy}, elige Recompra y confirma con «Gastar ${price}». Así fijas la Fuente para este regreso y anulas el puesto avanzado. Una vez por plaza y partida. Debes ahorrar al menos ${minSaved} s y poder pagar el equipo pedido. No se aplica si te revive la Égida.`)])
  const exercise=playing&&practiceGuide(exerciseMode,touch,t,key,crest,icon)
  const chapters=exercise||[
    ['objective',t('Objective','Objetivo'),'tower',mode,goal,lanes(singleLane),battle?.jump??defenses,objectives],
    ['squad',t('Squad','Escuadra'),'flag',t('Team orders','Órdenes de equipo'),battle?.label??t('Plan the next wave','Prepara la siguiente oleada'),battle?.art??crest(icon('map')),
      battle?.intro??mark,squad],
    ['hero',t('Hero','Héroe'),'heart',t('Field support','Apoyo en combate'),t('Help your allies','Ayuda a tus aliados'),crest(icon('medic')),
      touch?t('Tap Q to use your ability.','Toca Q para usar tu habilidad.'):
        t(`Use your hero ability with ${key('tool')}.`,`Usa la habilidad de tu héroe con ${key('tool')}.`),hero],
    ['movement',t('Movement','Movimiento'),'compass',t('Travel and view','Marcha y vista'),t('Find your lane','Encuentra tu carril'),crest(icon('compass')),
      t(`Switch between first person and overhead with ${key('camera')}.`,`Alterna entre primera persona y vista elevada con ${key('camera')}.`),movement],
  ]
  if(touch&&!exercise){
    chapters[3]=['movement',t('Controls','Controles'),'compass',mode?chapters[0][3]:t('On the field','En el campo'),
      t('Touch controls','Control táctil'),crest(icon('compass')),t('Tap pause to change views.','Toca pausa para cambiar la vista.'),[
        ...touchGuide(t),
        [t('Orders and shopping','Órdenes y compras'),t('Tap the minimap for orders, Run lane to follow your route or Shop to buy or reserve gear.',
          'Toca el minimapa para dar órdenes, Correr para seguir tu ruta o Tienda para comprar o reservar equipo.')],
        [t('Abilities','Habilidades'),t('Tap Q to use your ability. Tap a supply to use it. Hold Use beside an objective.',
          'Toca Q para activar tu habilidad. Toca un suministro para usarlo. Mantén Usar junto a un objetivo.')],
        ...movement
      ]]
  }
  const selected=chapters.some(([id])=>id===topic)?topic:'objective'
  function step([heading,text,anchor],i){
    const detail='<p class="copy"'+(anchor?' id="'+anchor+'"':'')+'>'+text+'</p>'
    const row=i<3?'<div><h4><b>'+heading+'</b></h4>'+detail+'</div>':
      '<details><summary>'+heading+'</summary>'+detail+'</details>'
    return '<li class="doc-step"><span aria-hidden="true">'+String(i+1).padStart(2,'0')+'</span>'+row+'</li>'
  }
  const action=(attrs,name,symbol)=>`<button type="button" class="secondary" ${attrs}>${icon(symbol)}<span>${name}</span></button>`
  return `<div class="field-manual" lang="${es?'es':'en'}">
    <div class="manual-tabs" role="tablist" aria-label="${t('Manual topics','Temas del manual')}">
      ${chapters.map(([id,label,symbol])=>`<button type="button" role="tab" id="manual-tab-${id}" data-manual-topic="${id}" aria-controls="manual-page-${id}" aria-selected="${selected===id}" tabindex="${selected===id?0:-1}">${icon(symbol)}${label}</button>`).join('')}
    </div>
    ${chapters.map(([id,,,category,title,art,hint,rows])=>`<section role="tabpanel" tabindex="0" id="manual-page-${id}" aria-labelledby="manual-tab-${id}"${selected===id?'':' hidden'}>
      <div class="manual-layout">
        <header class="manual-intro"><span>${category}</span><h3>${title}</h3>${art}<p>${hint}</p>
          <button type="button" class="manual-read" aria-controls="manual-page-${id}" hidden></button></header>
        <ol class="doc-grid">${rows.map(step).join('')}</ol>
      </div>
    </section>`).join('')}
    <div class="doc-actions">
      ${playing?'':`<span class="manual-practice">${t('Practice','Práctica')}</span>
        ${action('data-start="training"',t('Lane drill','Práctica de carril'),'flag')}
        ${action('data-start="range"',t('Aim range','Campo de tiro'),'cross')}
        ${action('data-start="tour"',t('Map tour','Recorrido del mapa'),'map')}`}
      ${touch?'':action('data-panel="controls"',t('Key bindings','Asignación de teclas'),'settings')}
    </div>
  </div>`
}

// The browser can hide its scrollbar. Give long articles a visible way to
// advance, including after fonts load or the available height changes.
function wireReader(content,es){
  const button=content.querySelector('.manual-read')
  const rows=content.querySelector('.doc-grid'),intro=content.querySelector('.manual-intro')
  const atEnd=()=>content.scrollTop+content.clientHeight>=content.scrollHeight-1
  function label(){
    const text=atEnd()?(es?'Volver arriba ↑':'Back to top ↑'):(es?'Ver más ↓':'Read more ↓')
    if(button.textContent!==text)button.textContent=text
  }
  function measure(){
    if(content.hidden)return
    // On narrow screens the introduction flows above the steps.
    const stacked=getComputedStyle(intro).position!=='sticky'
    const height=rows.offsetHeight+(stacked?intro.offsetHeight-(button.hidden?0:button.offsetHeight+parseFloat(getComputedStyle(intro).rowGap)):0)
    button.hidden=height<=content.clientHeight+1
    label()
  }
  button.addEventListener('click',()=>{
    if(atEnd())content.scrollTop=0
    else content.scrollTop+=Math.max(1,content.clientHeight-36)
    label()
    if(!button.getClientRects().length||button.getBoundingClientRect().bottom<content.getBoundingClientRect().top)
      content.focus({preventScroll:true})
  })
  content.addEventListener('scroll',label,{passive:true})
  content.addEventListener('keydown',event=>{
    if(event.target!==content||event.altKey||event.ctrlKey||event.metaKey||event.isComposing)return
    if(!['ArrowDown','ArrowUp','Home','End','PageDown','PageUp',' '].includes(event.key))return
    // Leave native scrolling intact even if the same key has a match binding.
    event.stopPropagation()
  })
  const observer=new ResizeObserver(measure)
  observer.observe(content)
  observer.observe(rows)
}

// Bind to the new tablist only. Replacing the panel removes its listeners.
// Tab reaches the scrollable article and the persistent practice shortcuts.
export function wireFieldManual(root,onTopic=()=>{}){
  const tabs=root.querySelector('.manual-tabs')
  if(!tabs)return
  const buttons=[...tabs.querySelectorAll('[data-manual-topic]')]
  const page=button=>root.querySelector('#'+button.getAttribute('aria-controls'))
  for(const content of root.querySelectorAll('.field-manual [role=tabpanel]'))
    wireReader(content,content.closest('.field-manual').lang==='es')
  function select(next){
    if(next.getAttribute('aria-selected')!=='true'){
      for(const button of buttons){
        const active=button===next
        button.tabIndex=active?0:-1
        button.setAttribute('aria-selected',String(active))
        page(button).hidden=!active
      }
      page(next).scrollTop=0
      onTopic(next.dataset.manualTopic)
    }
    next.focus({preventScroll:true})
  }
  tabs.addEventListener('click',event=>{
    const button=event.target.closest('[data-manual-topic]')
    if(button)select(button)
  })
  const jump=root.querySelector('[data-manual-jump]')
  jump?.addEventListener('click',()=>select(buttons.find(b=>b.dataset.manualTopic===jump.dataset.manualJump)))
  tabs.addEventListener('keydown',event=>{
    if(event.altKey||event.metaKey||event.ctrlKey||event.isComposing)return
    const current=event.target.closest('[data-manual-topic]'),i=buttons.indexOf(current)
    if(i<0)return
    const index={ArrowLeft:(i+buttons.length-1)%buttons.length,ArrowRight:(i+1)%buttons.length,Home:0,End:buttons.length-1}[event.key]
    const content=page(current)
    const distance={PageDown:content.clientHeight*.85,PageUp:-content.clientHeight*.85,ArrowDown:48,ArrowUp:-48}[event.key]
    if(index===undefined&&distance===undefined)return
    event.preventDefault()
    event.stopPropagation()
    if(index!==undefined)select(buttons[index])
    else content.scrollTop+=distance
  })
}
