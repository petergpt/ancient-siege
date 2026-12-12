// One append-only ordered stream per match; files are only served to authenticated participants.
import { createHash } from 'node:crypto';
import { mkdirSync, createWriteStream, createReadStream } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export class MatchLedger {
  constructor(directory, header) {
    this.id = header.matchId;
    this.finished = false;
    this.sequence = 0;
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.path = join(directory, this.id + '.ndjson');
    this.stream = createWriteStream(this.path, { flags: 'wx', mode: 0o600 });
    this.stream.on('error', error => {
      this.error = error;
      console.error('Match recording error', this.id, error.message);
    });
    this.record(0, 'header', header);
  }

  record(tick, type, data) {
    if (this.finished || this.error) return;
    this.stream.write(JSON.stringify({ seq: ++this.sequence, tick, type, data }) + '\n');
  }

  async finish(tick, result) {
    if (this.finished) return this.closed;
    this.record(tick, 'result', result);
    this.finished = true;
    this.closed = this.error ? Promise.resolve() : once(this.stream, 'close').catch(() => {});
    this.stream.end();
    return this.closed;
  }

  async serve(response) {
    await this.closed;
    if (this.error) {
      response.writeHead(503).end('Recording unavailable');
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Content-Disposition': 'attachment; filename="' + this.id + '.ndjson"', 'Cache-Control': 'no-store' });
    createReadStream(this.path).on('error', () => response.destroy()).pipe(response);
  }
}

// Access receipts contain one-way seat credentials. They survive a server restart.
export async function writeReceipt(directory, id, data) {
  const { writeFile, rename } = await import('node:fs/promises');
  const final=join(directory,id+'.access.json');
  await writeFile(final+'.tmp',JSON.stringify(data),{mode:0o600});
  await rename(final+'.tmp',final);
}
export async function authorizedReplayFile(directory,id,member){
  if(!/^[0-9a-f]{24}$/.test(id))return null;
  const {readFile,access} = await import('node:fs/promises');
  try{
    const meta=JSON.parse(await readFile(join(directory,id+'.access.json'),'utf8'));
    if(!meta.members.includes(member))return null;
    const file=join(directory,id+'.ndjson');await access(file);return file;
  }catch{return null;}
}
export function serveArchivedReplay(file,id,response){
  response.writeHead(200,{'Content-Type':'application/x-ndjson','Content-Disposition':'attachment; filename="'+id+'.ndjson"','Cache-Control':'no-store'});
  createReadStream(file).on('error',()=>response.destroy()).pipe(response);
}
