// Duskbanner Tactics — data tables: terrain, classes, maps. One engine reads these.

// Terrain: move cost to enter, defense bonus for a unit standing on it, blocks movement.
// Ranged units on a hill gain +1 max range (handled in engine.rangeOf).
export const TERRAIN = {
  '.': { name: 'Plain',  cost: 1, def: 0, color: '#22303C' },
  'r': { name: 'Road',   cost: 1, def: 0, color: '#C9B98A', swift: true },
  'f': { name: 'Forest', cost: 2, def: 2, color: '#2F6B3A' },
  'h': { name: 'Hill',   cost: 2, def: 1, color: '#8A7A52' },
  'w': { name: 'Water',  cost: 99, def: 0, color: '#1D6F9E', blocked: true },
  '#': { name: 'Rock',   cost: 99, def: 0, color: '#5B6672', blocked: true },
};

// Classes: exact stats. range = [min, max] Manhattan distance for attacks.
// ability: one of heal, volley, shield, charge, blast, flank, none.
export const CLASSES = {
  knight:  { name: 'Knight',  letter: 'K', hp: 30, move: 4, range: [1, 1], dmg: 9,  def: 4, spd: 5, ability: 'shield',
             blurb: 'Armored front line. Shield: an adjacent ally takes 3 less damage.' },
  spearman:{ name: 'Spearman',letter: 'S', hp: 24, move: 4, range: [1, 1], dmg: 8,  def: 3, spd: 6, ability: 'none',
             blurb: 'Steady spear. +3 damage against Riders.' },
  rider:   { name: 'Rider',   letter: 'R', hp: 24, move: 7, range: [1, 1], dmg: 8,  def: 2, spd: 9, ability: 'charge',
             blurb: 'Fast cavalry. Charge: +4 damage after moving 3 or more tiles.' },
  rogue:   { name: 'Rogue',   letter: 'G', hp: 20, move: 6, range: [1, 1], dmg: 7,  def: 1, spd: 11, ability: 'flank',
             blurb: 'Quick striker. Flank: +4 damage when an ally stands beside the target.' },
  archer:  { name: 'Archer',  letter: 'A', hp: 18, move: 4, range: [2, 3], dmg: 8,  def: 1, spd: 7, ability: 'volley',
             blurb: 'Longbow. Volley: +2 damage when attacking from a hill or forest.' },
  mage:    { name: 'Mage',    letter: 'M', hp: 16, move: 4, range: [1, 2], dmg: 10, def: 0, spd: 6, ability: 'blast',
             blurb: 'Ember mage. Blast: the target\'s neighbours take 3 damage too.' },
  cleric:  { name: 'Cleric',  letter: 'C', hp: 18, move: 4, range: [1, 1], dmg: 4,  def: 1, spd: 6, ability: 'heal',
             blurb: 'Field healer. Heal: restore 10 HP to an ally within range 2 instead of attacking.' },
  warden:  { name: 'Warden',  letter: 'W', hp: 34, move: 3, range: [1, 1], dmg: 7,  def: 5, spd: 3, ability: 'shield',
             blurb: 'Tower shield. Shield: an adjacent ally takes 3 less damage. Slow, very tough.' },
};

export const ABILITIES = {
  heal:   'Heal 10 HP (ally, range 2)',
  volley: 'Volley +2 from hill/forest',
  shield: 'Shield: adjacent ally -3 damage taken',
  charge: 'Charge +4 after moving 3+ tiles',
  blast:  'Blast: neighbours of target take 3',
  flank:  'Flank +4 with ally beside target',
  none:   'Spear: +3 vs Riders',
};

// Maps are 12 wide, 9 tall. Legend chars are TERRAIN keys.
// spawns: [classKey, x, y]. objective: rout | defend (hold tile N rounds) | boss.
export const MAPS = [
  {
    id: 'ford', name: 'Map 1 — Ember Ford', objective: 'rout',
    intro: 'Raiders hold the far bank of the Ember Ford. Rout every enemy unit.',
    rows: [
      '....ff....f.',
      '..f....hh...',
      '....rr..f...',
      '.f..rr.ww...',
      '....rr.ww.#.',
      '..h.rr....f.',
      '....rr..hh..',
      '.f..rr......',
      '....ff...f..',
    ],
    player: [['knight',1,7],['spearman',2,8],['archer',1,8],['cleric',0,7],['rider',2,6],['rogue',0,8],['spearman',3,7]],
    enemy:  [['spearman',9,1],['archer',10,2],['knight',8,3],['rogue',10,5],['spearman',9,6],['mage',11,3]],
    enemyAI: ['chase','chase','chase','chase','chase','chase'],
  },
  {
    id: 'banner', name: 'Map 2 — The Banner Stones', objective: 'defend', defendRounds: 6, banner: [5,4],
    intro: 'Plant the banner on the gold stone and hold it for 6 rounds. A unit must end your phase on the stone; if no unit holds it at phase end, the count resets.',
    rows: [
      'f...#....f..',
      '...ff..hh...',
      '..f....f....',
      '.#..rr......',
      '....rr..#...',
      '....rr....f.',
      '..h.rr..ff..',
      '....rr......',
      '.f..rr...#..',
    ],
    player: [['knight',1,4],['warden',2,3],['archer',1,5],['mage',0,4],['cleric',1,3],['rider',2,5],['rogue',0,5]],
    enemy:  [['rider',11,1],['rider',11,7],['spearman',10,4],['archer',11,4],['rogue',10,2],['mage',11,6],['knight',10,6]],
    enemyAI: ['chase','chase','chase','chase','chase','chase','chase'],
  },
  {
    id: 'keep', name: 'Map 3 — Cinderkeep Gate', objective: 'boss',
    intro: 'The Cinderlord holds the gate. Defeat the boss (the Warden marked BOSS). His guards will not leave his side.',
    rows: [
      '....##..#...',
      '.f..##......',
      '....##..hh..',
      '..f....f....',
      '....rr......',
      '....rr..##..',
      '.h..rr..##..',
      '....rr......',
      '..f.rr...f..',
    ],
    player: [['knight',1,4],['warden',1,3],['archer',0,4],['mage',1,5],['cleric',0,3],['rider',2,4],['rogue',0,5],['spearman',1,6]],
    enemy:  [['warden',10,4],['knight',9,3],['knight',9,5],['archer',11,2],['mage',11,6],['spearman',8,4],['rogue',10,1]],
    enemyAI: ['guard','guard','guard','guard','guard','chase','chase'],
    bossIndex: 0, bossBonus: { hp: 22, dmg: 4 },
  },
];

export const UPGRADES = [
  { id: 'vigor', name: 'Vigor', text: 'Every surviving unit gains +3 max HP and heals 3.' },
  { id: 'whet',  name: 'Whetstones', text: 'Every unit gains +1 damage for the rest of the campaign.' },
  { id: 'boots', name: 'Trail Boots', text: 'Every unit gains +1 movement for the rest of the campaign.' },
];
