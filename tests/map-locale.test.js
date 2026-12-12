import assert from 'node:assert/strict'
import test from 'node:test'
import { tacticalMap } from '../client/map-hud.js'
import { roshanRouteText } from '../client/roshan-route.js'

test('the Spanish public itinerary preserves each phase, direction and match time', () => {
  const active = {pit:'top',status:'active',nextPit:'bottom',nextAt:1500}
  const text = changes => roshanRouteText({...active,...changes},'es')
  assert.deepEqual(text({}), {place:'Roshan · Foso norte',next:'Próximo foso sur · 25:00',alert:''})
  assert.equal(text({status:'waiting',spawnAt:480}).place, 'Roshan · Aparece en el foso norte · 8:00')
  assert.equal(text({status:'waiting',spawnAt:null}).place, 'Roshan · Fuera del mapa')
  assert.deepEqual(text({status:'deferred',destination:'bottom'}), {
    place:'Roshan · Foso norte',next:'Traslado al foso sur aplazado',alert:'Traslado de Roshan al foso sur aplazado',
  })
  assert.deepEqual(text({status:'travel',destination:'bottom',nextPit:'top',nextAt:1800}), {
    place:'Roshan · En camino al foso sur',next:'Próximo foso norte · 30:00',alert:'Roshan en camino al foso sur',
  })
  assert.equal(roshanRouteText(active).next, 'Next Bottom 25:00')
  assert.equal(roshanRouteText(null,'es'), null)
})

test('a tactical map switches its descriptions and cached fixed labels; the minimap and public timers keep their semantics', t => {
  const painted = []
  const context = new Proxy({
    fillText(text) { painted.push(text) },
    measureText(text) { return {width:text.length*7} },
    createImageData(width,height) { return {data:new Uint8ClampedArray(width*height*4)} },
  }, { get(obj,key) { return obj[key] ?? (()=>{}) } })
  function canvas() {
    const attrs = new Map()
    return {width:0,clientWidth:400,lang:'en',getContext:()=>context,
      getAttribute:name=>attrs.get(name)??null,setAttribute:(name,value)=>attrs.set(name,value)}
  }
  const original = globalThis.document
  globalThis.document = {createElement:()=>canvas()}
  t.after(()=>{if (original===undefined) delete globalThis.document;else globalThis.document=original})
  const node=canvas()
  const seat={id:'p0',team:0,hp:77,x:0,y:1,z:0}
  const state={observerId:'p0',phase:'live',time:10,structures:[],field:[],players:[seat],
    sockets:[{team:0,x:20,z:20,armedAt:1,fuseEnd:27}],
    roshan:{status:'active',pit:'top',nextPit:'bottom',nextAt:1500}}
  for (const [language,title,supply,lane,armed,pit] of [
    ['es','Mapa táctico','SUMINISTRO NORTE','CARRIL CENTRAL','Ancestro de Radiant armado · 17 s','Próximo foso sur · 25:00'],
    ['en','Tactical map','NORTH SUPPLY','MID LANE','Radiant Ancient armed · 17 s','Next Bottom 25:00'],
  ]) {
    painted.length=0
    tacticalMap(node,state,seat,true,false,language)
    assert.equal(node.lang,language)
    assert(node.getAttribute('aria-label').startsWith(title+' · '))
    assert(node.getAttribute('aria-label').includes(armed))
    assert(node.getAttribute('aria-label').includes(pit))
    assert(painted.includes(supply));assert(painted.includes(lane))
    tacticalMap(node,state,seat,false,false,language)
    assert(node.getAttribute('aria-label').startsWith((language==='es'?'Minimapa':'Minimap')+' · '))
    assert(!node.getAttribute('aria-label').includes('7 m'))
    const destination={x:0,z:-18}
    tacticalMap(node,state,seat,false,false,language,{kind:'supply',label:supply,distance:18,bearing:'N',points:[destination],destination},false)
    const fieldName=node.getAttribute('aria-label')
    assert(!fieldName.includes('Roshan'))
    assert(fieldName.includes(armed))
    assert(fieldName.includes(supply+' · 18 m N'))
  }
  // Only the current player's full map gets the previous position. The
  // drawing and accessible description must both clear on a scope change.
  for(const language of ['es','en']){
    const label=language==='es'?'Tu última muerte':'Your last death'
    const origin={x:0,z:2}
    const verify=(show,large=true,observer=false,patch={},point=origin)=>{
      painted.length=0
      tacticalMap(node,{...state,...patch},seat,large,observer,language,null,true,null,point)
      assert.equal(painted.includes(label),show)
      assert.equal(node.getAttribute('aria-label').includes(label),show)
      if(show)assert.ok(node.getAttribute('aria-label').includes(label+' · '+(language==='es'?'Cruce del río':'River crossing')))
    }
    verify(true)
    verify(false,false)
    verify(false,true,true)
    for(const patch of [{delayed:true},{phase:'ended'},{observerId:'p1'}])verify(false,true,false,patch)
    verify(false,true,false,{},null)
  }
  tacticalMap(node,state,seat,true,true,'es')
  assert(node.getAttribute('aria-label').startsWith('Mapa táctico · '))
  assert(!node.getAttribute('aria-label').includes('tu fuente'))
})
