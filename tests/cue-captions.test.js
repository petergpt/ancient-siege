import test from 'node:test'
import assert from 'node:assert/strict'
import { createCueCaptions } from '../client/cue-captions.js'

function hud() {
  const elements = Object.fromEntries(['socket0-caption', 'socket1-caption', 'sound-caption', 'radio-subtitle', 'arrival-caption', 'burst-caption', 'caster-caption', 'socket-interaction-caption', 'ordinary-caption']
    .map(id => [id, { hidden: true, textContent: '' }]))
  const stack = { querySelector: id => elements[id.slice(1)], style: {}, classList: { toggle() {} } }
  const captions = createCueCaptions(stack)
  const settings = { captions: true, captionScale: 1, captionContrast: true }
  captions.configure(settings)
  return { captions, elements, settings }
}

const burst = { soundType: 'burst', text: 'Utility burst', direction: 'left', intensity: 0.59 }
const step = { soundType: 'step', text: 'Footsteps', direction: 'right', intensity: 0.27 }

test('local Horn direction remains readable through footsteps, then the latest live step returns', () => {
  const { captions, elements } = hud()
  const horn = { soundType: 'horn_windup', text: 'Horn building', direction: 'left', intensity: 0.55 }
  captions.receive(horn, 100)
  captions.receive(step, 100.4)
  captions.receive(burst, 101)
  captions.receive({ ...step, direction: 'ahead' }, 900)
  captions.expire(1449)
  assert.equal(elements['ordinary-caption'].textContent, 'left · Horn building')
  assert.equal(elements['burst-caption'].textContent, 'left · Utility burst')
  captions.expire(1450)
  assert.equal(elements['ordinary-caption'].textContent, 'ahead · Footsteps · distant')
  captions.expire(2250)
  assert.equal(elements['sound-caption'].hidden, true)
})

test('Horn completion supersedes windup and disabling captions clears deferred footsteps', () => {
  const { captions, elements, settings } = hud()
  captions.receive({ soundType: 'horn_windup', text: 'Horn building' }, 100)
  captions.receive(step, 110)
  captions.receive({ soundType: 'horn_used', text: 'Horn of Battle' }, 200)
  captions.receive(step, 205)
  captions.expire(1400)
  assert.equal(elements['ordinary-caption'].textContent, 'Horn of Battle')
  captions.configure({ ...settings, captions: false })
  captions.configure(settings)
  captions.expire(1551)
  assert.equal(elements['sound-caption'].hidden, true)
})

test('burst and footsteps in either order have independent rows and read times', () => {
  for (const sequence of [[burst, step], [step, burst]]) {
    const { captions, elements } = hud()
    for (const [index, cue] of sequence.entries()) captions.receive(cue, 100 + index * 0.4)
    captions.receive({ ...step, direction: 'ahead' }, 830)
    captions.expire(1449)
    assert.equal(elements['burst-caption'].hidden, false)
    assert.equal(elements['burst-caption'].textContent, 'left · Utility burst')
    assert.equal(elements['ordinary-caption'].textContent, 'ahead · Footsteps · distant')
    captions.expire(1451)
    assert.equal(elements['burst-caption'].hidden, true)
    assert.equal(elements['ordinary-caption'].hidden, false)
    assert.equal(elements['sound-caption'].hidden, false)
    captions.expire(2180)
    assert.equal(elements['sound-caption'].hidden, true)
  }
})

test('turning captions off clears pending rows even when toggled back within the hold', () => {
  const { captions, elements, settings } = hud()
  for (const cue of [burst, step, { radio: true, text: 'Return to base' }]) captions.receive(cue, 100)
  captions.configure({ ...settings, captions: false })
  captions.receive(step, 130)
  captions.configure(settings)
  for (const row of Object.values(elements)) {
    assert.equal(row.hidden, true)
    assert.equal(row.textContent, '')
  }
  captions.receive({ ...burst, direction: 'behind' }, 150)
  assert.equal(elements['burst-caption'].textContent, 'behind · Utility burst')
  captions.clear()
  assert.equal(elements['burst-caption'].hidden, true)
})

test('radio priority is independent of both acoustic rows', () => {
  const { captions, elements } = hud()
  captions.receive({ radio: true, text: 'Device armed', priority: 3, duration: 2000 }, 300)
  captions.receive(burst, 301)
  captions.receive(step, 302)
  captions.receive({ radio: true, text: 'Moving', priority: 1 }, 303)
  assert.equal(elements['radio-subtitle'].textContent, 'Radio · Device armed')
  captions.expire(2000)
  assert.equal(elements['sound-caption'].hidden, true)
  assert.equal(elements['radio-subtitle'].hidden, false)
  captions.receive({ radio: true, text: 'Moving', priority: 1 }, 2300)
  assert.equal(elements['radio-subtitle'].textContent, 'Radio · Moving')
})

test('a positional pad warning lasts 1.5 seconds alongside footsteps and a utility burst', () => {
  const { captions, elements } = hud()
  captions.receive({ soundType: 'arrival', text: 'Reinforcement incoming', direction: 'right' }, 200)
  captions.receive(burst, 201)
  captions.receive(step, 202)
  captions.expire(1699)
  assert.equal(elements['arrival-caption'].textContent, 'right · Reinforcement incoming')
  assert.equal(elements['arrival-caption'].hidden, false)
  assert.equal(elements['ordinary-caption'].hidden, true)
  captions.expire(1700)
  assert.equal(elements['arrival-caption'].hidden, true)
  assert.equal(elements['sound-caption'].hidden, true)
})

test('each named Ancient remains readable through unrelated cues and the other site resolving', () => {
  const {captions,elements}=hud()
  const site=(id,text)=>({site:id,soundType:'planted',text,duration:2400})
  captions.receive(site('socket0','Radiant Ancient. Charge armed.'),100)
  captions.receive(step,101)
  captions.receive(site('socket1','Dire Ancient. Charge armed.'),101)
  captions.expire(1700)
  assert.equal(elements['sound-caption'].hidden,false)
  assert.equal(elements['socket0-caption'].textContent,'Radiant Ancient. Charge armed.')
  assert.equal(elements['socket1-caption'].textContent,'Dire Ancient. Charge armed.')
  captions.receive(site('socket1','Dire Ancient. Charge disarmed.'),1800)
  captions.expire(2500)
  assert.equal(elements['socket0-caption'].hidden,true)
  assert.equal(elements['socket1-caption'].textContent,'Dire Ancient. Charge disarmed.')
  captions.expire(4200)
  assert.equal(elements['sound-caption'].hidden,true)
})

test('handoff clears the previous ear and its queued directional cues before the current ear receives anything', () => {
  const {captions,elements,settings}=hud()
  const owner={matchId:'match',ownerId:'p2',eyeId:'p2'},finch={...owner,eyeId:'p0'}
  const now=performance.now()
  captions.setListeningEye(owner)
  captions.receive({soundType:'horn_windup',text:'Horn building',direction:'left',listeningEye:owner},now)
  captions.receive({...step,listeningEye:owner},now)
  captions.receive({...burst,listeningEye:owner},now)
  captions.receive({soundType:'arrival',text:'Reinforcement incoming',direction:'right',listeningEye:owner},now)
  captions.setListeningEye(owner)
  assert.equal(elements['ordinary-caption'].textContent,'left · Horn building')
  captions.setListeningEye(finch)
  for (const name of ['ordinary','burst','arrival']) assert.equal(elements[name+'-caption'].textContent,'')
  assert.equal(elements['sound-caption'].hidden,false,'the listener label can stand alone')
  captions.receive({...step,listeningEye:owner},now)
  assert.equal(elements['ordinary-caption'].hidden,true)
  captions.receive({...step,listeningEye:finch},now)
  assert.match(elements['ordinary-caption'].textContent,/Footsteps/)
  captions.configure({...settings,captions:false})
  assert.equal(elements['sound-caption'].hidden,true)
  captions.configure(settings)
  assert.equal(elements['sound-caption'].hidden,false)
  assert.equal(elements['ordinary-caption'].textContent,'')
  const returned={...owner}
  captions.setListeningEye(returned)
  captions.receive({...step,listeningEye:owner},now)
  assert.equal(elements['sound-caption'].hidden,true,'an old receipt cannot revive on return to the same body')
})

test('public announcements keep their original expiry across eyes of one participant, and clear across participants', () => {
  const {captions,elements}=hud(),now=performance.now()
  const self={matchId:'match',ownerId:'p2',eyeId:'p2'}
  captions.setListeningEye(self)
  captions.receive({site:'socket1',text:'Carga armada',duration:2400},now)
  captions.receive({radio:true,text:'Sima sur',duration:2000},now)
  captions.receive({soundType:'horn_used',text:'Horn of Battle'},now)
  captions.receive({...step,listeningEye:self},now)
  captions.setListeningEye({...self,eyeId:'p0'})
  assert.equal(elements['ordinary-caption'].textContent,'Horn of Battle')
  assert.equal(elements['socket1-caption'].textContent,'Carga armada')
  assert.equal(elements['radio-subtitle'].textContent,'Radio · Sima sur')
  captions.expire(now+1350)
  assert.equal(elements['ordinary-caption'].hidden,true)
  captions.expire(now+2000)
  assert.equal(elements['radio-subtitle'].hidden,true)
  assert.equal(elements['socket1-caption'].hidden,false)
  captions.setListeningEye({matchId:'match',ownerId:'p8',eyeId:'p8'})
  assert.equal(elements['socket1-caption'].hidden,true)
})

test('subtitle selection translates only the rendered sound, including retained and deferred cues on their original clocks', () => {
  const {captions,elements,settings}=hud()
  const horn={soundType:'horn_used',text:'Horn of Battle',spanishText:'Cuerno de batalla'}
  const foot={...step,spanishText:'Pasos',direction:'behind'}
  const shot={soundType:'shot',text:'Gunfire',spanishText:'Disparos',direction:'left',intensity:.15}
  captions.receive(horn,100)
  captions.receive(foot,200)
  captions.receive({...burst,spanishText:'Estallido de equipo',direction:'right',intensity:.35},220)
  captions.configure({...settings,subtitleLanguage:'es',radioLanguage:'en'})
  assert.equal(elements['ordinary-caption'].lang,'es')
  assert.equal(elements['ordinary-caption'].textContent,'Cuerno de batalla')
  assert.equal(elements['burst-caption'].textContent,'derecha · Estallido de equipo')
  captions.expire(1450)
  assert.equal(elements['ordinary-caption'].textContent,'detrás · Pasos · lejos')
  captions.configure({...settings,subtitleLanguage:'en',radioLanguage:'es'})
  assert.equal(elements['ordinary-caption'].textContent,'behind · Footsteps · distant')
  captions.expire(1550)
  assert.equal(elements['ordinary-caption'].hidden,true)
  captions.configure({...settings,subtitleLanguage:'es',radioLanguage:'en'})
  captions.receive(shot,1551)
  assert.equal(elements['ordinary-caption'].textContent,'izquierda · Disparos · lejos')
  captions.receive({...shot,direction:'ahead',intensity:1},1600)
  assert.equal(elements['ordinary-caption'].textContent,'delante · Disparos')
  captions.receive({soundType:'arrival',text:'Reinforcement incoming',spanishText:'Se acerca un refuerzo',direction:'',intensity:1},1650)
  assert.equal(elements['arrival-caption'].textContent,'Se acerca un refuerzo')
  captions.receive({site:'socket1',soundType:'planted',text:'Ancestro Dire. Carga armada.',intensity:1},1700)
  captions.receive({radio:true,text:'Cuerno de batalla.',priority:2},1800)
  assert.equal(elements['socket1-caption'].textContent,'Ancestro Dire. Carga armada.')
  assert.equal(elements['radio-subtitle'].textContent,'Radio · Cuerno de batalla.')
  captions.expire(3150)
  assert.equal(elements['arrival-caption'].hidden,true)
  assert.equal(elements['socket1-caption'].hidden,false)
})

test('sound variants in a muted stereo or mono mix reveal the same event to either subtitle language',async t=>{
  const {createAudio}=await import('../client/audio.js')
  const {heightAt}=await import('../game/map.js')
  const original=globalThis.window,bus=new EventTarget()
  globalThis.window=bus
  t.after(()=>{if(original===undefined)delete globalThis.window;else globalThis.window=original})
  let now=2000
  t.mock.method(performance,'now',()=>now)
  const heard=[]
  bus.addEventListener('siege:caption',e=>heard.push(e.detail))
  const me={id:'p2',team:0,x:-80,z:82,y:heightAt(-80,82)+1.62,yaw:0}
  const mixer=createAudio()
  mixer.set({captions:true,voice:false,muted:true,mono:true,volume:0,radioLanguage:'en',subtitleLanguage:'es'})
  mixer.update(me,100,1,false,[],[],[],me.id,'match',me.id)
  const variants=[
    ['step',{},'Footsteps','Pasos'], ['equip',{},'Equip','Arma equipada'],
    ['tool',{role:'medic'},'Field dressing','Cura de campaña'],
    ['tool',{role:'scout'},'Operator tool','Herramienta de operador'],
    ['boss-windup',{attack:'slam'},'Roshan raises both arms','Roshan levanta ambos brazos'],
    ['boss-windup',{attack:'pulse'},'Tormentor pulse charging','El Tormentor carga un pulso'],
    ['boss-impact',{attack:'sweep'},'Roshan sweep','Barrido de Roshan'],
    ['rune_taken',{effect:'regeneration'},'Regeneration rune','Runa de regeneración'],
    ['rune_taken',{effect:'unknown'},'Rune collected','Runa recogida'],
    ['camp-idle',{tier:'hard'},'Armored beast grunt','Gruñido de bestia acorazada'],
    ['camp-idle',{tier:'unknown'},'Camp call','Sonido del campamento'],
  ]
  for (const [type,variant,en,es] of variants) {
    now+=2000
    mixer.event({type,...variant,actor:'other',x:me.x+2.5,y:me.y,z:me.z},me)
    const cue=heard.at(-1)
    assert.equal(cue.text,en);assert.equal(cue.spanishText,es)
    assert.equal(cue.direction,'right')
    assert.equal(cue.listeningEye.eyeId,me.id)
    assert.equal(cue.actor,undefined)
  }
  const count=heard.length
  mixer.event({type:'step',actor:'other',x:me.x+500,y:me.y,z:me.z},me)
  mixer.event({type:'step',actor:me.id,x:me.x,y:me.y,z:me.z},me)
  assert.equal(heard.length,count)
})

test('an active caster sound shares the stack with an ordinary reload and urgent tower shot',()=>{
  const {captions,elements,settings}=hud();
  const me={matchId:'m',ownerId:'p7',eyeId:'p7'},now=performance.now();
  captions.setListeningEye(me);
  const cue={soundType:'ranged_windup',text:'Enemy ranged creep drawing a bolt',spanishText:'Súbdito enemigo prepara un disparo',direction:'ahead',listeningEye:me};
  captions.receive(cue,now);
  assert.equal(elements['ordinary-caption'].hidden,true);
  captions.setCaster({cue,until:now+500});
  captions.receive({soundType:'reload',text:'Reload',spanishText:'Recarga',listeningEye:me},now+15);
  assert.equal(elements['ordinary-caption'].textContent,'Reload');
  captions.configure({...settings,subtitleLanguage:'es'});
  assert.equal(elements['caster-caption'].textContent,'delante · Súbdito enemigo prepara un disparo');
  captions.receive({soundType:'tower_shot',text:'Tower bolt',spanishText:'Proyectil de torre',direction:'ahead',listeningEye:me},now+75);
  assert.equal(elements['ordinary-caption'].textContent,'delante · Proyectil de torre');
  captions.expire(now+500);
  assert.equal(elements['caster-caption'].hidden,true);
  assert.equal(elements['ordinary-caption'].hidden,false);
  captions.setCaster({cue,until:now+600});
  captions.setListeningEye({...me,eyeId:'p6'});
  captions.setCaster({cue,until:now+600});
  assert.equal(elements['caster-caption'].hidden,true);
});

test('heard arming and its release stay readable alongside footsteps, in either receive order', () => {
  for (const stepFirst of [true, false]) {
    const { captions, elements, settings } = hud()
    const ear = { matchId: 'match', ownerId: 'p6', eyeId: 'p6' }
    const now = performance.now()
    captions.setListeningEye(ear)
    const arming = { soundType: 'plant_start', text: 'Arming interface', spanishText: 'Activación de la carga',
      direction: 'right', intensity: 0.25, listeningEye: ear }
    const footstep = { ...step, listeningEye: ear }
    for (const cue of stepFirst ? [footstep, arming] : [arming, footstep]) captions.receive(cue, now)
    const local = elements['socket-interaction-caption']
    assert.equal(local.textContent, 'right · Arming interface · distant')
    assert.equal(elements['ordinary-caption'].textContent, 'right · Footsteps · distant')
    captions.configure({ ...settings, subtitleLanguage: 'es' })
    assert.equal(local.textContent, 'derecha · Activación de la carga · lejos')
    assert.equal(local.lang, 'es')

    const releasedAt = now + 1000
    captions.receive({ ...arming, soundType: 'channel_cancel', text: 'Interface released',
      spanishText: 'Interacción interrumpida' }, releasedAt)
    captions.receive({ ...step, soundType: 'creep_shot', text: 'Wave bolt', listeningEye: ear }, now + 1100)
    captions.expire(releasedAt + 1349)
    assert.equal(local.textContent, 'derecha · Interacción interrumpida · lejos')
    assert.equal(elements['socket1-caption'].hidden, true)
    captions.expire(releasedAt + 1350)
    assert.equal(local.hidden, true)
    assert.equal(elements['ordinary-caption'].hidden, false)
  }
})

test('a local socket sound belongs to one listening interval and has no site or radio authority', () => {
  const { captions, elements, settings } = hud()
  const now = performance.now()
  const owner = { matchId: 'match', ownerId: 'p5', eyeId: 'p5' }
  const ally = { ...owner, eyeId: 'p6' }
  const start = { soundType: 'defuse_start', text: 'Disarming interface' }
  const local = elements['socket-interaction-caption']
  captions.setListeningEye(owner)
  captions.receive(start, now)
  assert.equal(local.hidden, true)
  captions.receive({ ...start, listeningEye: owner }, now)
  captions.receive({ site: 'socket1', soundType: 'planted', text: 'Dire Ancient. Charge armed.' }, now)
  captions.receive({ radio: true, text: 'Defend', priority: 5 }, now)
  captions.receive({ ...burst, listeningEye: owner }, now)
  assert.equal(local.textContent, start.text)
  captions.clearSocketInteraction()
  assert.equal(local.hidden, true)
  assert.equal(elements['burst-caption'].hidden, false)
  assert.equal(elements['socket1-caption'].hidden, false)
  assert.equal(elements['radio-subtitle'].hidden, false)

  captions.receive({ ...start, listeningEye: owner }, now + 20)
  captions.setListeningEye(ally)
  assert.equal(local.hidden, true)
  assert.equal(elements['socket1-caption'].hidden, false)
  captions.receive({ ...start, listeningEye: owner }, now + 30)
  assert.equal(local.hidden, true)
  captions.receive({ ...start, listeningEye: ally }, now + 35)
  assert.equal(local.hidden, false)
  captions.configure({ ...settings, captions: false })
  captions.configure(settings)
  assert.equal(local.hidden, true)
  assert.equal(local.textContent, '')
})

test('overhead sound labels use the screen axes and clear as the camera switches back',()=>{
  const {captions,elements,settings}=hud()
  const eye={eyeId:'p1',ownerId:'p1',matchId:'game',overhead:true}
  captions.setListeningEye(eye)
  const cue={...step,listeningEye:eye,spanishText:'Pasos'}
  captions.receive(cue,performance.now())
  assert.equal(elements['ordinary-caption'].textContent,'→ · Footsteps · distant')
  captions.configure({...settings,subtitleLanguage:'es'})
  assert.equal(elements['ordinary-caption'].textContent,'→ · Pasos · lejos')
  const fp={...eye,overhead:false}
  captions.setListeningEye(fp)
  assert.equal(elements['ordinary-caption'].textContent,'')
  captions.receive({...cue,listeningEye:fp},performance.now())
  assert.equal(elements['ordinary-caption'].textContent,'derecha · Pasos · lejos')
})
