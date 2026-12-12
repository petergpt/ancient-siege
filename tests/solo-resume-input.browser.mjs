import {chromePath} from '../scripts/browser.mjs'
// Hold the real worker's resume message behind a deterministic gate. All user
// input is native. The worker receives every message, once, in original order.
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {chromium} from 'playwright-core'
import {staticFixture} from '../scripts/quality/sites-fixture.mjs'

const [dir='var/quality/resume-input',root='sites/dist']=process.argv.slice(2)
const out=resolve(dir)
await mkdir(out,{recursive:true})
await mkdir('var',{recursive:true})
const tmp=await mkdtemp(resolve('var/resume-'))
const host=await staticFixture(root)
const report={source:root,cases:[]}
let browser
try{
  browser=await chromium.launch({executablePath:chromePath,
    env:{...process.env,TMPDIR:tmp},args:['--use-angle=vulkan','--enable-features=Vulkan',
      '--disable-vulkan-surface','--enable-gpu','--ignore-gpu-blocklist','--disable-dev-shm-usage']})
  for(const action of ['camera','hold','release','interrupt']){
    const p=await browser.newPage({viewport:{width:1088,height:648}})
    p.setDefaultTimeout(15000)
    const row={action,errors:[]}
    report.cases.push(row)
    p.on('pageerror',e=>row.errors.push(e.message))
    await p.addInitScript(()=>{
      const post=Worker.prototype.postMessage,queue=[]
      const state=window.testGate={arm:false,held:false,released:false,inputs:[],camera:[],hits:[]}
      window.addEventListener('siege:camera-view',e=>state.camera.push(e.detail.view))
      window.addEventListener('keydown',e=>{if(e.isTrusted)state.hits.push(e.code)},true)
      Worker.prototype.postMessage=function(msg,...args){
        if(state.arm&&msg.type==='pause'&&msg.paused===false){state.arm=false;state.held=true;state.start=performance.now()}
        if(state.held){queue.push([this,msg,args]);return}
        if(state.released&&msg.type==='input'){
          const {mx,mz,fire}=msg.input
          state.inputs.push({mx,mz,fire})
        }
        return post.call(this,msg,...args)
      }
      state.release=()=>{
        state.held=false;state.released=true;state.delay=performance.now()-state.start
        for(const [worker,msg,args] of queue.splice(0))post.call(worker,msg,...args)
      }
    })
    try{
      await p.goto(host.origin,{waitUntil:'domcontentloaded'})
      await p.locator('#starter-shop[data-starter-wired] .practice-shortcut').click()
      await p.locator('[data-bot-level="recruit"]').click()
      await p.locator('[data-practice="duel"]').click()
      await p.locator('#hud[data-duel]').waitFor({state:'visible',timeout:60000})
      await p.waitForFunction(()=>document.querySelector('#duel-start').hidden&&document.pointerLockElement?.id==='game')
      await p.keyboard.press('Escape')
      await p.waitForFunction(()=>document.querySelector('#match-running')?.textContent==='Clock paused')
      await p.evaluate(()=>{testGate.arm=true})
      await p.locator('#match-resume').click()
      await p.waitForFunction(()=>testGate.held)
      await p.locator('#match-resume').waitFor({state:'hidden'})
      if(action==='camera')await p.keyboard.press('o')
      else {
        await p.keyboard.down('w')
        if(action==='release')await p.keyboard.up('w')
        if(action==='interrupt'){
          await p.evaluate(()=>window.dispatchEvent(new Event('blur')))
          await p.keyboard.up('w')
        }
      }
      await p.waitForTimeout(75)
      await p.evaluate(()=>testGate.release())
      await p.waitForTimeout(580)
      row.result=await p.evaluate(()=>({
        delay:Math.round(testGate.delay),hits:testGate.hits,views:testGate.camera,
        overhead:document.documentElement.hasAttribute('data-overhead-camera'),
        inputs:testGate.inputs.length,moving:testGate.inputs.filter(i=>Math.hypot(i.mx,i.mz)>.3).length,
        fired:testGate.inputs.filter(i=>i.fire).length,ammo:document.querySelector('#ammo').textContent,
        pause:document.getElementById('match-resume')?.getClientRects().length>0,
      }))
      if(action==='hold')await p.keyboard.up('w')
      assert(row.result.hits.includes(action==='camera'?'KeyO':'KeyW'))
      assert.equal(row.result.overhead,action==='camera')
      assert.equal(row.result.pause,action==='interrupt')
      assert.equal(row.result.moving>0,action==='hold')
      assert.equal(row.result.fired,0)
      assert.equal(row.result.ammo,'24')
      assert.deepEqual(row.errors,[])
      row.pass=true
    }catch(e){
      row.failure=String(e).slice(0,175)
      await p.screenshot({path:join(out,action+'.jpg'),quality:84}).catch(()=>{})
    }finally{
      await p.close()
      console.log(action,row.pass?'PASS':row.failure,JSON.stringify(row.result))
      await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n')
    }
  }
  assert(report.cases.every(r=>r.pass))
}finally{
  await browser?.close()
  await host.close()
  await rm(tmp,{recursive:true,force:true})
}
