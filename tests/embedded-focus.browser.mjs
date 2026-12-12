import {chromePath} from '../scripts/browser.mjs'
// A cross-origin frame received a trusted click 468 ms before window focus.
// Reproduce only the order of focus observations. Keep the real DOM buttons,
// renderer, connection fallback, match clock and pause behavior.
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {chromium} from 'playwright-core'
import {staticFixture} from '../scripts/quality/sites-fixture.mjs'

const [dir='var/quality/frame-focus',root='sites/dist']=process.argv.slice(2)
const out=resolve(dir)
await mkdir(out,{recursive:true})
const tmp=await mkdtemp(resolve('var/focus-'))
const host=await staticFixture(root)
const report={rows:[],source:root}
let browser
try{
  browser=await chromium.launch({executablePath:chromePath,
    env:{...process.env,TMPDIR:tmp},args:['--use-angle=vulkan','--enable-features=Vulkan',
      '--disable-vulkan-surface','--enable-gpu','--ignore-gpu-blocklist','--disable-dev-shm-usage']})
  for(const kind of ['mounted','early','blur','unfocused']){
    const row={kind,errors:[]},p=await browser.newPage({viewport:{width:1088,height:648}})
    report.rows.push(row)
    p.on('pageerror',e=>row.errors.push(e.message.slice(0,160)))
    let release
    const gate=new Promise(resolve=>{release=resolve})
    if(kind==='early')await p.route('**/play/launch-*.js',async route=>{await gate;await route.continue()})
    await p.addInitScript(kind=>{
      if(window===window.top)return
      const focused=document.hasFocus.bind(document)
      let delayed=false
      const events=window.observedFocus=[]
      const record=event=>events.push([event,Math.round(performance.now()),document.hasFocus()])
      Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>!delayed&&focused()})
      window.addEventListener('focus',e=>{if(delayed)e.stopImmediatePropagation()})
      window.addEventListener('blur',()=>record('blur'))
      window.addEventListener('siege:session-state',e=>record(e.detail.phase))
      document.addEventListener('click',e=>{
        if(!e.isTrusted||!e.target.closest('[data-starter-buy],[data-starter-free]'))return
        delayed=true
        record('click')
        if(kind==='blur')setTimeout(()=>window.dispatchEvent(new Event('blur')),80)
        if(kind!=='unfocused')setTimeout(()=>{
          delayed=false
          record('focus')
          window.dispatchEvent(new Event('focus'))
        },468)
      },true)
    },kind)
    try{
      await p.goto(host.origin+'/test-frame?sandbox=opaque',{waitUntil:'commit'})
      await p.locator('iframe').waitFor()
      const g=p.frames().find(frame=>frame!==p.mainFrame())
      if(kind!=='early')await g.waitForFunction(()=>performance.getEntriesByName('siege-lobby-interactive').length>0)
      await g.locator('#starter-shop [data-starter-'+(kind==='early'?'free':'buy')+']').click()
      release()
      await g.waitForFunction(()=>window.observedFocus.some(e=>e[0]==='playing'),null,{timeout:60000})
      const resume=g.locator('#match-resume')
      if(kind==='blur'||kind==='unfocused'){
        await resume.waitFor()
        // An interruption before the first horn holds the opening. The game
        // cannot be in "Clock paused" until the match has actually begun.
        await g.waitForFunction(()=>document.getElementById('match-running')?.textContent==='Waiting to start')
        const clock=g.locator('#clock')
        row.heldClock=await clock.textContent()
        await g.evaluate(()=>{delete document.hasFocus})
        await p.waitForTimeout(1200)
        assert.equal(await clock.textContent(),row.heldClock)
        assert(await resume.isVisible())
        row.paused=true
        await resume.click()
        await g.waitForFunction(()=>/^4:5/.test(document.getElementById('clock')?.textContent),null,{timeout:12000})
        assert.equal(await resume.isVisible(),false)
        assert.equal(await g.locator('#ammo').textContent(),'24','resuming must not fire the weapon')
        row.explicitResume=true
      }else{
        await g.waitForFunction(()=>/^4:5/.test(document.getElementById('clock')?.textContent),null,{timeout:15000})
        assert.equal(await resume.isVisible(),false)
        row.paused=false
        assert.equal(await g.locator('#ammo').textContent(),kind==='early'?'15':'24')
        // Transfer focus to a real element in the outer document. The
        // completed handoff must never suppress this later interruption.
        await p.evaluate(()=>{
          const button=document.createElement('button')
          button.textContent='Outside the match'
          document.body.prepend(button)
          button.focus()
        })
        await resume.waitFor()
        await g.waitForFunction(()=>/Clock paused/.test(document.getElementById('match-running')?.textContent))
        row.outerPause=true
      }
      row.events=await g.evaluate(()=>window.observedFocus)
      assert.equal(row.events.filter(([event])=>event==='playing').length,1)
      assert.equal(row.events.find(([event])=>event==='click')[2],false)
      assert.deepEqual(row.errors,[])
      row.pass=true
      console.log(kind,'PASS',row.paused?'paused':'played and paused on real blur')
    }catch(error){
      row.failure=String(error).slice(0,250)
      row.events=await p.frames()[1]?.evaluate(()=>window.observedFocus).catch(()=>[])
      await p.screenshot({path:join(out,kind+'.jpg')}).catch(()=>{})
      console.error(kind,row.failure,row.events)
    }finally{
      release()
      await p.close()
      await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n')
    }
  }
  assert(report.rows.every(r=>r.pass))
}finally{
  await browser?.close()
  await host.close()
  await rm(tmp,{recursive:true,force:true})
}
