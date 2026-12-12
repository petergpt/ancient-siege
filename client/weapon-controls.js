export const bindingDefaults = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  fire: 'Mouse0',
  scope: 'Mouse2',
  jump: 'Space',
  walk: 'ShiftLeft',
  crouch: 'ControlLeft',
  interact: 'KeyE',
  reload: 'KeyR',
  primary: 'Digit1',
  sidearm: 'Digit2',
  knife: 'Digit3',
  lastGun: 'KeyF',
  recover: 'KeyY',
  nextWeapon: [],
  previousWeapon: [],
  utility1: 'Digit4',
  utility2: 'Digit5',
  throw: 'KeyG',
  tool: 'KeyQ',
  ping: 'KeyZ',
  buy: 'KeyB',
  map: 'KeyM',
  camera: 'KeyO',
  followLane: 'KeyJ',
  scoreboard: 'Tab',
  pause: 'Escape',
  recall: 'KeyT',
  useItem: 'KeyH',
  voice: 'KeyV',
  chat: 'Enter',
  drop: 'KeyX',
  cry: 'KeyC',
  guard: 'Mouse1',
}

const weaponActions = ['primary', 'sidearm', 'knife', 'lastGun', 'nextWeapon', 'previousWeapon']
const backupBindings = {knife:['KeyN','Digit6'], lastGun:['KeyL','KeyN'], recover:['KeyU','KeyJ'],
  cry:['KeyN','KeyU','KeyI','KeyP','Digit6','Digit7','Digit8','Digit9','Digit0','BracketLeft','BracketRight']}
const labels = {cry:'Rush / crouch for Guard',guard:'Guard directly',camera:'Switch view',followLane:'Follow lane',recover:'Quick recovery',scope:'Aim / scope', primary:'Primary weapon', sidearm:'Sidearm', knife:'Knife', lastGun:'Last gun',
  nextWeapon:'Next weapon', previousWeapon:'Previous weapon', utility1:'Utility slot 1', utility2:'Utility slot 2'}

const spanishActions = {
  cry:'Carga / agáchate para Guardia',guard:'Guardia directa',
  camera:'Cambiar vista',followLane:'Seguir carril',forward:'Avanzar', back:'Retroceder', left:'Moverse a la izquierda', right:'Moverse a la derecha',
  fire:'Disparar', scope:'Apuntar con la mira', jump:'Saltar', walk:'Caminar', crouch:'Agacharse',
  interact:'Interactuar', reload:'Recargar', primary:'Arma principal', sidearm:'Pistola', knife:'Cuchillo',
  lastGun:'Última arma', recover:'Recuperación rápida', nextWeapon:'Arma siguiente',
  previousWeapon:'Arma anterior', utility1:'Equipo auxiliar 1', utility2:'Equipo auxiliar 2',
  throw:'Lanzar', tool:'Herramienta', ping:'Marcar', buy:'Comprar', map:'Mapa',
  scoreboard:'Marcador', pause:'Pausa', recall:'Volver a la fuente', useItem:'Usar objeto',
  voice:'Voz', chat:'Chat', drop:'Soltar arma',
}

export function bindingLabel(action, language='en') {
  if (language==='es' && spanishActions[action]) return spanishActions[action]
  return labels[action] ?? action[0].toUpperCase() + action.slice(1).replace(/([A-Z])/g,' $1')
}

const spokenKeys = {
  Mouse0:['Left mouse button','Botón izquierdo del ratón'], Mouse1:['Middle mouse button','Botón central del ratón'],
  Mouse2:['Right mouse button','Botón derecho del ratón'], WheelUp:['Wheel up','Rueda hacia arriba'],
  WheelDown:['Wheel down','Rueda hacia abajo'], ControlLeft:['Left Control','Control izquierdo'],
  ControlRight:['Right Control','Control derecho'], ShiftLeft:['Left Shift','Mayús izquierda'],
  ShiftRight:['Right Shift','Mayús derecha'], AltLeft:['Left Alt','Alt izquierda'], AltRight:['Right Alt','Alt derecha'],
  ArrowLeft:['Left arrow','Flecha izquierda'], ArrowRight:['Right arrow','Flecha derecha'],
  ArrowUp:['Up arrow','Flecha arriba'], ArrowDown:['Down arrow','Flecha abajo'],
  BracketLeft:['Left bracket','Corchete izquierdo'], BracketRight:['Right bracket','Corchete derecho'],
  MetaLeft:['Left Meta','Meta izquierda'], MetaRight:['Right Meta','Meta derecha'],
  Space:['Space','Espacio'], Enter:['Enter','Intro'], Tab:['Tab','Tabulador'], Escape:['Escape','Escape'],
}

export function bindingKeyName(code, keycap, language='en') {
  if (/^Mouse\d+$/.test(code) && !spokenKeys[code] && language==='es')
    return 'Botón '+(Number(code.slice(5))+1)+' del ratón'
  return spokenKeys[code]?.[language==='es'?1:0] ?? keycap
}

export function bindingButtonName(action, index, code, keycap, capturing, language='en') {
  const es=language==='es'
  const slot=es ? (index?'asignación alternativa':'asignación principal') : (index?'alternate binding':'primary binding')
  const spoken=bindingKeyName(code,keycap,language)
  const assigned=code ? (es?'asignada a ':'assigned to ')+spoken : (es?'sin asignar':'unassigned')
  const prompt=capturing ? (es?' — Pulsa una tecla o un botón del ratón.':' — Press a key or mouse button.') : ''
  return [bindingLabel(action,language),slot,assigned].join(', ')+prompt
}

export const acceptsWheel = action => weaponActions.includes(action)

export function wheelBinding(event,controlHeld=false) {
  if ((event.ctrlKey && !controlHeld) || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return null
  return event.deltaY > 0 ? 'WheelDown' : 'WheelUp'
}

// Existing bindings own their physical controls, including old utility slots 3 and 4.
// Assign defaults to newly added actions only after checking every saved action.
export function loadBindings(saved={},version) {
  const bindings={}, used=new Set()
  // Retire only the original redundant shortcut. Preserve a customized C,
  // including a player's only binding, and never migrate it a second time.
  if(saved?.cry===undefined && saved?.knife?.length===2 &&
     saved.knife[0]==='Digit3' && saved.knife[1]==='KeyC')
    saved={...saved,knife:['Digit3']}
  // Older clients serialized the full binding table on any settings change.
  // Sparse or customized wheel assignments are evidence of an explicit choice.
  const factoryWheelPair = version !== 2 && Object.keys(bindingDefaults).every(action=>['camera','followLane','cry','guard'].includes(action)||Array.isArray(saved?.[action])) &&
    saved.nextWeapon.length === 1 && saved.nextWeapon[0] === 'WheelDown' &&
    saved.previousWeapon.length === 1 && saved.previousWeapon[0] === 'WheelUp'
  for (const action of Object.keys(bindingDefaults)) {
    if (factoryWheelPair && (action==='nextWeapon' || action==='previousWeapon')) continue
    const value=saved?.[action]
    const keys=Array.isArray(value) ? value : [value]
    if (keys.length>2 || !keys.every(code=>typeof code==='string' && /^[a-z0-9]{1,32}$/i.test(code))) continue
    bindings[action]=[...new Set(keys.filter(code=>!used.has(code) &&
      (!['WheelUp','WheelDown'].includes(code) || acceptsWheel(action))))]
    for (const code of bindings[action]) used.add(code)
  }
  for (const [action,value] of Object.entries(bindingDefaults)) {
    if (Object.hasOwn(bindings,action)) continue
    const keys=(Array.isArray(value)?value:[value]).filter(code=>!used.has(code))
    if (!keys.length) {
      const backup=backupBindings[action]?.find(code=>!used.has(code))
      if (backup) keys.push(backup)
    }
    bindings[action]=keys
    for (const code of keys) used.add(code)
  }
  return bindings
}

// Resolve gestures against the living owner's actual equipment. Prediction only
// remembers a submitted slot until the next scoped input acknowledgement.
export function createWeaponSelection(storage) {
  let life=null, currentGun=null, priorGun=null, pending=null
  const key='siege.lastGun'
  function observe(player,matchId,ack) {
    const nextLife=player && player.hp>0 ? [matchId,player.id,player.deaths].join('/') : null
    if (life!==nextLife) {
      currentGun=null;priorGun=null;pending=null;life=nextLife
      if (nextLife && storage) {
        try {
          const saved=JSON.parse(storage().getItem(key))
          if (saved?.life===nextLife) {
            currentGun=saved.currentGun;priorGun=saved.priorGun
          }
        } catch {} // Memory-only seats retain control when browser storage is unavailable.
      }
    }
    if (!nextLife) return
    if (pending && (ack>=pending.seq || player.slot===pending.slot)) pending=null
    if (['primary','sidearm'].includes(player.slot) && currentGun!==player.slot) {
      priorGun=currentGun;currentGun=player.slot
      if (storage) {
        try {storage().setItem(key,JSON.stringify({life,currentGun,priorGun}))} catch {}
      }
    }
  }
  function select(action,player,seq) {
    if (!player || player.hp<=0 || !acceptsWheel(action)) return null
    const slots=['primary','sidearm','knife'].filter(slot=>slot==='knife' || player[slot])
    const current=pending?.slot??player.slot
    let wanted=action
    if (action==='lastGun') {
      const choices=current==='knife' ? [currentGun,'primary','sidearm'] : [priorGun,'primary','sidearm']
      wanted=choices.find(slot=>slot!==current && slots.includes(slot))
    } else if (action==='nextWeapon' || action==='previousWeapon') {
      const index=slots.indexOf(current), direction=action==='nextWeapon' ? 1 : -1
      wanted=slots[(Math.max(0,index)+direction+slots.length)%slots.length]
    }
    if (!slots.includes(wanted) || current===wanted) return null
    pending={slot:wanted,seq}
    return wanted
  }
  return {observe,select,clearPending(){pending=null}}
}

export function createWheelSteps() {
  let last=-Infinity, previous=null
  return {
    step(event,now,controlHeld=false) {
      const code=wheelBinding(event,controlHeld)
      if (!code) return null
      // Many trackpads emit dozens of small deltas per gesture. Restrain repeats
      // in one direction; a deliberate reversal responds immediately.
      if (code===previous && now-last<90) return null
      last=now;previous=code
      return code
    },
    clear(){last=-Infinity;previous=null}
  }
}
