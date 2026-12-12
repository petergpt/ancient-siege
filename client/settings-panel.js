const groups = [
  ['controls', 'Controls', 'Controles'],
  ['display', 'Display', 'Pantalla'],
  ['audio', 'Audio', 'Audio'],
  ['access', 'Accessibility', 'Accesibilidad'],
]

const percentages = new Set(['volume', 'teamVolume', 'hudScale', 'bob', 'shake', 'captionScale', 'damageVignette'])

export function settingValue(key, value, lang) {
  const number = Number(value)
  if (percentages.has(key)) return Math.round(number * 100) + '%'
  if (key === 'fov') return number + '°'
  if (key === 'viewmodelOffset') return number + ' mm'
  return number.toLocaleString(lang, {maximumFractionDigits: 2}) + '×'
}

export function adjacentSettingsGroup(current, key) {
  const i = groups.findIndex(([name]) => name === current)
  if (i < 0) return null
  if (key === 'Home') return groups[0][0]
  if (key === 'End') return groups.at(-1)[0]
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return null
  return groups[(i + (['ArrowRight','ArrowDown'].includes(key) ? 1 : -1) + groups.length) % groups.length][0]
}

export function settingsPanel(settings, selected, cameraChoice, bindingsButton) {
  const es = settings.subtitleLanguage === 'es'
  const lang = es ? 'es' : 'en'
  const tr = (en, spanish) => es ? spanish : en
  const section=(en,spanish,...rows)=>'<section class="pref-section"><h3>'+tr(en,spanish)+'</h3>'+rows.join('')+'</section>'
  function row(label, control) {
    return '<label class="setting-row"><span>' + label + '</span>' + control + '</label>'
  }
  function range(key, en, spanish, min, max, step, short) {
    const text = settingValue(key, settings[key], lang)
    const label = tr(en, spanish)
    return row(short||label, '<span class="pref-range"><input type="range" data-setting="' + key +
      '" aria-label="' + label + '" aria-valuetext="' + text + '" min="' + min + '" max="' + max +
      '" step="' + step + '" value="' + settings[key] + '"><output aria-hidden="true">' + text + '</output></span>')
  }
  function check(key, en, spanish) {
    return row(tr(en, spanish), '<input type="checkbox" data-setting="' + key + '"' + (settings[key] ? ' checked' : '') + '>')
  }
  function select(key, en, spanish, choices) {
    const options = choices.map(([value, name]) => '<option value="' + value + '"' +
      (value === settings[key] ? ' selected' : '') + '>' + name + '</option>').join('')
    return row(tr(en, spanish), '<select data-setting="' + key + '">' + options + '</select>')
  }
  const languages = [['en', 'English'], ['es', 'Español']]
  const items = {
    controls: [
      cameraChoice+
      section('Sensitivity','Sensibilidad',
        range('sensitivity', 'Horizontal sensitivity', 'Sensibilidad horizontal', .1, 3, .05,'Horizontal'),
        range('sensitivityY', 'Vertical sensitivity', 'Sensibilidad vertical', .1, 3, .05,'Vertical'),
        range('scopeMultiplier', 'Aim sensitivity', 'Sensibilidad al apuntar', .1, 2, .05,tr('While aiming','Al apuntar'))),
      bindingsButton+
      section('Hold or toggle','Mantener o alternar','<p>'+tr('Turn a setting off to toggle with one press.', 'Desactiva una opción para alternar con una pulsación.')+'</p>',
        check('holdWalk', 'Hold to walk', 'Mantener para caminar'),
        check('holdCrouch', 'Hold to crouch', 'Mantener para agacharse'),
        check('holdScope', 'Hold to aim', 'Mantener para apuntar')),
    ],
    display: [
      section('View','Vista',
        select('graphics', 'Graphics', 'Gráficos', [['competitive', tr('Competitive', 'Competitivo')], ['low', tr('Low', 'Bajo')]]),
        range('fov', 'Field of view', 'Campo de visión', 60, 100, 1),
        range('viewmodelOffset', 'Weapon offset', 'Posición del arma', -60, 60, 1))+
      section('Reticle','Mira',
        select('reticle', 'Reticle', 'Mira', [['cross', tr('Crosshair', 'Cruz')], ['dot', tr('Dot', 'Punto')]]),
        row(tr('Reticle color', 'Color de mira'), '<input type="color" data-setting="crosshair" value="' + settings.crosshair + '">'),
      ),
      section('Match interface','Interfaz de partida',
        range('hudScale', 'HUD size', 'Tamaño de la interfaz', .7, 1.5, .05),
        check('focusedHud', 'Focus HUD', 'Interfaz reducida'),
        '<p>'+tr('Focus HUD hides routine tips, portraits and the escort ring.', 'La interfaz reducida oculta avisos habituales, retratos y el anillo de escolta.')+'</p>',
        check('tooltips', 'Context hints', 'Indicaciones de juego'),
        check('rangeReadout', 'Show aim range accuracy', 'Mostrar precisión en el campo de tiro')),
    ],
    audio: [
      section('Volume','Volumen',
        range('volume', 'Master volume', 'Volumen general', 0, 1, .05),
        range('teamVolume', 'Team voice volume', 'Volumen de voz del equipo', 0, 1, .05))+
      section('Voices','Voces',
        check('voice', 'Operator and announcer voices', 'Voces de operadores y narrador'),
        select('radioLanguage', 'Voice language', 'Idioma de las voces', languages)),
      section('Playback','Reproducción',
        check('mono', 'Mono audio', 'Audio mono'),
        select('dynamicRange', 'Dynamic range', 'Rango dinámico', [['normal', tr('Standard', 'Estándar')], ['night', tr('Night', 'Nocturno')]])),
    ],
    access: [
      section('Captions','Subtítulos',
        check('captions', 'Sound captions', 'Subtítulos de sonidos'),
        range('captionScale', 'Caption size', 'Tamaño de subtítulos', .8, 1.5, .1),
        check('captionContrast', 'High contrast captions', 'Subtítulos de alto contraste'),
        '<div class="pref-example"><span>'+tr('Preview','Vista previa')+'</span><div class="pref-caption-demo"><span class="cue-caption">'+
          tr('Left · Footsteps · Near','Izquierda · Pasos · Cerca')+'</span></div></div>'),
      section('Motion','Movimiento',
        check('reducedMotion', 'Reduce motion on death', 'Reducir movimiento al caer'),
        range('bob', 'Weapon bob', 'Balanceo del arma', 0, 1, .05),
        range('shake', 'Camera shake', 'Sacudida de cámara', 0, 1, .05))+
      section('Light and contrast','Luz y contraste',
        check('flashDark', 'Dark flash effect', 'Destello oscuro'),
        range('damageVignette', 'Damage vignette', 'Intensidad del borde de daño', 0, 1, .05)),
    ],
  }
  return '<div class="preferences" lang="' + lang + '"><div class="pref-nav"><div class="pref-tabs" role="tablist" aria-label="' +
    tr('Settings', 'Ajustes') + '">' + groups.map(([name, en, spanish]) =>
      '<button type="button" role="tab" id="pref-tab-' + name + '" data-pref-tab="' + name +
      '" aria-controls="pref-page-' + name + '" aria-selected="' + (selected === name) +
      '" tabindex="' + (selected === name ? '0' : '-1') + '">' + tr(en, spanish) + '</button>').join('') +
    '</div>' + select('subtitleLanguage','Text language','Idioma del texto',languages)+'</div>' +
    groups.map(([name]) => '<section role="tabpanel" id="pref-page-' + name +
      '" aria-labelledby="pref-tab-' + name + '"' + (selected === name ? '' : ' hidden') +
      '><div class="pref-columns"><div>' + items[name].join('</div><div>') + '</div></div></section>').join('') + '</div>'
}

export function previewCaptions(root,settings) {
  const sample=root.querySelector('.pref-caption-demo')
  if(!sample)return
  sample.style.fontSize=settings.captionScale*14+'px'
  sample.classList.toggle('high-contrast',settings.captionContrast)
}
