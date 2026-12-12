import {blockedImpactLabel} from './tower-feedback.js'

// The damage cross and blocked shield are independent outcomes of one attack.
// A pellet result can precede the shot row, even on a later delivery.
export function createShotMarks(crosshair, shield, label) {
  let lastState, preWelcomeState, visible, match, seat, life, newestTick
  let baseline = true, floor = -1, seen = -1, through = -Infinity, attackAt = -Infinity
  let damageSeen = false, shieldSeen = false, damageTarget, shieldTarget
  let hitTimer, shieldTimer
  let anchoredAttack
  let witnessedAt = -Infinity, firstHitId, operatorOnly = false, operatorDeadline = -Infinity

  function clearAnchor() {
    if (anchoredAttack === undefined) return
    anchoredAttack = undefined
    delete crosshair.dataset.arenaImpact
    crosshair.style.removeProperty('--arena-impact-x')
    crosshair.style.removeProperty('--arena-impact-y')
  }
  function placeAnchor(point) {
    if (!point || point.time !== attackAt || (hitTimer === undefined && shieldTimer === undefined) ||
        !Number.isFinite(point.x) || !Number.isFinite(point.y) || Math.abs(point.x)>1 || Math.abs(point.y)>1) {
      clearAnchor()
      return
    }
    if (anchoredAttack === attackAt) return
    anchoredAttack = attackAt
    crosshair.style.setProperty('--arena-impact-x', (point.x+1)*50+'%')
    crosshair.style.setProperty('--arena-impact-y', (1-point.y)*50+'%')
    crosshair.dataset.arenaImpact = ''
  }
  function clearDamage() {
    clearTimeout(hitTimer)
    hitTimer = undefined
    if (shieldTimer === undefined) clearAnchor()
    damageTarget = null
    crosshair.classList.toggle('hit',false)
    crosshair.classList.toggle('operator-hit',false)
  }
  function clearShield() {
    clearTimeout(shieldTimer)
    shieldTimer = undefined
    if (hitTimer === undefined) clearAnchor()
    shieldTarget = null
    if (!shield.hidden) shield.hidden = true
    delete shield.dataset.target
  }
  function clearGroup() {
    clearDamage()
    clearShield()
    damageSeen = shieldSeen = false
  }
  function start(sameSeat = false, previousState = null) {
    clearGroup()
    floor = seen = sameSeat ? seen : -1
    if (!sameSeat) { through = -Infinity; newestTick = undefined }
    attackAt = -Infinity
    witnessedAt = -Infinity
    firstHitId = undefined
    operatorOnly = false
    lastState = life = undefined
    preWelcomeState = previousState
    baseline = true
  }
  function consume(state) {
    if (state) {
      for (const e of state.events || []) seen = Math.max(seen,e.id)
      floor = seen
      through = Math.max(through,state.time)
    }
    clearGroup()
  }
  function suspend(state) {
    if (lastState === state && visible === false) return
    visible = false
    lastState = state
    operatorOnly = false
    consume(state)
  }
  // Decide the class once, on delivery. The next draw may see a retained
  // hit alongside a body which was absent when that hit first arrived.
  function receive(state, owner, ownPicture = true, now = performance.now()) {
    if (!ownPicture || baseline || match!==state.matchId || seat!==owner.id || life!==owner.deaths ||
        state.tick < newestTick || state.observerId!==owner.id || owner.hp<=0 ||
        owner.connected===false || state.phase!=='live' || state.paused || state.result) {
      witnessedAt = Math.max(witnessedAt, state.time)
      firstHitId = undefined
      operatorOnly = false
      return
    }
    for (const event of state.events || []) {
      if (event.actor!==owner.id || event.id<=floor || event.t<=through ||
          event.t<witnessedAt || event.t>state.time ||
          (event.type!=='shield_hit' && !(event.type==='hit' && event.amount>0))) continue
      if (event.t>witnessedAt) {
        witnessedAt=event.t
        firstHitId=event.id
        operatorDeadline=now+110-(state.time-event.t)*1000
        const body=state.players?.find(p=>p.id===event.target)
        operatorOnly=event.type==='hit' && state.time-event.t<.11 &&
          ['head','torso','limb'].includes(event.region) && body?.kind==='player' &&
          (owner.team===0 || owner.team===1) && body.team===1-owner.team &&
          body.hp>0 && body.alive!==false && Number.isFinite(body.x) &&
          Number.isFinite(body.y) && Number.isFinite(body.z)
      } else if (event.id!==firstHitId) {
        // A penetrating round or spread can reach several surfaces. The
        // shared cross remains generic; the independent shield can still show.
        operatorOnly=false
      }
    }
  }
  function present(state, owner, language, now = performance.now(), overheadImpact) {
    // The old world can still be drawn between WELCOME and the first snapshot.
    if (baseline && state === preWelcomeState) return
    if (state.observerId !== owner.id || owner.hp <= 0 || owner.connected === false ||
        state.phase !== 'live' || state.paused || state.result) {
      suspend(state)
      return
    }
    if (lastState === state && visible) {
      placeAnchor(overheadImpact)
      return
    }
    if (match !== state.matchId || seat !== owner.id) {
      start()
      match = state.matchId
      seat = owner.id
    }
    lastState = state
    visible = true
    if (baseline || life !== owner.deaths || state.tick < newestTick) {
      consume(state)
      baseline = false
      preWelcomeState = null
      life = owner.deaths
      newestTick = Math.max(newestTick ?? state.tick,state.tick)
      return
    }
    newestTick = state.tick
    const rows = state.events || []
    let newest = attackAt
    // The owner's accepted action clock also advances on a miss whose shot
    // row is absent from this delivery. Local trigger prediction cannot set it.
    if (Number.isFinite(owner.lastFired) && owner.lastFired <= state.time)
      newest = Math.max(newest,owner.lastFired)
    for (const e of rows) {
      seen = Math.max(seen,e.id)
      if (e.id > floor && e.actor === owner.id && e.t <= state.time &&
          ['shot','knife_swing','hit','shield_hit'].includes(e.type)) newest = Math.max(newest,e.t)
    }
    if (newest > attackAt) {
      clearGroup()
      attackAt = newest
    }
    if (!operatorOnly || witnessedAt!==attackAt) crosshair.classList.toggle('operator-hit',false)
    function acceptsStructure(building, blocked) {
      return building && (blocked ? building.hp > 0 && !building.shieldOpen : building.hp <= 0 || building.shieldOpen)
    }
    if (shieldTarget && !acceptsStructure(state.structures.find(b=>b.id===shieldTarget),true)) clearShield()
    if (damageTarget && !acceptsStructure(state.structures.find(b=>b.id===damageTarget),false)) clearDamage()
    const age = state.time - attackAt
    if (attackAt <= through || age < 0 || age > .8) {
      clearAnchor()
      return
    }
    for (const e of rows) {
      if (e.id <= floor || e.actor !== owner.id || e.t !== attackAt) continue
      if (e.type === 'hit' && !damageSeen && e.amount > 0) {
        const building = state.structures.find(b=>b.id===e.target)
        if (building && !acceptsStructure(building,false)) continue
        damageSeen = true
        damageTarget = building?.id
        crosshair.classList.add('hit')
        if(e.ward && !shieldSeen) {
          label.textContent=language==='es'?'Escudo · Acércate a 12 m':'Warded · Close to 12 m'
          shield.setAttribute('aria-label',label.textContent)
          shield.lang=language
          shield.hidden=false
          shieldTimer=setTimeout(clearShield,Math.max(0,800-age*1000))
        }
        if (operatorOnly && witnessedAt===e.t && firstHitId===e.id && age<.11 && now<operatorDeadline)
          crosshair.classList.add('operator-hit')
        hitTimer = setTimeout(clearDamage,110)
      } else if (e.type === 'shield_hit' && !state.duel && !shieldSeen) {
        const building = state.structures.find(b=>b.id===e.target)
        if (!acceptsStructure(building,true)) continue
        shieldSeen = true
        shieldTarget = building.id
        clearTimeout(shieldTimer)
        label.textContent = blockedImpactLabel(building,state.teamNames,language)
        shield.setAttribute('aria-label',label.textContent)
        shield.lang = language
        shield.dataset.target = building.id
        shield.hidden = false
        shieldTimer = setTimeout(clearShield,Math.max(0,800-age*1000))
      }
    }
    placeAnchor(overheadImpact)
  }
  return {start,suspend,receive,present}
}
