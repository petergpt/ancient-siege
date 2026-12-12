// Fetch the pinned data once. Startup and tests work offline after setup.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseWorld } from './parse-world.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const script = name => join(root, 'scripts', name);
const inputs = JSON.parse(await readFile(script('world-inputs.json')));
const output = ['game/registration.js', 'game/fortifications.js', 'client/vegetation-data.js', 'client/ground-paint-data.js'];
const cache = join(root, 'var', 'world', inputs.version);
const stamp = join(cache, 'build.json');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function cached(file, expected) {
  try {
    const data = await readFile(file);
    return hash(data) === expected ? data : null;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return null;
  }
}

async function get(name) {
  const item = inputs.files[name];
  const url = new URL(item.path, inputs.sources[item.source]);
  assert.equal(url.origin, 'https://raw.githubusercontent.com');
  const dest = join(cache, name);
  const saved = await cached(dest, item.sha256);
  if (saved) return [name, saved];
  if (process.env.SIEGE_OFFLINE === '1') throw new Error('Offline setup needs ' + dest);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(45000), redirect: 'error' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (hash(bytes) !== item.sha256) throw new Error('SHA-256 mismatch');
      const temp = dest + '.' + process.pid;
      await writeFile(temp, bytes);
      await rename(temp, dest);
      return [name, bytes];
    } catch (err) {
      if (attempt === 2) {
        throw new Error('Could not prepare ' + name + ' from ' + url + ' (' +
          (err.cause?.message || err.message) + '). Check your connection and run npm run setup:world again.');
      }
      await delay(400 * (attempt + 1));
    }
  }
}

async function current(version) {
  try {
    const state = JSON.parse(await readFile(stamp, 'utf8'));
    if (state.version !== version) return false;
    for (const file of output) {
      if (!await cached(join(root, file), state.files[file])) return false;
    }
    return true;
  } catch (err) {
    if (err.code === 'ENOENT' || err instanceof SyntaxError) return false;
    throw err;
  }
}

function moduleText(values) {
  return '// Generated locally by npm run setup:world. See THIRD_PARTY.md.\n' +
    Object.entries(values).map(([name, value]) => 'export const ' + name + '=' + JSON.stringify(value) + ';\n').join('');
}
async function build() {
  const sources = ['world-inputs.json', 'prepare-world.mjs', 'parse-world.mjs', 'ground-colors.mjs'];
  const version = hash(Buffer.concat(await Promise.all(sources.map(file => readFile(script(file))))));
  if (await current(version)) return;
  await mkdir(cache, { recursive: true });
  console.log('Preparing battlefield ' + inputs.version + '. Checking pinned public inputs and local cache…');
  const files = Object.fromEntries(await Promise.all(Object.keys(inputs.files).map(get)));
  const { registration, fortifications, foliage } = parseWorld(inputs, files);
  const { groundColors } = await import('./ground-colors.mjs');
  const colors = await groundColors(files, registration.ENTITIES);
  // Write complete modules before replacing the cached set.
  const tmp = await mkdtemp(join(cache, 'build-'));
  try {
    for (const dir of ['game', 'client']) await mkdir(join(tmp, dir));
    await writeFile(join(tmp, output[0]), moduleText(registration));
    await writeFile(join(tmp, output[1]), moduleText(fortifications));
    await writeFile(join(tmp, output[2]), moduleText(foliage));
    await writeFile(join(tmp, output[3]), moduleText(colors));
    const checksums = {};
    for (const file of output) {
      checksums[file] = hash(await readFile(join(tmp, file)));
      await rename(join(tmp, file), join(root, file));
    }
    await writeFile(join(tmp, 'build.json'), JSON.stringify({ version, files: checksums }, null, 2) + '\n');
    await rename(join(tmp, 'build.json'), stamp);
    console.log('Battlefield ready. Future launches use the local files.');
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
try {
  await build();
} catch (err) {
  console.error(err.message);
  if (process.env.DEBUG) console.error(err);
  process.exitCode = 1;
}
