import {chromePath} from '../scripts/browser.mjs'
// Run after npm run build:sites. The iframe has neither allow-forms nor
// allow-pointer-lock. The two direct deployment actions must still start play.
// Delay the launch module for first-paint coverage without touching game state.
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {chromium} from 'playwright-core'
import {staticFixture} from '../scripts/quality/sites-fixture.mjs'
import {WEAPONS} from '../game/firearms.js'

const [destination='var/embedded-draft',source='sites/dist']=process.argv.slice(2)
const out=resolve(destination)
await mkdir(out,{recursive:true})
await mkdir('var',{recursive:true})
const temporary=await mkdtemp(resolve('var/draft-'))
const server=await staticFixture(source)
let browser
const report={source,tests:[]}
try {
  browser=await chromium.launch({executablePath:chromePath,
    env:{...process.env,TMPDIR:temporary},args:['--use-angle=vulkan','--enable-features=Vulkan',
      '--disable-vulkan-surface','--enable-gpu','--ignore-gpu-blocklist','--disable-dev-shm-usage']})
  report.chrome=browser.version()
  const cases=[
    ['opaque','buy','click',false], ['locked','free','Space',false],
    ['opaque','free','click',true], ['locked','buy','Enter',true],
    ['hosted','buy','click',true], ['hosted','free','Enter',false],
  ]
  for (const [policy,action,input,early] of cases) {
    const frame=policy!=='hosted'
    const id=[policy,action,input,early?'early':'wired'].join('-')
    if(process.env.DRAFT_CASE&&!id.includes(process.env.DRAFT_CASE))continue
    const record={id,errors:[]}
    report.tests.push(record)
    const page=await browser.newPage({viewport:{width:1088,height:648}})
    page.setDefaultTimeout(30000)
    page.on('pageerror',error=>record.errors.push(error.message.slice(0,300)))
    page.on('request',r=>{
      if(r.url().includes('/assets/deployment-roster/'))record.errors.push('Unexpected reservation art '+r.url())
    })
    page.on('console',line=>{
      if(line.type()==='error' && !/pointer lock|worker-src|Content Security Policy/i.test(line.text()))
        record.errors.push(line.text().slice(0,340))
    })
    let ready
    const gate=new Promise(done=>{ready=done})
    try {
      if(early)await page.route('**/play/launch-*.js',async route=>{await gate;await route.continue()})
      await page.addInitScript(()=>{
        window.deployTrace={phases:[],clicks:[],focus:[]}
        const active=name=>window.deployTrace.focus.push([name,Math.round(performance.now()),
          document.hasFocus(),document.hidden,document.activeElement?.id||document.activeElement?.nodeName])
        for(const event of ['focus','blur','pointerlockerror','visibilitychange'])addEventListener(event,()=>active(event))
        addEventListener('siege:session-state',e=>{
          window.deployTrace.phases.push([e.detail.phase,Math.round(performance.now())])
          active(e.detail.phase)
          if(e.detail.phase==='accepted')queueMicrotask(()=>{
            const form=document.getElementById('starter-shop')
            window.deployTrace.handoff={lobby:!document.getElementById('lobby').hidden,
              draft:!form.hidden,disabled:form.querySelector('[data-starter-buy]').disabled,
              hud:!document.getElementById('hud').hidden}
          })
        })
        document.addEventListener('click',e=>{
          if(e.target.closest('[data-starter-buy],[data-starter-free]')){
            active('click')
            window.deployTrace.clicks.push([Math.round(performance.now()),e.isTrusted])
          }
        },true)
      })
      await page.goto(server.origin+(frame?'/test-frame?sandbox='+policy:''),{waitUntil:'commit'})
      if(frame)await page.locator('iframe').waitFor()
      const game=frame?page.frames().find(f=>f!==page.mainFrame()):page.mainFrame()
      const q=s=>game.locator(s)
      const weapon=action==='free'?'pistol':'rifle'
      await q('#starter-shop'+(early?'':'[data-starter-wired]')).waitFor()
      const button=q('#starter-shop [data-starter-'+action+']')
      if(input==='click')await button.click()
      else await button.press(input)
      if (early) {
        record.queued=await q('#starter-shop').getAttribute('data-pending-starter')
        assert.equal(record.queued,weapon,id+' queued loadout')
      }
      ready()
      // Fail promptly on a missing sandbox permission, even before the HUD timeout.
      assert.deepEqual(record.errors,[])
      await q('#hud').waitFor()
      await game.waitForFunction(mag=>Number(document.querySelector('#ammo')?.textContent)===mag &&
         window.deployTrace.phases.some(([state])=>state==='playing'),WEAPONS[weapon].mag)
      Object.assign(record,await game.evaluate(()=>({...window.deployTrace,lock:document.pointerLockElement?.id||null,
        rounds:Number(document.querySelector('#ammo').textContent)})))
      assert.equal(record.lock,frame?null:'game')
      assert.equal(record.clicks.length,1)
      assert.equal(record.clicks[0][1],true)
      // The fallback runs welcome and the pistol's first snapshot in adjacent
      // microtasks. A funded primary waits for the second receipt.
      const {lobby,draft,disabled,hud}=record.handoff
      assert(lobby ? (draft&&disabled) : hud,'leave the locked draft only for the HUD')
      record.paused=await q('#match-resume').isVisible()
      assert(!record.paused,'a focused deployment must enter play')
      const clock=q('#clock')
      await game.waitForFunction(()=>/^\d+:\d{2}$/.test(document.querySelector('#clock')?.textContent))
      const started=await clock.textContent()
      await game.waitForFunction(first=>{
        const time=document.querySelector('#clock')?.textContent
        return /^\d+:\d{2}$/.test(time)&&time!==first
      },started,{timeout:8000})
      record.clock=[started,await clock.textContent()]
      assert.equal(record.phases.filter(([p])=>p==='playing').length,1)
      assert.deepEqual(record.errors,[])
      record.pass=true
      console.log(id,'OK',record.rounds,record.lock||'drag')
    } catch (error) {
      record.failure=String(error).slice(0,420)
      record.pass=false
      console.error(id,record.failure)
    } finally {
      ready()
      await page.screenshot({path:join(out,id+'.jpg'),quality:87}).catch(()=>{})
      await page.close()
    }
  }
  assert(report.tests.length&&report.tests.every(t=>t.pass),'One or more draft actions failed')
} finally {
  await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n')
  await browser?.close()
  server.close()
  await rm(temporary,{recursive:true,force:true})
}
