// Loopback-only gzip fixture for the static bundle and its restricted frame tests.
import {createServer} from 'node:http'
import {once} from 'node:events'
import {readFile} from 'node:fs/promises'
import {resolve,extname,sep} from 'node:path'
import {gzipSync} from 'node:zlib'

export async function staticFixture(directory='sites/dist'){
  const root=resolve(directory)
  const mime={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'text/javascript',
    '.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.mp3':'audio/mpeg',
    '.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.txt':'text/plain'}
  const cache=new Map()
  async function serve(req,res){
    const url=new URL(req.url,'http://localhost')
    const frame=url.pathname==='/test-frame'
    const policy=url.searchParams.get('sandbox')
    // The outer page does not grant pointer lock. Removing allow-same-origin
    // also disables storage and same-origin Worker construction.
    if(frame){
      res.setHeader('Content-Type',mime['.html'])
      res.end('<!doctype html><link rel="icon" href="data:,"><style>body{margin:0}iframe{width:100vw;height:100vh;display:block;border:0}</style>'+
        '<iframe title="Ancient Siege" sandbox="allow-scripts'+(policy==='locked'?' allow-same-origin':'')+
        '" src="/?sandbox='+policy+(url.searchParams.has('profile')?'&amp;profile':'')+'"></iframe>')
      return
    }
    const path=resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)))
    if(!path.startsWith(root+sep)||!mime[extname(path)]){res.writeHead(404);res.end();return}
    const compressed=/\b(gzip)\b/.test(req.headers['accept-encoding']??'')&&/\.(js|css|svg|html)$/.test(path)
    const key=path+(compressed?'.gz':'')
    if(!cache.has(key)){
      const raw=await readFile(path)
      cache.set(key,compressed?gzipSync(raw):raw)
    }
    const data=cache.get(key)
    const headers={'Content-Type':mime[extname(path)],'Content-Length':data.length,
      'Cache-Control':'no-cache','Vary':'Accept-Encoding',
      'Access-Control-Allow-Origin':'*','Timing-Allow-Origin':'*'}
    if(compressed)headers['Content-Encoding']='gzip'
    if(policy==='opaque'||policy==='locked')headers['Content-Security-Policy']="worker-src 'none'"
    res.writeHead(200,headers);res.end(data)
  }
  const server=createServer((req,res)=>serve(req,res).catch(()=>{res.writeHead(404);res.end()}))
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  return {origin,close(){server.close()}}
}
