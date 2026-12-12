import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compileFunction} from 'node:vm';
import * as sim from '../game/core.js';
import {privatePickupId,laneDropEvent} from '../game/lane-ammo.js';

const server=readFileSync(new URL('../server/index.js',import.meta.url),'utf8');
const start=server.indexOf('function observerState(room,frame)');
const end=server.indexOf('function broadcast(room,',start);
assert(start>=0 && end>start);
const observe=compileFunction(server.slice(start,end)+'\nreturn observerState({game},frame);',
  ['sim','isArmoryAdmissionNotice','isPersonalCredit','privatePickupId','laneDropEvent','game','frame']);

export function delayedObserverView(game,frame=sim.snapshotFrame(game)){
  return observe(sim,sim.isArmoryAdmissionNotice,sim.isPersonalCredit,privatePickupId,laneDropEvent,game,frame);
}
