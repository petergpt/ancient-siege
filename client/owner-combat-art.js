import {bountyBurst} from './bounty.js';
// The owner-combat adapter has already authenticated, deduplicated and classified
// each cue. This view only paints short-lived marks next to existing HUD numbers.
import {mountRewardReadout} from './owner-reward-readout.js';

const mounts = new WeakMap();

export function mountOwnerCombatArt(hud, {receipts = false} = {}) {
  if (!hud) return () => {};
  const mounted = mounts.get(hud);
  if (mounted) {
    if (receipts) hud.dataset.receiptStage = 'on';
    return mounted;
  }

  const health = hud.querySelector('#health-block');
  const wallet = hud.querySelector('#wallet');
  if (!health || !wallet) return () => {};
  if (receipts) hud.dataset.receiptStage = 'on';
  const income = hud.querySelector('#lane-income');
  const readout = income && mountRewardReadout(income);
  const bounty=bountyBurst(hud);

  const mark = document.createElement('span');
  mark.className = 'owner-hurt-mark';
  mark.setAttribute('aria-hidden', 'true');
  mark.hidden = true;
  health.append(mark);

  let hurtTimer;
  let awardTimer;
  let activeAward = null;
  function clearHurt() {
    clearTimeout(hurtTimer);
    mark.hidden = true;
    mark.textContent = '';
    delete health.dataset.ownerHurt;
  }
  function clearAward() {
    clearTimeout(awardTimer);
    activeAward = null;
    delete wallet.dataset.ownerAwardLabel;
    delete wallet.dataset.ownerAward;
    delete wallet.dataset.ownerAwardAmount;
    delete wallet.dataset.ownerAwardCount;
  }
  function resetAwards() {
    clearAward();
    readout?.clear();
    bounty.clear();
  }
  function reset() {
    clearHurt();
    resetAwards();
  }
  function paint({detail: cue}) {
    if (!cue) return;
    if (cue.kind === 'death') {
      reset();
    } else if (cue.kind === 'hurt' && cue.hp > 0 && Number.isFinite(cue.lostHp) && cue.lostHp > 0) {
      clearTimeout(hurtTimer);
      // If the HUD missed a paint, keep the complete newly visible HP drop.
      mark.textContent = '−' + Math.max(cue.lostHp, cue.recentLostHp ?? 0);
      mark.hidden = false;
      health.dataset.ownerHurt = 'true';
      hurtTimer = setTimeout(clearHurt, 680);
    }
  }

  // Present each accepted batch once, independently of the lifetime of any
  // world-space coins. The state update still owns the actual wallet balance.
  function paintAward({detail: batch}) {
    if (hud.dataset.receiptStage !== 'on' || batch?.kind !== 'award' || !(batch.delta > 0) ||
        !Array.isArray(batch.groups) || !batch.groups.length) return;
    const categories = new Set(batch.groups.map(group => group.kind));
    clearAward();
    activeAward = batch;
    bounty.show(batch);
    wallet.dataset.ownerAward = categories.size === 1 ? batch.groups[0].kind : 'mixed';
    wallet.dataset.ownerAwardAmount = String(batch.delta);
    wallet.dataset.ownerAwardCount = String(batch.count);
    const shown = readout?.present(batch);
    // The operator receipt is updated later in this same HUD paint.
    queueMicrotask(() => {
      if (activeAward !== batch) return;
      const operator = hud.querySelector('#engagement-receipt [data-kind="operator"] [data-feel="bounty"][data-state="earned"]');
      const operatorShowsBatch = batch.count === 1 && batch.groups[0].kind === 'operator' &&
        operator?.checkVisibility() && operator.textContent === batch.amount;
      if (shown !== batch.delta && !operatorShowsBatch) wallet.dataset.ownerAwardLabel = batch.amount;
    });
    awardTimer = setTimeout(clearAward, 820);
  }

  const win = hud.ownerDocument.defaultView;
  const clearHandoff = () => readout?.clearHandoff();
  win.addEventListener('resize', clearHandoff);
  win.addEventListener('blur', clearHandoff);
  win.addEventListener('siege:owner-combat', paint);
  win.addEventListener('siege:owner-combat-reset', reset);
  win.addEventListener('siege:owner-award-reset', resetAwards);
  win.addEventListener('siege:owner-award', paintAward);
  function dispose() {
    if (mounts.get(hud) !== dispose) return;
    win.removeEventListener('resize', clearHandoff);
    win.removeEventListener('blur', clearHandoff);
    win.removeEventListener('siege:owner-combat', paint);
    win.removeEventListener('siege:owner-combat-reset', reset);
    win.removeEventListener('siege:owner-award-reset', resetAwards);
    win.removeEventListener('siege:owner-award', paintAward);
    reset();
    bounty.dispose();
    mark.remove();
    delete hud.dataset.receiptStage;
    mounts.delete(hud);
  }
  dispose.witnessed = id => readout?.witnessed(id);
  dispose.handoff = proof => readout?.handoff(proof) ?? false;
  dispose.clearHandoff = clearHandoff;
  mounts.set(hud, dispose);
  return dispose;
}
