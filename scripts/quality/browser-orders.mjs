import {tmpdir} from 'node:os'
import {join as tempPath} from 'node:path'
import {chromePath} from '../browser.mjs'
// Browser input and owner snapshots only. Optionally target a running private playtest.
import assert from 'node:assert/strict'
import {mkdtemp, mkdir,rm,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {chromium} from 'playwright-core'
import {startQaHost,releaseModule} from '../qa-host.mjs'

const dir=resolve(process.argv[2]||'var/quality/orders')
await mkdir(dir,{recursive:true})
const root=await mkdtemp(tempPath(tmpdir(),'siege-orders-'))
const {applyStateDelta}=await releaseModule('game/wire.js')
const {LIMIT}=await releaseModule('game/map.js')
const url=process.env.SIEGE_TEST_URL?.replace(/\/$/,'')
const host=url?{url,manifest:await (await fetch(url+'/asset-manifest.json')).json(),close:async()=>{}}:await startQaHost(resolve(root,'replays'))
const report={web:host.manifest.version,build:host.manifest.build,entries:[]}
let browser
try{
browser=await chromium.launch({env:{...process.env,TMPDIR:root},executablePath:chromePath,
  args:['--use-angle=vulkan','--enable-features=Vulkan','--disable-vulkan-surface','--enable-gpu','--ignore-gpu-blocklist','--disable-dev-shm-usage','--disable-renderer-backgrounding']})
 for(const [lang,width,height,team] of [['en',1280,760,0],['es',720,450,1]]){
  const page=await browser.newPage({viewport:{width,height}})
  const row={lang,width,height,team,errors:[],calls:[]}
  report.entries.push(row)
  const shot=n=>page.screenshot({path:resolve(dir,lang+'-'+n+'.jpg'),quality:93})
  let state,seat
  const wait=async(fn,why,ms=7000)=>{
    const end=Date.now()+ms
    while(!fn()){if(Date.now()>end)throw Error(why);await page.waitForTimeout(40)}
  }
  page.on('pageerror',error=>row.errors.push(error.message))
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
    const m=JSON.parse(payload.toString())
    if(m.type==='welcome')seat=m.playerId
    if(m.type==='state')state=m.state
    if(m.type==='delta')state=applyStateDelta(state,m.delta)
  }))
  page.setDefaultTimeout(14000)
  try{
   if(lang==='es')await page.addInitScript(()=>localStorage.setItem('siege.settings',JSON.stringify({subtitleLanguage:'es',hudScale:1.5,graphics:'low'})))
   await page.goto(host.url+'/?mode=ancient-assault')
   await page.waitForSelector('html[data-starter-world]',{state:'attached'})
   if(team||await page.isVisible('#starter-shop[data-draft-step=side]'))
     await page.locator('#starter-shop [data-team="'+team+'"]').first().click()
   await page.locator('#starter-shop [data-starter-buy]').click()
   await page.waitForSelector('#hud:visible')
   if(await page.isVisible('#match-resume'))await page.click('#match-resume')
   await wait(()=>state?.phase==='live'&&state.time>1.2,'No opening')
   assert.equal(state.players.find(p=>p.id===seat).team,team)
   const open=async()=>{
     await page.keyboard.press('m')
     await page.waitForSelector('#map-orders [data-lane-hold="mid"]:visible')
   }
   const call=async(kind,lane)=>{
     const label=(kind==='defend'?'Defend ':'Push ')+lane
     const at=state.time
     const control=page.locator('#map-orders [data-ping="'+label+'"]')
     if(kind==='defend'){
       await control.focus()
       await page.keyboard.press('Enter')
     }else await control.click()
     await wait(()=>state.squadOrder?.actor===seat && state.squadOrder.kind===kind && state.squadOrder.lane===lane && state.events.some(e=>e.type==='ping'&&e.t>=at-.05&&e.label===label&&e.actor===seat),'No accepted '+label)
     const event=state.events.findLast(e=>e.label===label&&e.actor===seat)
     const tower=state.structures.find(b=>b.id===event.anchor)
     assert.equal(tower?.team,kind==='defend'?team:1-team)
     const preview=row.previews[kind]
     assert(Math.abs(preview.x-tower.x)<1&&Math.abs(preview.z-tower.z)<1,'Preview must mark the accepted post')
     assert(state.squadOrder.members.length>0)
     row.calls.push({at:state.time,label,responders:state.squadOrder.members.length,side:tower.team,exposed:tower.shieldOpen})
     await page.waitForSelector('#modal[hidden]',{state:'attached'})
   }
   await open()
   row.controls=await page.locator('#map-orders .lane-options button:visible').evaluateAll(els=>els.map(b=>{
     const r=b.getBoundingClientRect()
     return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)) && b.scrollWidth<=b.clientWidth+1
   }))
   await shot('orders')
   assert.deepEqual(row.controls,Array(6).fill(true))
   const preview=async(kind)=>{
     const ring=page.locator('#map-post-preview')
     await ring.waitFor({state:'visible'})
     const value=await ring.evaluate((element,limit)=>{
       const r=element.getBoundingClientRect(),b=document.querySelector('#big-map').getBoundingClientRect()
       const world=f=>(f-.5)*limit*2/.93
       return {x:world((r.x+r.width/2-b.x)/b.width),z:world((r.y+r.height/2-b.y)/b.height),
         caption:document.querySelector('#map-command-preview').innerText}
     },LIMIT)
     assert(value.caption.includes(lang==='es'?' PV':' HP'))
     row.previews[kind]=value
   }
   row.previews={}
   // A parked pointer must not override a newly focused keyboard target.
   await page.locator('[data-lane-order="bottom"]').hover()
   await page.locator('[data-lane-order="top"]').focus()
   await page.keyboard.press('Shift+Tab')
   assert(await page.locator('[data-lane-hold="top"]').evaluate(b=>b===document.activeElement))
   await preview('defend')
   await shot('preview')
   await call('defend','top')
   assert.equal(row.calls[0].exposed,false)
   await page.waitForTimeout(1300)
   await open()
   await shot('guard')
   await page.locator('[data-lane-order="bottom"]').hover()
   await preview('push')
   await call('push','bottom')
   if(lang==='en'){
     await open()
     try{
       await page.locator('#map-orders [data-lane-hold][data-incoming]').first().waitFor({state:'visible',timeout:32000})
       await shot('wave')
       row.incoming=true
     }catch{row.incoming=false}
   }else{
     await open()
     row.compact=[]
     for(const viewport of [{width:640,height:360},{width:320,height:568}]){
       await page.setViewportSize(viewport)
       const layout=await page.locator('.modalbox:has(.tactical-board)').evaluate(el=>({
         mapWidth:el.querySelector('#big-map').getBoundingClientRect().width,
         fits:el.scrollWidth<=el.clientWidth+1 && [...el.querySelectorAll('button:not([hidden])')].every(
           b=>!b.offsetWidth||b.scrollWidth<=b.clientWidth+1),
         overflow:el.scrollWidth-el.clientWidth
       }))
       row.compact.push({...viewport,...layout})
       assert(layout.fits)
       assert(layout.mapWidth>=200,'The map must remain readable when columns stack')
       await page.locator('.modalbox:has(.tactical-board) .keyicon').first().focus()
       await page.locator('#big-map').scrollIntoViewIfNeeded()
       await shot('board-'+viewport.width)
       const call=page.locator('[data-lane-hold="mid"]')
       await call.focus()
       await call.scrollIntoViewIfNeeded()
       assert(await call.evaluate(b=>{
         const r=b.getBoundingClientRect()
         return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
       }))
       await shot('compact-'+viewport.width)
       const key=page.locator('.map-key > summary')
       await key.focus()
       await page.keyboard.press('Enter')
       await page.locator('.map-key[open] .map-vision-key').waitFor({state:'visible'})
       await page.locator('.map-key .map-vision-key').scrollIntoViewIfNeeded()
       await shot('key-'+viewport.width)
       await page.keyboard.press('Enter')
       await page.locator('.map-key[open]').waitFor({state:'detached'})
     }
   }
   assert.deepEqual(row.errors,[])
   row.pass=true
   console.log(JSON.stringify(row))
  }catch(e){await shot('error');row.failure=e.message.slice(0,250);throw e}
  finally{await page.close();await writeFile(resolve(dir,'report.json'),JSON.stringify(report,null,2)+'\n')}
 }
}finally{await browser?.close();await host.close();await rm(root,{recursive:true,force:true})}
