// Optional Playwright checks use a local browser or a Playwright installation.
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const chromePath = process.env.CHROME_BIN || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  ...[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA]
    .filter(Boolean).map(base => join(base,'Google','Chrome','Application','chrome.exe')),
].find(path => existsSync(path))
