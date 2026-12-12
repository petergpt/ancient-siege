import {tmpdir} from 'node:os'
import {join as tempPath} from 'node:path'
import {chromePath} from '../scripts/browser.mjs'
// Offline copy-fit check using the existing status style and shipped font.
import assert from 'node:assert/strict'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {towerPushText} from '../client/tower-push.js'
import {openingPushText} from '../client/opening-push.js'

const asset = path => readFile(new URL('../'+path,import.meta.url))
const css = await asset('client/opening-status.css')
const font = await asset('assets/fonts/barlowcondensed600.woff2')
const picture = {phase:'self',ownerId:'p',viewedId:'p',matchId:'m',deaths:0}
const owner = {id:'p',hp:100,deaths:0,openingPush:{until:180,count:1,awarded:0,completedAt:null}}
const state = {time:180,phase:'live',observerId:'p',matchId:'m'}
const push = {start:180,until:360,eligibleAt:183,damage:0,awarded:0,completedAt:null}
const scratch = await mkdtemp(tempPath(tmpdir(),'tower-hud-'))
let browser
try {
  browser = await chromium.launch({env:{...process.env,TMPDIR:scratch},executablePath:chromePath,args:['--disable-dev-shm-usage']})
  for (const [width,height,scale] of [[640,360,1.5],[720,450,1.5],[1280,720,1]]) {
    const page = await browser.newPage({viewport:{width,height}})
    await page.setContent(`<style>@font-face{font-family:Barlow;src:url(data:font/woff2;base64,${font.toString('base64')});font-weight:600}
      :root{--cond:Barlow;--hs:${scale}}${css}</style><div id="feed"></div><div id="opening-push"></div>`)
    await page.evaluate(()=>document.fonts.load('600 13px Barlow').then(fonts=>{if(!fonts.length)throw Error('Missing HUD font')}))
    const measure = value=>page.locator('#opening-push').evaluate((node,text)=>{
      node.textContent=text
      const range=document.createRange()
      range.selectNodeContents(node)
      return {lines:range.getClientRects().length,overflow:node.scrollWidth>node.clientWidth}
    },value)
    for (const lang of ['en','es']) {
      const reference = await measure(openingPushText({...state,time:100},owner,picture,lang))
      for (const [time,record] of [[180,push],[184,{...push,damage:24}],[185,{...push,damage:25,completedAt:185,awarded:50}]]) {
        const value=towerPushText({...state,time},{...owner,towerPush:record},picture,lang)
        const {lines,overflow}=await measure(value)
        console.log(width+'x'+height,scale,lang,lines+' lines (opening offer '+reference.lines+')',value)
        assert(value && !overflow && lines<=reference.lines,'Status exceeds opening offer footprint')
      }
    }
    await page.close()
  }
} finally { await browser?.close(); await rm(scratch,{recursive:true,force:true}) }
