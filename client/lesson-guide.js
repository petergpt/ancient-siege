// Directions follow the north-up tactical map. Only private lessons use these prompts.
import { LANDMARKS, LANES, TRAINING_ROUTES } from '../game/map.js'

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
export function bearing(from, to) {
  return directions[(Math.round(Math.atan2(to.x - from.x, from.z - to.z) / (Math.PI / 4)) + 8) % 8]
}
function turnToward(from, to, tolerance=Math.PI/20) {
  const angle = Math.atan2(to.x - from.x, from.z - to.z) - (from.yaw || 0)
  const turn = Math.atan2(Math.sin(angle), Math.cos(angle))
  if (Math.abs(turn) > Math.PI * .75) return 'Turn around'
  if (Math.abs(turn) < tolerance) return 'Head straight'
  return turn > 0 ? 'Turn right' : 'Turn left'
}
function nearestIndex(points, target) {
  return points.reduce((nearest, point, i) => distance(point, target) < distance(points[nearest], target) ? i : nearest, 0)
}
export function rotationOptions(state, me) {
  if (state.mode !== 'training' || state.lesson?.title !== 'Call the rotation') return []
  const pit = LANDMARKS.find(p => p.kind === 'pit')
  const tower = state.structures.find(s => s.team === me.team && s.lane === 'mid' && s.tier === 1)
  if (!pit || !tower) return []
  const pitRoute = TRAINING_ROUTES?.[me.team] ?? [me, pit]
  const mid = LANES.mid, start = nearestIndex(mid, pitRoute[0]), end = nearestIndex(mid, tower)
  const turns = start <= end ? mid.slice(start + 1, end + 1) : mid.slice(end, start).reverse()
  return [
    { name: 'Roshan pit', symbol: '◇', color: '#f1c981', point: pit, route: pitRoute },
    { name: 'Mid outer tower', symbol: '□', color: '#a6deed', point: tower, route: [pitRoute[0], ...turns, tower] },
  ]
}
const tourEs = {
  'Fountain courtyard':'Patio de la fuente', 'Mid outer tower':'Torre exterior central',
  'Upper rune':'Runa superior', 'Upper river pit':'Foso superior del río',
  'North rim gate':'Puerta norte', 'Opposing Ancient':'Ancestro rival',
}
const turnEs = {'Head straight':'Sigue recto','Turn around':'Da la vuelta','Turn left':'Gira a la izquierda','Turn right':'Gira a la derecha'}

export function lessonGuide(state, me, key, language='en', touch=false) {
  const lesson = state.lesson
  if (!lesson) return null
  const es=language==='es'
  const options = rotationOptions(state, me)
  const tag = p => (es?bearing(me,p).replace('W','O'):bearing(me,p)) + ' · ' + Math.round(distance(me, p)) + (es?'\u00a0m':' m')
  const toward = lesson.goal ? ' ' + tag(lesson.goal) + '.' : ''
  const fire = key('fire'), forward = key('forward'), map = key('map'), use = touch?(es?'Usar':'Use'):key('interact')
  const mapHint=touch?(es?'Toca el minimapa':'Tap the minimap'):(es?'Pulsa ':'Open ')+map
  if (state.mode==='tour'&&lesson.goal){
    const title=es?tourEs[lesson.title]||lesson.title:lesson.title
    const turn=turnToward(me,lesson.goal,Math.atan2(1.7,Math.max(6,distance(me,lesson.goal))))
    const direction=es?turnEs[turn]:turn
    return {title,label:title,text:direction+' · '+tag(lesson.goal)+' · '+mapHint+(es?' para ver la ruta.':' for the route.'),options}
  }
  if (state.mode==='training'&&lesson.step===3&&lesson.goal){
    const d=distance(me,lesson.goal)
    const label=es?'Escolta la oleada':'Escort the wave'
    if(d<=2.2)return {title:label,label,text:es?'Espera aquí. Deja que tus tropas abran el escudo.':
      'Hold here. Let your wave open the shield.',options}
    return {title:label,label,text:es?'Sigue a tus tropas. Frena en la marca dorada.'+toward:
      'Follow your wave. Stop at the gold marker.'+toward,options}
  }
  if (options.length&&touch) {
    const turn=point=>turnToward(me,point)
    const name=es?{'Head straight':'Recto','Turn around':'Media vuelta','Turn left':'Izquierda','Turn right':'Derecha'}:
      {'Head straight':'Ahead','Turn around':'Behind','Turn left':'Left','Turn right':'Right'}
    const title=es?'Elige una ruta':'Choose a route'
    return {title,label:title,options,
      text:'◇ Roshan · '+tag(options[0].point)+' · '+name[turn(lesson.goal||options[0].point)]+'\n'+
        '□ '+(es?'Torre':'Tower')+' · '+tag(options[1].point)+' · '+name[turn(options[1].point)]+'\n'+mapHint+'.'}
  }
  if (options.length&&es) return {
    title:'Ataca en el foso o defiende el centro',label:'Elige una ruta',
    text:'◇ Foso de Roshan '+tag(options[0].point)+' · '+turnEs[turnToward(me,lesson.goal||options[0].point)]+' por la ruta dorada.\n'+
      '□ Torre central '+tag(options[1].point)+' · '+turnEs[turnToward(me,options[1].point)]+' por la ruta azul.\n'+
      mapHint+' para ver ambas rutas. Camina hacia una para elegir.',options,
  }
  if (options.length) return {
    title: 'Choose Roshan or defend mid',
    text: options[0].symbol + ' ' + options[0].name + ' ' + tag(options[0].point) + '. ' + turnToward(me, lesson.goal || options[0].point) + ' onto the gold route.\n' +
      options[1].symbol + ' ' + options[1].name + ' ' + tag(options[1].point) + '. ' + turnToward(me, options[1].point) + ' onto the blue route.\n' +
      mapHint + ' for both routes. Walk to choose.',
    options,
  }
  if (state.mode === 'training' && [4,5].includes(lesson.step) && lesson.goal && distance(me, lesson.goal) > 1.5) {
    const action = lesson.step === 4 ? 'plant' : 'defuse'
    if(es)return {title:'Vuelve al punto marcado',label:lesson.step===4?'Coloca la carga':'Desactiva la carga',
      text:'Punto '+tag(lesson.goal)+'. Vuelve a la marca dorada y mantén '+use+' para '+(lesson.step===4?'colocar la carga.':'desactivar la carga.'),options}
    return {title:'Return to the marked socket',text:'Socket ' + tag(lesson.goal) + '. Walk back to the gold marker, then hold ' + use + ' to ' + action + '.',options}
  }
  if(es&&state.mode==='training'){
    const fireHelp=touch?'Dispara':'Dispara con '+fire
    const steps={
      'Cross the mid ramp':['Cruza la rampa central',(touch?'Mueve la palanca':'Avanza con '+forward)+' hacia la marca dorada.'+toward],
      'Stop and fire':['Frena y dispara','Detente y apunta al rival marcado. '+fireHelp+' en ráfagas cortas.'],
      'Escort the wave':['Escolta la oleada','Sigue a tus tropas hasta la marca dorada. Escucha los pasos del rival.'+toward],
      'Plant at the Ancient':['Coloca la carga','Mantén '+use+' durante 4 s en el punto rival.'],
      'Disarm the charge':['Desactiva la carga','Mantén '+use+' durante 5 s en tu Ancestro.'],
      'Finish Roshan':['Remata a Roshan',fireHelp+' contra Roshan. Un aliado te ayuda en el foso.'],
      'Clear the mid wave':['Defiende la torre central',fireHelp+' contra los súbditos que atacan la torre.'],
      'Mid tower lost':['Torre central perdida','La oleada derribó tu torre exterior.'],
      'Mid tower held':['Torre central a salvo','Tu torre exterior resistió el ataque.'],
    }
    const row=steps[lesson.title]
    if(row){
      const title=lesson.title==='Plant at the Ancient'?'Mantén '+use+' para colocar la carga':
        lesson.title==='Disarm the charge'?'Mantén '+use+' para desactivar la carga':row[0]
      return {title,label:row[0],text:row[1],options}
    }
  }
  const details = {
    'Cross the mid ramp': ['Cross the mid ramp', (touch?'Use the left stick to reach the gold marker.':'Face the gold marker and move forward with ' + forward + '.') + toward],
    'Stop and fire': ['Stop and fire', 'Stop moving. Aim at the marked operator and fire a short burst' + (touch?'':' with '+fire)+'.'],
    'Escort the wave': ['Escort the mid wave', 'Move beside your creeps toward the gold marker. Listen for enemy footsteps as your wave opens the tower shield.' + toward],
    'Plant at the Ancient': ['Hold ' + use + ' to plant', 'Hold ' + use + ' at the marked enemy socket for four uninterrupted seconds.'],
    'Disarm the charge': ['Hold ' + use + ' to defuse', 'Hold ' + use + ' at your marked Ancient for five uninterrupted seconds.'],
    'Finish Roshan': ['Finish Roshan', 'Aim at the wounded Roshan and fire' + (touch?'':' with '+fire)+'. Your teammate is helping in the pit.'],
    'Clear the mid wave': ['Defend the mid outer tower', 'Aim at the creeps attacking the tower and fire' + (touch?'':' with '+fire)+'.'],
    'Mid tower lost': ['Mid tower lost', lesson.text],
    'Mid tower held': ['Mid tower held', lesson.text],
  }
  const [title, text] = state.mode === 'training' && details[lesson.title] ||
    [lesson.title, lesson.text.replace('Open the tactical map', 'Press ' + map).replace('Hold Interact', 'Hold ' + use) + toward]
  return { title, text, options }
}
