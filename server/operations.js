// The authority writes only interval counts and match identifiers. Staff inspect this store locally.
import {randomUUID} from 'node:crypto';
import {openSync, closeSync, chmodSync, mkdirSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {SIEGE_RULES} from '../game/siege.js';

export const SAMPLE_MS=15000;
export const STALE_SECONDS=90;
export const RECEIPT_GRACE_SECONDS=30;
export const RECORDING_WINDOW_DAYS=30;
export const DAY=86400000;
export const fullSiege=mode=>['practice','private','unranked'].includes(mode);
export const liveSiege=room=>fullSiege(room.mode) && !room.paused && !room.finished && !room.game.result && room.game.time>=0;
const emptyCounts=()=>({starts:0,startFailures:0,drops:0,seatSeconds:0,steps:0,slowSteps:0,lostTicks:0});

export function recordingInterruption(round,host,now,stale=STALE_SECONDS,grace=RECEIPT_GRACE_SECONDS){
  if(now-host.last<grace*1000 || (round.ended!==null && now-round.ended<grace*1000)) return null;
  if(!host.closed && now-host.last<=stale*1000) return null;
  const phase=round.ended!==null?'finalization':round.live===null?'assembly':'live';
  return {state:'unsealed',phase,authority:host.closed?'closed':'heartbeat-expired'};
}

// This support lookup never creates a journal or writes to an old authority's records.
export function unsealedRecording(directory,matchId,now=Date.now()){
  const file=join(directory,'operations.sqlite');
  if(!existsSync(file)||existsSync(join(directory,matchId+'.access.json'))) return null;
  let db;
  try{
    db=new DatabaseSync(file,{readOnly:true});
    const row=db.prepare('SELECT live,ended,last,closed FROM rounds JOIN hosts ON hosts.id=rounds.host WHERE rounds.id=?').get(matchId);
    return row?recordingInterruption(row,row,now):null;
  }catch(error){
    // A damaged or unavailable operations store must not hide a participant's existing cases.
    if(error.code?.startsWith('ERR_SQLITE'))return null;
    throw error;
  }finally{db?.close();}
}

export function openOperations(directory,create=false){
  const path=join(directory,'operations.sqlite');
  if(create){
    mkdirSync(directory,{recursive:true,mode:0o700});
    closeSync(openSync(path,'a',0o600));chmodSync(path,0o600);
  }else if(!existsSync(path))throw Error('No operations store in '+directory+'. Start an instrumented host with this SIEGE_DATA_DIR.');
  const db=new DatabaseSync(path);
  try{db.exec(`PRAGMA busy_timeout=${create?25:1000}; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS hosts(id TEXT PRIMARY KEY,region TEXT NOT NULL,build TEXT NOT NULL,started INTEGER NOT NULL,last INTEGER NOT NULL,closed INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS samples(id INTEGER PRIMARY KEY,host TEXT NOT NULL,at INTEGER NOT NULL,counts TEXT NOT NULL,waves TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS sample_time ON samples(at);
    CREATE INDEX IF NOT EXISTS sample_host ON samples(host,at);
    CREATE TABLE IF NOT EXISTS rounds(id TEXT PRIMARY KEY,host TEXT NOT NULL,opened INTEGER NOT NULL,live INTEGER,ended INTEGER);
    CREATE INDEX IF NOT EXISTS round_host ON rounds(host);
    CREATE TABLE IF NOT EXISTS audits(id TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,issue TEXT NOT NULL,resultCount INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS alarms(id TEXT PRIMARY KEY,details TEXT NOT NULL);`);}catch(error){db.close();throw error;}
  return db;
}

export class HostOperations {
  constructor(directory,{region,build,now=Date.now}){
    this.now=now;this.directory=directory;this.region=region;this.build=build;this.id=randomUUID();this.counts=emptyCounts();
    this.started=now();this.next=this.started+SAMPLE_MS;this.cleanupAt=this.started;this.retryAt=0;this.pending=new Map();
    this.write(()=>{});
  }
  write(work){
    if(this.now()<this.retryAt)return;
    try{
      if(!this.db){
        this.db=openOperations(this.directory,true);
        this.db.prepare('INSERT OR IGNORE INTO hosts VALUES(?,?,?,?,?,0)').run(this.id,this.region,this.build,this.started,this.now());
      }
      work(this.db);this.retryAt=0;
    }catch(error){
      this.retryAt=this.now()+SAMPLE_MS;
      console.error('Operations journal unavailable; retrying in 15 seconds',error.code||error.name);
      this.db?.close();this.db=null;
    }
  }
  persistRound(room){
    this.pending.set(room.round,[room.round,this.id,room.opsOpened,room.opsLive,room.opsEnded]);
    this.write(db=>this.savePending(db));
  }
  savePending(db){
    if(!this.pending.size)return;
    const statement=db.prepare(`INSERT INTO rounds VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      live=COALESCE(excluded.live,live),ended=COALESCE(excluded.ended,ended)`);
    for(const [id,row] of this.pending){statement.run(...row);this.pending.delete(id);}
  }
  opened(room){
    room.opsOpened=this.now();room.opsLive=null;room.opsEnded=null;room.opsWave=null;
    if(fullSiege(room.mode))this.persistRound(room);
  }
  ended(room){
    if(fullSiege(room.mode)){room.opsEnded=this.now();this.persistRound(room);}
  }
  active(room,seats,seconds){
    if(room.opsLive===null){room.opsLive=this.now();this.persistRound(room);}
    this.counts.seatSeconds+=seats*seconds;
  }
  flush(rooms,closed=false){
    const at=this.now();this.next=at+SAMPLE_MS;
    const waves=[];
    if(!closed)for(const room of rooms)if(liveSiege(room)){
      const due=room.opsWave===null?0:room.opsWave+SIEGE_RULES.horn;
      if(due<SIEGE_RULES.timeLimit && room.game.time>due)waves.push({matchId:room.round,clock:+room.game.time.toFixed(2),lastWave:room.opsWave,late:+(room.game.time-due).toFixed(2)});
    }
    this.write(db=>{
      this.savePending(db);
      db.exec('BEGIN IMMEDIATE');
      try{
        db.prepare('INSERT INTO samples(host,at,counts,waves) VALUES(?,?,?,?)').run(this.id,at,JSON.stringify(this.counts),JSON.stringify(waves));
        db.prepare('UPDATE hosts SET last=?,closed=? WHERE id=?').run(at,+closed,this.id);
        if(at>=this.cleanupAt){
          this.cleanupAt=at+3600000;
          const before=at-8*DAY;
          db.prepare('DELETE FROM samples WHERE at<?').run(before);
          db.prepare("DELETE FROM rounds WHERE COALESCE(ended,opened)<? AND id NOT IN (SELECT id FROM audits WHERE issue<>'[]')").run(at-RECORDING_WINDOW_DAYS*DAY);
          db.exec('DELETE FROM audits WHERE id NOT IN (SELECT id FROM rounds)');
          db.prepare('DELETE FROM hosts WHERE last<? AND id NOT IN (SELECT host FROM rounds)').run(before);
        }
        db.exec('COMMIT');this.counts=emptyCounts();
      }catch(e){db.exec('ROLLBACK');throw e;}
    });
  }
  close(rooms){this.flush(rooms,true);this.db?.close();}
}
