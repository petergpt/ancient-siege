// Variant is pinned by the room and stored in the replay options.
export const loadoutEnabled = game => game.options?.variant === 'loadout' &&
  ['practice','private','unranked'].includes(game.options.mode);

export const paidSupply = item => item === 'medpack' || item === 'armor';
