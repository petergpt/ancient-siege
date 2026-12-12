// Unpack the numerical surveys used by the simulation. Only parse verified data.
// Source coordinates are converted to game coordinates once, in game/map.js.
import { gunzipSync, inflateSync } from 'node:zlib';
import assert from 'node:assert/strict';

function runs(values) {
  const encoded = [];
  for (let start = 0; start < values.length;) {
    const value = values[start];
    let stop = start + 1;
    while (stop < values.length && stop - start < 65535 && values[stop] === value) stop++;
    const n = stop - start;
    encoded.push(n & 255, n >> 8, value & 255, value >> 8);
    start = stop;
  }
  return Buffer.from(encoded).toString('base64');
}

function paeth(a, b, c) {
  const p = a + b - c;
  const da = Math.abs(p - a), db = Math.abs(p - b), dc = Math.abs(p - c);
  return da <= db && da <= dc ? a : db <= dc ? b : c;
}

// The elevation survey is a non-interlaced 16-bit grayscale PNG.
function heights(png) {
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  let w, h;
  const chunks = [];
  for (let offset = 8; offset < png.length;) {
    const size = png.readUInt32BE(offset);
    const kind = png.toString('ascii', offset + 4, offset + 8);
    const bytes = png.subarray(offset + 8, offset + 8 + size);
    if (kind === 'IHDR') {
      w = bytes.readUInt32BE(0);
      h = bytes.readUInt32BE(4);
      assert.deepEqual([w, h, ...bytes.subarray(8)], [640, 656, 16, 0, 0, 0, 0]);
    }
    if (kind === 'IDAT') chunks.push(bytes);
    offset += size + 12;
  }
  const stride = w * 2;
  const plain = inflateSync(Buffer.concat(chunks), { maxOutputLength: h * (stride + 1) });
  assert.equal(plain.length, h * (stride + 1));
  const grid = new Uint16Array(w * h);
  let previous = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const start = y * (stride + 1);
    const kind = plain[start], row = plain.subarray(start + 1, start + stride + 1);
    assert(kind <= 4);
    for (let n = 0; n < stride; n++) {
      const a = n >= 2 ? row[n - 2] : 0;
      const b = previous[n], c = n >= 2 ? previous[n - 2] : 0;
      const add = kind === 4 ? paeth(a, b, c) : kind === 3 ? (a + b) >> 1 : kind === 2 ? b : kind === 1 ? a : 0;
      row[n] = (row[n] + add) & 255;
    }
    for (let x = 0; x < w; x++) grid[y * w + x] = row.readUInt16BE(2 * x);
    previous = row;
  }
  return { w, h, x0: -10240, y0: -10752, step: 32, rle: runs(grid) };
}

function entities(d) {
  const xy = rows => rows.map(e => [e.x, e.y]);
  const paths = [{}, {}];
  const corners = new Map(d.path_corner.map(p => [p.name, p]));
  for (const spawn of d.npc_dota_spawner) {
    const seen = new Set(), points = [spawn];
    let name = spawn.first;
    while (name && !seen.has(name)) {
      seen.add(name);
      const p = corners.get(name);
      points.push(p);
      name = p.next;
    }
    paths[Number(spawn.team === 'bad')][spawn.lane === 'bot' ? 'bottom' : spawn.lane] = xy(points);
  }
  return {
    trees: xy(d.ent_dota_tree), fountains: xy(d.ent_dota_fountain), ancients: xy(d.npc_dota_fort),
    spawns: d.info_player_start.map(e => [e.x, e.y, e.team]),
    towers: d.npc_dota_tower.map(e => [e.x, e.y, Number(e.subType.at(-1))]),
    racks: d.npc_dota_barracks.map(e => [e.x, e.y, e.subType]),
    camps: d.npc_dota_neutral_spawner.map(e => [e.x, e.y, Number(e.neutralType), e.triggerName]),
    shop: xy(d.ent_dota_shop), gate: xy(d.npc_dota_unit_twin_gate), pit: xy(d.npc_dota_roshan_spawner),
    chasm: xy(d.npc_dota_miniboss_spawner), rune: xy(d.dota_item_rune_spawner_powerup),
    bounty: xy(d.dota_item_rune_spawner_bounty), lotus: xy(d.npc_dota_lotus_pool),
    shrine: xy(d.npc_dota_xp_fountain), watcher: xy(d.npc_dota_lantern), outpost: xy(d.npc_dota_watch_tower),
    currents: d.dota_movespeed_modifier_path, lanePaths: paths
  };
}

export function parseWorld(inputs, files) {
  const { version, sources } = inputs;
  const data = JSON.parse(files['mapdata_742.json']);
  const meta = JSON.parse(files['patch_maps.json']).patches[version];
  const info = JSON.parse(files['info.json']);
  assert(data.source.endsWith(inputs.source + '.vpk'));
  assert.equal(meta.sha1, inputs.source);
  assert.equal(info.map_sha1, inputs.source);
  assert.equal(info.manifest, inputs.manifest);
  const grid = gunzipSync(files['gridnav_742.gnv.gz'], { maxOutputLength: 1024 * 1024 });
  const [w, h, x0, y0] = [16, 20, 24, 28].map(i => grid.readInt32LE(i));
  assert.deepEqual([w, h], [320, 328]);
  const cells = grid.subarray(32, 32 + w * h);
  assert.equal(cells.length, w * h);
  const gates = [], fences = {};
  const raw = gunzipSync(files['entities.json.gz'], { maxOutputLength: 64 * 1024 * 1024 });
  const records = JSON.parse(raw);
  for (const e of records) {
    if (e.classname === 'npc_dota_base_blocker') {
      gates.push({ origin: e.origin, yaw: e.angles[1], team: Number(e.teamnumber) - 2 });
    } else if (e.classname === 'ent_fow_blocker_node') {
      const match = /^\[PR#\]fow_blocker_((?:dire|radiant)_fence_(?:top|bot))$/.exec(e.targetname);
      if (match) (fences[match[1]] ??= []).push(e.origin);
    }
  }
  assert.deepEqual(gates.map(g => g.team).sort(), [0, 0, 1, 1]);
  assert.equal(Object.keys(fences).length, 4);
  const sha256 = Object.fromEntries(Object.entries(inputs.files)
    .filter(([, item]) => item.path.startsWith('data/map/')).map(([key, item]) => [key, item.sha256]));
  const registration = {
    META: { patch: version, ...meta, source: sources.Sloppy + 'data/map/', sha256 },
    ENTITIES: entities(data.data),
    NAV: { w, h, x0: x0 * 64, y0: y0 * 64, step: 64, rle: runs(cells) },
    GROUND: heights(files['heights_742.png'])
  };
  const fortifications = {
    FORT_SOURCE: { commit: new URL(sources.Oldgrowth).pathname.split('/')[3],
      source: sources.Oldgrowth, entitySha256: inputs.files['entities.json.gz'].sha256, ...info },
    BASE_BLOCKERS: gates, FENCE_NODES: fences
  };
  return { registration, fortifications, foliage: vegetation(records, registration.ENTITIES.trees) };
}

// Store only transforms and variant indices for the project's procedural foliage.
function vegetation(source, trees) {
  const round = x => Math.abs(x % 1) === .5 ? Math.round(x / 2) * 2 : Math.round(x);
  // The reference export rounds exact half cents to even. In binary
  // floating point those ties are the odd multiples of one eighth.
  const hundredth = v => Number.isInteger(v * 8) ? round(v * 100) / 100 : Number(v.toFixed(2));
  const key = ([x, y]) => round(x) + ',' + round(y);
  const model = e => (e.model || '').split('/').at(-1).replace(/\.[^.]+$/, '');
  const known = new Map(source.filter(e => e.classname === 'ent_dota_tree').map(e => [key(e.origin), e]));
  assert.equal(known.size, trees.length);
  const types = [...new Set([...known.values()].map(model))].sort();
  const bytes = Buffer.alloc(trees.length * 7);
  for (const [i, point] of trees.entries()) {
    const tree = known.get(key(point));
    assert(tree, 'Unmatched tree origin');
    const offset = i * 7;
    bytes[offset] = types.indexOf(model(tree));
    bytes[offset + 1] = round(tree.scales[0] * 200);
    const yaw = ((tree.angles[1] % 360) + 360) % 360;
    bytes.writeUInt16LE(round(yaw / 360 * 65536) % 65536, offset + 2);
    bytes.set(tree.rendercolor.map(round), offset + 4);
  }
  const props = ['cattails001', 'lily_pads001', 'banner_radiant', 'banner_dire_small'];
  const positions = [];
  for (const item of source) {
    const type = props.indexOf(model(item));
    if (type === -1) continue;
    positions.push([type, ...[...item.origin, item.angles[1]].map(hundredth)]);
  }
  assert.deepEqual(props.map((_, i) => positions.filter(p => p[0] === i).length), [117, 97, 25, 18]);
  return { TREE_MODELS: types, TREE_BYTES: bytes.toString('base64'), PROP_POSITIONS: positions };
}
