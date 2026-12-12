import {laneLabel} from './lane-map.js'

function describe(row,es) {
  const n=row.amount, tier=row.tier
  const tower=!tier ? '' : tier===4 ? (es?'una torre interior':'an inner tower') :
    (es?'la torre '+laneLabel(row.lane,true).toLowerCase():'the '+laneLabel(row.lane,false)+' tower')+' T'+tier
  const level=(es?'Nivel ':'Level ')+row.level
  const rival={
    scout:['Scout','Explorador'],warden:['Warden','Guardián'],medic:['Medic','Médico'],
    quartermaster:['Quartermaster','Intendente'],trickster:['Trickster','Embaucador']
  }[row.rival]?.[es?1:0]
  const lane=laneLabel(row.lane,es)
  const unit={siege:['siege engine','máquina de asedio'],ranged:['caster','lanzador'],melee:['melee creep','súbdito cuerpo a cuerpo']}[row.unit]
  const unlock=({2:['Unlocked talents','Desbloqueaste talentos'],3:['Ability cooldown reduced by 10%','Recarga de habilidad un 10 % más corta'],4:['Unlocked your signature ability','Desbloqueaste tu habilidad distintiva'],5:['Unlocked reinforcements','Desbloqueaste los refuerzos']})[row.level]
  const labels={
    ancient:['flag','Landed the final hit on the Ancient','Diste el golpe final al Ancestro'],
    fracture:['flag','Fractured the enemy Ancient','Fracturaste el Ancestro rival'],
    tower:['tower','Destroyed '+tower,'Destruiste '+tower],
    rally:['flag','Wave '+row.wave+' with '+row.ally+' · '+(n?'Took ':'Hit ')+tower,
      'Oleada '+row.wave+' con '+row.ally+' · '+(n?'Derribasteis ':'Golpeasteis ')+tower],
    hold:['shield','Cleared the last escort · Shield restored with '+n+' HP',
      'Eliminaste al último escolta · Escudo restaurado con '+n+' PV'],
    echo:['trickster','Watch a rival turn toward your steps','Mira cómo un rival gira hacia tus pasos'],
    bell:['flag','Helped win the River Bell · '+(row.lane==='top'?'North':'South'),
      'Ganaste la campana con tu equipo · '+(row.lane==='top'?'Norte':'Sur')],
    rush:['tower','Rush · Your wave hit '+tower,'Carga · Tu oleada golpeó '+tower],
    save:['shield','Saved the last escort · '+(row.finisher?row.finisher+' took '+tower:row.down?'Tower fell':
      (row.partner?'With '+row.partner+' · ':'')+row.damage+' team damage in 2 s'),
      'Salvaste al último escolta · '+(row.finisher?row.finisher+' derribó '+tower:row.down?'Torre derribada':
      (row.partner?'Con '+row.partner+' · ':'')+row.damage+' de daño del equipo en 2 s')],
    finishSave:['tower',row.ally+' saved the last escort. You '+(n?'took ':'hit ')+tower,
      row.ally+' salvó al último escolta. '+(n?'Derribaste ':'Golpeaste ')+tower],
    guard:['shield','Your Guard blocked '+n+(n===1?' bolt':' bolts'),
      'Tu Guardia bloqueó '+n+(n===1?' proyectil':' proyectiles')],
    escort:['tower','Escorted a wave to '+tower,'Escoltaste una oleada hasta '+tower],
    watcher:['scout','Activated a Watcher','Activaste un vigía'],
    camp:['map','Helped clear a jungle camp','Ayudaste a despejar un campamento'],
    assist:['shield',rival?'Assist against the '+rival:'Assist credited',rival?'Asistencia contra el '+rival:'Asistencia registrada'],
    laneAssist:['shield','Helped defeat a lane creep','Ayudaste a derrotar a un súbdito'],
    finish:['swords',lane&&unit?'Last hit on a '+unit[0]+' · '+lane:'Finished a lane creep',
      lane&&unit?'Golpe final · '+unit[1]+' · '+lane:'Diste el golpe final a un súbdito'],
    hero:['swords',rival?'Elimination against the '+rival:'Elimination credited',rival?'Eliminación del '+rival:'Eliminación registrada'],
    aid:['heart','Your aid restored '+n+' HP to an ally','Tu ayuda restauró '+n+' PV a un aliado'],
    dressing:['medic','Restored '+n+' HP to an ally','Curaste '+n+' PV a un aliado'],
    level:['flag',unlock?.[0]??'Reached level '+row.level,unlock?.[1]??'Llegaste al nivel '+row.level],
    scout:['scout','Marked '+n+(n===1?' enemy':' enemies')+' in one scan',
      'Marcaste a '+n+(n===1?' rival':' rivales')+' en un barrido'],
    warden:['warden','Restored '+n+' HP to the wave','Restauraste '+n+' PV a la oleada'],
    quartermaster:['quartermaster','Added '+n+' rounds to reserves','Añadiste '+n+' balas a las reservas'],
    medic:['medic','Spread '+n+' HP of healing beyond the patient','Curaste '+n+' PV además de atender al paciente'],
    trickster:['trickster','Created a smoke screen with the decoy','Creaste una cortina de humo con el señuelo']
  }
  const label=labels[row.kind==='signature'?row.role:row.kind]
  if(!label)return null
  const turn=row.kind==='echo'?{follow:row.follow,stepAt:row.stepAt,degrees:row.degrees}:{}
  return {at:row.at,tick:row.tick,...turn,icon:label[0],text:label[es?2:1]+(row.level && row.kind!=='level'?' · '+level:'')}
}

export function assaultMoments(state,me,es) {
  const xp=me?.matchXp
  if(state.phase!=='ended' || state.variant!=='ancient-assault' || !Array.isArray(xp?.moments))return null
  return {
    heading:es?'Revive tus jugadas':'Watch your plays',
    rank:(es?'Nivel ':'Level ')+xp.level+' · '+xp.xp+' XP',
    rows:xp.moments.map(row=>describe(row,es)).filter(Boolean),
    tip:xp.level<3?(es?
      'En tu próxima partida, ayuda a un súbdito con Carga o Guardia y avanza con tu oleada hasta el choque. Así desbloqueas Talentos en el nivel 2.':
      'Next match, help a troop with Rush or Guard and move with your wave as it clashes. Together these unlock Talents at level 2.'):
      es?'Escolta una oleada. Gana experiencia al verla golpear una torre nueva a 16 m o menos.':
      'Escort a wave to an enemy tower. Watch the wave hit from within 16 m to earn XP once per tower.'
  }
}
