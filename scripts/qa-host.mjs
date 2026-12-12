// Run an unmodified release host with its own port, clock, static root and replay directory.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const qaHostRoot = resolve(
  process.env.SIEGE_HOST_ROOT || fileURLToPath(new URL('../', import.meta.url)),
)
export const releaseModule = (name) => import(pathToFileURL(resolve(qaHostRoot, name)).href)
export async function startQaHost(records) {
  const child = spawn(process.execPath, [resolve(qaHostRoot, 'server/index.js')], {
    cwd: qaHostRoot,
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', SIEGE_DATA_DIR: records },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const running = () => child.exitCode === null && child.signalCode === null
  const terminate = () => {
    if (running()) child.kill('SIGTERM')
  }
  process.once('exit', terminate)
  const url = await new Promise((succeed, reject) => {
    let log = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      log += chunk
      const match = /listening at http:\/\/localhost:(\d+)/.exec(log)
      if (match) succeed('http://127.0.0.1:' + match[1])
    })
    child.once('error', reject)
    child.once('exit', (code) => reject(Error('Match service exited ' + code)))
  })
  const metrics = async () => await (await fetch(url + '/health')).json()
  const health = await metrics(),
    manifest = await (await fetch(url + '/asset-manifest.json')).json()
  return {
    url,
    pid:child.pid,
    metrics,
    health,
    manifest,
    async close() {
      if (running()) {
        const exit = once(child, 'exit')
        terminate()
        await exit
      }
      process.off('exit', terminate)
    },
  }
}
