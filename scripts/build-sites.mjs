// Build the browser-only edition from the live game, without a Node service.
// Static hosting and the portable HTML share the same simulation and launcher.
import {build} from 'esbuild'
import {readFile, writeFile, mkdir, readdir, rename, mkdtemp, rm, chmod} from 'node:fs/promises'
import {resolve, dirname, join, relative, extname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {execFileSync} from 'node:child_process'
import {BUILD} from '../server/build.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const out = resolve(root, 'sites/dist')
const outputArg=process.argv.indexOf('--out')
if(outputArg!==-1 && (!process.argv[outputArg+1] || process.argv[outputArg+1].startsWith('--')))
  throw Error('Specify a folder after --out')
const folder=outputArg===-1 ? join(root,'deliverables/ancient-siege-playtest') : resolve(process.argv[outputArg+1])
const standalone = process.argv.includes('--standalone')
const archive = process.argv.includes('--archive')
const read = p => readFile(join(root,p),'utf8')
const digest = b => createHash('sha256').update(b).digest('hex').slice(0,12)
const mediaTypes = {'.mp3':'audio/mpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml',
  '.woff2':'font/woff2','.jpg':'image/jpeg','.ico':'image/x-icon','.ogg':'audio/ogg','.wav':'audio/wav'}
const media = new Map()
for (const path of (await readdir(join(root,'assets'),{recursive:true})).sort()) {
  if (mediaTypes[extname(path)]) media.set('/assets/'+path,await readFile(join(root,'assets',path)))
}
const plugins = [{
  name:'local-game',
  setup(b) {
    b.onResolve({filter:/\.\/match-host\.js$/},()=>({path:join(root,'sites/match-host.js')}))
    b.onResolve({filter:/\/game\/release\.js$/},()=>({path:'release',namespace:'generated'}))
    b.onResolve({filter:/^node:crypto$/},()=>({path:'crypto',namespace:'generated'}))
    b.onLoad({filter:/.*/,namespace:'generated'}, ({path})=>({
      // Only the validation and seat helpers from server/protocol.js are
      // reachable. Fail closed if server-side token minting is ever imported.
      contents:path==='release'?'export const BUILD='+JSON.stringify(BUILD):
        'export function randomBytes(){throw Error("Server-only entropy")} export const randomInt=randomBytes'
    }))
  }
}]
const opts={absWorkingDir:root,bundle:true,write:false,platform:'browser',minify:true,legalComments:'inline',
  target:'es2022',logLevel:'warning',plugins,metafile:true,charset:'utf8'}
const worker=(await build({...opts,entryPoints:['sites/solo-worker.js'],format:'iife'})).outputFiles[0]
const workerName='play/match-'+digest(worker.contents)+'.js'
const define={MATCH_WORKER_PATH:JSON.stringify('/'+workerName)}
const source=await read('index.html')
const entryLines=[...source.matchAll(/<script type="module" src="\/([^"]+)"><\/script>/g)]
const styleLines=[...source.matchAll(/<link rel="stylesheet" href="\/([^"]+)">/g)]
if (!entryLines.some(e=>e[1]==='client/boot.js')||!styleLines.length)throw Error('Missing game entry')
const jsSource=entryLines.map(m=>'import "./'+m[1]+'"').join('\n')
const jsEntry={contents:jsSource,resolveDir:root,sourcefile:'launch.js'}
const styleEntry={contents:styleLines.map(m=>'@import "./'+m[1]+'";').join('\n'),resolveDir:root,loader:'css'}
const css=(await build({...opts,stdin:styleEntry,external:['/assets/*','../assets/*']})).outputFiles[0]
const cssText=css.text.replaceAll('../assets/','/assets/')
const cssName='play/court-'+digest(cssText)+'.css'
const withoutEntries = source
  .replace(/<script type="importmap">[^<]+<\/script>|<link rel="modulepreload"[^>]*>/g,'')
  .replace(/<link rel="stylesheet"[^>]*>/g,'')
  .replace(/<script type="module" src="[^"]+"><\/script>/g,'')
  .replace('<html lang="en">','<html lang="en" data-local-play>')
  .replace("try{seat=JSON.parse(sessionStorage.getItem('siege.seat'))}catch{}",'')
const stage=await mkdtemp(join(root,'sites/.build-'))
const put=async(path,bytes)=>{await mkdir(dirname(join(stage,path)),{recursive:true});await writeFile(join(stage,path),bytes)}
const bytes=(a,b)=>a+b.length
try {
  const bundle=await build({...opts,stdin:jsEntry,outdir:'play',entryNames:'launch-[hash]',chunkNames:'part-[hash]',format:'esm',splitting:true,define})
  const outputs=Object.entries(bundle.metafile.outputs)
  const initial=outputs.find(([,v])=>v.entryPoint==='launch.js')?.[0]
  if (!initial) throw Error('Launch bundle not found')
  // Start downloading the main client and scene before the first JS task.
  // The draft remains interactive while the graphics context warms up.
  const preload=new Set()
  const follow=name=>{
    if(preload.has(name))return
    preload.add(name)
    for(const edge of bundle.metafile.outputs[name].imports)if(edge.kind==='import-statement')follow(edge.path)
  }
  follow(initial)
  const draft=new Set(preload)
  for(const [path,item] of outputs)if(['client/main.js','client/view.js'].includes(item.entryPoint))follow(path)
  // Keep the small graph that wires Play first. Within each group start the
  // longest transfers early, ahead of optional portraits and radio audio.
  const priority=[...preload].sort((a,b)=>Number(draft.has(b))-Number(draft.has(a))||
    bundle.metafile.outputs[b].bytes-bundle.metafile.outputs[a].bytes)
  const head='<link rel="stylesheet" href="/'+cssName+'">\n'+priority.map(name=>'<link rel="modulepreload" fetchpriority="high" href="/'+name+'">').join('\n')
  const page=withoutEntries.replace('</head>',()=>head+'\n</head>')
    .replace('</body>',()=>'<script type="module" src="/'+initial+'"></script>\n</body>')
  for(const f of bundle.outputFiles)await put(relative(root,f.path),f.contents)
  await put('index.html',page)
  await put(cssName,cssText)
  await put(workerName,worker.contents)
  const refs=new Set()
  const findMedia=s=>{for (const [,path] of s.matchAll(/(?:\.\.)?(\/assets\/[\w./-]+\.(?:webp|woff2|jpg|png|svg|mp3|ogg|wav|ico))/gi))refs.add(path)}
  for(const f of [page,cssText,...bundle.outputFiles.map(f=>f.text)])findMedia(f)
  // The hero roster picks a team/role/loadout plate at runtime.
  for(const path of media.keys())if(path.startsWith('/assets/rampart/'))refs.add(path)
  for(const path of refs){
    if(!media.has(path))throw Error('Missing game asset '+path)
    await put(path,media.get(path))
  }
  const notices=[]
  for (const path of ['LICENSE','THIRD_PARTY.md','third-party/sikleq-LICENSE.txt',
    'node_modules/three/LICENSE','assets/materials/sources.txt','assets/radio-sources.txt',...(await readdir(join(root,'assets/fonts'))).filter(f=>f.endsWith('.txt')).map(f=>'assets/fonts/'+f)])
    notices.push(await read(path))
  await put('credits.txt',notices.join('\n\n'))
  const report={build:BUILD,entry:initial,worker:workerName,preloads:preload.size,styles:styleLines.length,
    modules: Object.keys(bundle.metafile.inputs).length, scripts:bundle.outputFiles.length,
    scriptBytes:bundle.outputFiles.map(f=>f.contents).reduce(bytes,0),workerBytes:worker.contents.length,
    cssBytes:Buffer.byteLength(cssText),mediaFiles:refs.size,mediaBytes:[...refs].map(k=>media.get(k)).reduce(bytes,0)}
  const initialFiles=[page,cssText,...bundle.outputFiles.filter(f=>preload.has(relative(root,f.path))).map(f=>f.contents)]
  report.initialCodeGzip=initialFiles.map(f=>gzipSync(f)).reduce(bytes,0)
  if (standalone) {
    const inline=await build({...opts,stdin:jsEntry,format:'esm',define})
    const uri=key=>{
      const data=media.get(key)
      if(!data)throw Error('Unresolved portable asset '+key)
      return 'data:'+mediaTypes[extname(key)]+';base64,'+data.toString('base64')
    }
    const replacePaths=s=>s.replace(/(?:\.\.)?(\/assets\/[\w./-]+\.(?:webp|woff2|jpg|png|svg|mp3|ogg|wav|ico))/gi,(_,key)=>uri(key))
    // Turn repeated CSS images into shared custom properties. @font-face
    // descriptors still need a literal resource. Inline only assets in use.
    const variables=new Map()
    const styles=s=>replacePaths(s.replace(/url\(["']?(?:\.\.)?(\/assets\/[\w./-]+\.(?:webp|jpg|png|svg))["']?\)/gi,(_,key)=>{
      if(!variables.has(key))variables.set(key,'--media-'+variables.size)
      return 'var('+variables.get(key)+')'
    }))
    const localCSS=styles(cssText)
    const localPage=styles(withoutEntries)
    const props=[...variables].map(([p,k])=>k+':url("'+uri(p)+'")').join(';')
    // The opening scene and the selectable roster share several large cutouts.
    // Reuse the original CSS declaration without a second base64 copy or a
    // layout read. Other portraits are needed only by the roster script.
    const localPlates=Object.fromEntries([...refs].filter(p=>/^\/assets\/rampart\/(radiant|dire)-.*\.webp$/.test(p))
      .map(p=>[p,variables.get(p)??uri(p)]))
    const setupPlates=`globalThis.siegePlates=${JSON.stringify(localPlates)};
      {
        const media=document.getElementById('portable-style').sheet.cssRules[0].style
        for(const [path,value] of Object.entries(globalThis.siegePlates)){
          if(value.startsWith('--'))globalThis.siegePlates[path]=media.getPropertyValue(value).match(/data:[^"')\\s]+/)[0]
        }
      }
    `
    const escapeScript=code=>code.replace(/<\/script/gi,'<\\/script')
    const js=escapeScript(replacePaths(inline.outputFiles[0].text))
    const portable=localPage.replace('</head>',()=>'<style id="portable-style">:root{'+props+'}'+localCSS+'</style></head>')
      .replace('</body>',()=>'<script type="application/javascript+worker" id="match-worker">'+escapeScript(worker.text)+'</script>\n'+
        '<script type="module">'+setupPlates+js+'</script>\n'+
        '<template id="credits">'+notices.join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template>\n</body>')
    const file='ancient-siege-solo-'+digest(portable)+'.html'
    await mkdir(folder,{recursive:true})
    await writeFile(join(folder,file),portable)
    report.portable={file,bytes:Buffer.byteLength(portable)}
  }
  if(archive){
    // Identical inputs yield the same archive. Extract at the root of dist/.
    await mkdir(folder,{recursive:true})
    const pending=join(folder,'.static-'+process.pid+'.zip')
    try{
      const count=execFileSync(process.env.PYTHON||'python3',['-c',`import pathlib,shutil,sys,zipfile
root=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(sys.argv[2],'w',compression=zipfile.ZIP_DEFLATED) as z:
    for f in sorted(root.rglob('*')):
        if not f.is_file(): continue
        info=zipfile.ZipInfo(f.relative_to(root).as_posix(),(2026,1,1,0,0,0))
        info.create_system=3
        info.external_attr=0o100644<<16
        info.compress_type=zipfile.ZIP_DEFLATED
        with f.open('rb') as src,z.open(info,'w') as dst: shutil.copyfileobj(src,dst)
with zipfile.ZipFile(sys.argv[2]) as z:
    assert 'index.html' in z.namelist() and z.testzip() is None
    print(len(z.namelist()))
`,stage,pending],{encoding:'utf8'})
      const data=await readFile(pending)
      const sha256=createHash('sha256').update(data).digest('hex')
      const file='ancient-siege-sites-'+sha256.slice(0,12)+'.zip'
      await rename(pending,join(folder,file))
      report.archive={file,bytes:data.length,files:Number(count),sha256}
    }finally{await rm(pending,{force:true})}
  }
  // Replace only our own generated dist directory, after validating every file.
  await chmod(stage,0o755)
  await rm(out,{force:true,recursive:true})
  await rename(stage,out)
  console.log(JSON.stringify(report,null,2))
} finally {
  await rm(stage,{force:true,recursive:true})
}
