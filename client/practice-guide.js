// Practice uses the same combat rules as a match, but each drill has its own
// way to finish. Keep unavailable equipment, lane orders and win rules out.
export function practiceGuide(mode, touch, t, key, crest, icon){
  if(!['duel','range','tour','training'].includes(mode))return null
  const duel=mode==='duel',range=mode==='range',tour=mode==='tour'
  const map=touch?t('Tap the minimap','Toca el minimapa'):t('Press ','Pulsa ')+key('map')
  const use=touch?t('Use','Usar'):key('interact')
  let label,goal,hint,rows
  if(duel){
    label=t('River Duel','Duelo del río')
    goal=t('First to 3 kills','Gana con 3 bajas')
    hint=t('90 seconds · One rival','90 segundos · Un rival')
    rows=[
      [t('Watch the countdown','Mira la cuenta atrás'),t('Line up a shot while you wait. Press fire when the count clears. If you held it early, release and press again.',
        'Apunta durante la cuenta atrás. Dispara cuando desaparezca. Si te adelantas, suelta y vuelve a pulsar.')],
      [t('Switch banks','Cambia de orilla'),t('Both players start each round with the same gun and full health. The crossing gets longer or shorter as the weapons change.',
        'Cada ronda empieza con la misma arma para ambos y toda la vida. La distancia cambia según el arma.')],
      [t('Win the crossing','Gana el duelo'),t('Each kill wins one point. If time runs out, the higher score wins. Check your hits by weapon after the match.',
        'Cada baja vale un punto. Si se agota el tiempo, gana quien tenga más puntos. Al final verás los aciertos por arma.')],
    ]
  }else if(range){
    label=t('Aim range','Campo de tiro')
    goal=t('Group your shots','Agrupa los disparos')
    hint=t('Three targets · Unlimited practice','Tres objetivos · Práctica libre')
    rows=[
      [t('Pick one target','Elige un blanco'),t('Fire three rounds at the center target. Let your sights settle and repeat. Fallen targets return automatically.',
        'Dispara tres veces al blanco central. Espera a que se estabilice la mira y repite. Los blancos abatidos vuelven solos.')],
      [t('Compare your bursts','Compara tus ráfagas'),t('Watch the hit count. Try the same shot while moving, then stop before firing.',
        'Observa el contador. Prueba el mismo disparo en movimiento y luego frena antes de disparar.')],
      [t('Try another gun','Prueba otra arma'),touch?t('Tap Shop to swap weapons. Pause and leave when you finish.', 'Toca Tienda para cambiar de arma. Pon en pausa y sal cuando termines.'):
        t('Use '+key('buy')+' to change weapons. Press '+key('pause')+' to leave the range.', 'Usa '+key('buy')+' para cambiar de arma. Pulsa '+key('pause')+' para salir.')],
    ]
  }else if(tour){
    label=t('Map tour','Recorrido del mapa')
    goal=t('Visit six landmarks','Visita seis lugares')
    hint=t('Start in the courtyard.','Empieza en el patio.')
    rows=[
      [t('Find the next marker','Busca el marcador'),t('Walk into the first marker, then follow the route past the Mid tower.', 'Camina al primer marcador y sigue la ruta hasta la torre central.')],
      [t('Trace the route','Consulta la ruta'),t(map+' to see the route around the river and through the trees.',map+' para ver la ruta por el río y el bosque.')],
      [t('Cross the river','Cruza el río'),t('Pass the upper rune, pit and north gate. Reach the opposing Ancient to finish.', 'Pasa por la runa superior, el foso y la puerta norte. Llega al Ancestro rival para terminar.')],
    ]
  }else{
    label=t('Lane drill','Práctica de carril')
    goal=t('Escort the wave','Escolta la oleada')
    hint=t('Six steps · Classic siege rules','Seis pasos · Reglas del asedio clásico')
    rows=[
      [t('Cross Mid','Cruza el centro'),t('Stop at the marker and hit the operator. Follow your troops until the tower shield drops.', 'Detente en el marcador y acierta al rival. Sigue a tus tropas hasta que caiga el escudo de la torre.')],
      [t('Arm and disarm','Coloca y desactiva'),t('Hold '+use+' at the enemy socket for 4 s. At home, hold for 5 s to defuse.', 'Mantén '+use+' en el punto rival durante 4 s. En tu base, mantén durante 5 s para desactivar.')],
      [t('Choose a route','Elige una ruta'),t(map+' to see the final choice. Walk to the pit or defend your tower.',map+' para ver la decisión final. Ve al foso o defiende tu torre.')],
    ]
  }
  const controls=touch?touchGuide(t):[
    [t('Move and look','Muévete y mira'),t('Move with '+['forward','left','back','right'].map(k=>key(k)).join(' ')+'. Turn with the mouse.',
      'Muévete con '+['forward','left','back','right'].map(k=>key(k)).join(' ')+'. Gira con el ratón.')],
    ...(!tour?[
      [t('Stop, then fire','Frena y dispara'),t('Aim with '+key('scope',true)+'. Fire with '+key('fire',true)+'. Use short bursts to keep the sights steady.',
        'Apunta con '+key('scope',true)+'. Dispara con '+key('fire',true)+'. Usa ráfagas cortas para estabilizar la mira.')],
      [t('Reload behind cover','Recarga a cubierto'),t('Reload with '+key('reload')+'. Choose a sidearm with '+key('sidearm')+' if your magazine runs dry.',
        'Recarga con '+key('reload')+'. Usa '+key('sidearm')+' para sacar la secundaria si se agota el cargador.')],
    ]:[]),
    [t('Change your view','Cambia la vista'),t('Use '+key('camera')+' to switch between first person and overhead.', 'Usa '+key('camera')+' para alternar entre primera persona y vista elevada.')],
  ]
  return [
    ['objective',t('Objective','Objetivo'),tour?'map':'flag',label,goal,crest(icon(tour?'compass':'cross')),hint,rows],
    ['movement',t('Controls','Controles'),'compass',label,touch?t('Touch controls','Control táctil'):t('Move and aim','Muévete y apunta'),crest(icon('compass')),hint,controls],
  ]
}

export function touchGuide(t){
  return [
    [t('Move with your left thumb','Muévete con el pulgar izquierdo'),t('Drag the stick to walk or strafe. Release it before firing for a steadier shot.', 'Arrastra la palanca para moverte. Suéltala antes de disparar para mejorar la precisión.')],
    [t('First person','Primera persona'),t('Swipe the field to look. Hold the gold trigger and drag to track a target. Lift to stop firing.', 'Desliza para mirar. Mantén el gatillo dorado y arrastra para seguir al rival. Suelta para dejar de disparar.')],
    [t('Overhead','Vista elevada'),t('Tap the field to shoot. Hold and drag to follow a target. Tap Walk, then a destination to move there.', 'Toca el campo para disparar. Mantén y arrastra para seguir al rival. Toca Caminar y elige un destino.')],
    [t('Two fingers','Dos dedos'),t('Drag to pan the overhead view. Pinch to zoom. Tap with two fingers to reset the view.', 'Arrastra para mover la vista elevada. Pellizca para ampliar. Toca con dos dedos para restablecer la vista.')],
    [t('Weapons','Armas'),t('Tap a weapon to equip it. The lens aims down sights. The circular arrow reloads.', 'Toca un arma para equiparla. La lupa sirve para apuntar y la flecha circular para recargar.')],
  ]
}
