// ui.js retains the team, role, invitation, saved seat and deployment actions.
export function deploymentScreen(roles, modes, icon) {
  const roster = Object.keys(roles).map(role => `
    <button type="button" data-quick-role="${role}" aria-pressed="false" title="Select ${role}">
      ${icon(role)}<span>${role}</span>
    </button>`).join('')
  const choices = ['practice', 'private', 'unranked'].map(id => `
    <button type="button" data-mode="${id}" aria-pressed="false">${icon(modes[id].icon)}
      <span>${modes[id].name}</span><i class="mode-check" hidden>${icon('check')}</i>
    </button>`).join('')
  return `<section id="lobby" class="lobby deployment" aria-label="Operations lobby">
    <span class="deployment-photo" aria-hidden="true"><span class="deployment-frame"></span></span>
    <main class="deployment-main">
      <div class="game-title"><img src="/assets/siege-mark.svg" alt=""><span>5v5 · First-person siege</span></div>
      <h1>Ancient <span>Siege</span></h1>
      <div class="deployment-actions">
        <button class="primary" id="deploy" data-press="deploy"><span></span>${icon('enter')}</button>
        <details class="match-options" id="match-options"><summary>Match options</summary><div class="mode-list">${choices}</div></details>
      </div>
      <div class="room-actions"><input id="room-code" class="roomcode" aria-label="Private room code" maxlength="32" placeholder="Room code" hidden>
        <button id="observe-button" data-press="observe" hidden>Observe</button>
        <button id="resume-previous" data-press="resume-previous" hidden></button>
        <button id="cancel-join" data-press="cancel-join" hidden>Cancel deployment</button></div>
      <p id="mode-copy"></p><small id="asset-status" hidden></small><div id="capability" class="capability-note" hidden></div>
    </main>
    <section class="deployment-roster" aria-label="Squad roles">
      <button id="selected-op" class="operator-summary" data-panel="operators"></button>
      <div class="roster-lineup">${roster}</div>
    </section>
    <footer class="deployment-foot">
      <button data-panel="settings">${icon('settings')}Settings</button>
      <button data-panel="help">${icon('book')}Field manual</button>
      <button id="host-info" data-panel="connection">Measuring connection…</button>
      <span id="build-info"></span>
    </footer>
  </section>`
}
