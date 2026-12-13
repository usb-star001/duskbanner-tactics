// Duskbanner Tactics — engine: grid movement, combat, enemy AI, campaign flow.
// Pure logic, no DOM. The UI calls these functions; tests drive them headlessly.
import { TERRAIN, CLASSES, MAPS, UPGRADES } from './data.js';

export function makeRng(seed) {
  let a = seed >>> 0 || 1;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const key = (x, y) => x + ',' + y;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function newCampaign() {
  return { mapIndex: 0, upgrades: [], roster: null, wins: 0 };
}

export function startMap(campaign, seed) {
  const map = MAPS[campaign.mapIndex];
  const rng = makeRng(seed ?? (1000 + campaign.mapIndex * 77));
  const bonus = { hp: 0, dmg: 0, move: 0 };
  for (const id of campaign.upgrades) {
    if (id === 'vigor') bonus.hp += 3;
    if (id === 'whet') bonus.dmg += 1;
    if (id === 'boots') bonus.move += 1;
  }
  const mk = (cls, x, y, side, i) => {
    const c = CLASSES[cls];
    const u = {
      id: side + i, cls, side, x, y, hp: c.hp, maxHp: c.hp,
      dmg: c.dmg, move: c.move, level: 1, xp: 0,
      acted: false, moved: false, movedTiles: 0, boss: false,
      ai: side === 'enemy' ? map.enemyAI[i] : null,
    };
    if (side === 'player') { u.maxHp += bonus.hp; u.hp += bonus.hp; u.dmg += bonus.dmg; u.move += bonus.move; }
    if (campaign.roster && side === 'player') {
      const saved = campaign.roster.find((r) => r.cls === cls && !r.used);
      if (saved) { saved.used = true; u.level = saved.level; u.xp = saved.xp; u.maxHp += (saved.level - 1) * 2; u.hp = u.maxHp; u.dmg += Math.floor((saved.level - 1) / 2); }
    }
    return u;
  };
  const units = [
    ...map.player.map(([c, x, y], i) => mk(c, x, y, 'player', i)),
    ...map.enemy.map(([c, x, y], i) => mk(c, x, y, 'enemy', i)),
  ];
  if (map.objective === 'boss') {
    const boss = units.find((u) => u.side === 'enemy' && u.ai === 'guard' && u.cls === 'warden') || units.find((u) => u.side === 'enemy');
    boss.boss = true; boss.maxHp += map.bossBonus.hp; boss.hp += map.bossBonus.hp; boss.dmg += map.bossBonus.dmg;
  }
  return {
    map, campaign, units, rng,
    round: 1, phase: 'player', screen: 'battle',
    holdCount: 0, log: [], stats: { dealt: 0, taken: 0, lost: 0, kills: 0 },
    selectedId: null, cursor: { x: map.player[0][1], y: map.player[0][2] },
  };
}

export const unitAt = (st, x, y) => st.units.find((u) => u.hp > 0 && u.x === x && u.y === y);
export const alive = (st, side) => st.units.filter((u) => u.hp > 0 && (!side || u.side === side));
export const terrainAt = (st, x, y) => TERRAIN[st.map.rows[y][x]];

export function rangeOf(st, u) {
  const c = CLASSES[u.cls];
  let max = c.range[1];
  if (st.map.rows[u.y][u.x] === 'h' && c.range[1] > 1) max += 1; // hill: ranged units reach 1 farther
  return [c.range[0], max];
}

// Dijkstra over terrain costs. Enemies block passage; allies can be passed but not stopped on.
export function reachable(st, u) {
  const W = st.map.rows[0].length, H = st.map.rows.length;
  const best = new Map([[key(u.x, u.y), 0]]);
  const prev = new Map();
  const queue = [[0, u.x, u.y]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [cost, x, y] = queue.shift();
    if (cost > best.get(key(x, y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const t = terrainAt(st, nx, ny);
      if (t.blocked) continue;
      const occ = unitAt(st, nx, ny);
      if (occ && occ.side !== u.side) continue; // cannot pass through enemies
      const step = t.swift && st.map.rows[y][x] === 'r' ? 0.5 : t.cost; // roads: fast along the road
      const nc = cost + step;
      if (nc > u.move) continue;
      if (nc < (best.get(key(nx, ny)) ?? Infinity)) {
        best.set(key(nx, ny), nc); prev.set(key(nx, ny), key(x, y));
        queue.push([nc, nx, ny]);
      }
    }
  }
  const tiles = new Map();
  for (const [k, cost] of best) {
    const [x, y] = k.split(',').map(Number);
    const occ = unitAt(st, x, y);
    if (occ && occ.id !== u.id) continue; // cannot stop on any unit
    const path = [];
    let cur = k;
    while (cur) { const [px, py] = cur.split(',').map(Number); path.unshift({ x: px, y: py }); cur = prev.get(cur); }
    tiles.set(k, { x, y, cost, path });
  }
  return tiles;
}

// Tiles this unit could attack from its current position.
export function attackTiles(st, u, fromX = u.x, fromY = u.y) {
  const [mn, mx] = rangeOf(st, { ...u, x: fromX, y: fromY });
  const out = [];
  for (let y = 0; y < st.map.rows.length; y++)
    for (let x = 0; x < st.map.rows[0].length; x++) {
      const d = Math.abs(x - fromX) + Math.abs(y - fromY);
      if (d >= mn && d <= mx) out.push({ x, y });
    }
  return out;
}

// Every tile any living enemy could attack next phase (threat overlay).
export function threatTiles(st) {
  const set = new Set();
  for (const e of alive(st, 'enemy')) {
    for (const t of reachable(st, e).values())
      for (const a of attackTiles(st, e, t.x, t.y)) set.add(key(a.x, a.y));
  }
  return set;
}

function shielded(st, target) {
  return st.units.some((u) => u.hp > 0 && u.side === target.side && u.id !== target.id &&
    CLASSES[u.cls].ability === 'shield' && dist(u, target) === 1);
}

// Damage forecast: what the UI shows before the player confirms an attack.
export function forecast(st, atk, def) {
  const ac = CLASSES[atk.cls];
  let dmg = atk.dmg;
  const notes = [];
  if (ac.ability === 'charge' && atk.movedTiles >= 3) { dmg += 4; notes.push('Charge +4'); }
  if (ac.ability === 'flank' && st.units.some((u) => u.hp > 0 && u.side === atk.side && u.id !== atk.id && dist(u, def) === 1)) { dmg += 4; notes.push('Flank +4'); }
  if (ac.ability === 'volley' && ['h', 'f'].includes(st.map.rows[atk.y][atk.x])) { dmg += 2; notes.push('Volley +2'); }
  if (atk.cls === 'spearman' && def.cls === 'rider') { dmg += 3; notes.push('Spear +3 vs Rider'); }
  dmg -= CLASSES[def.cls].def + terrainAt(st, def.x, def.y).def;
  if (shielded(st, def)) { dmg -= 3; notes.push('Shield -3'); }
  dmg = Math.max(1, dmg);
  let hit = 85;
  if (st.map.rows[def.y][def.x] === 'f') hit -= 15;
  if (st.map.rows[def.y][def.x] === 'h') hit -= 10;
  const [mn, mx] = rangeOf(st, def);
  const d = dist(atk, def);
  const canCounter = def.hp > dmg && d >= mn && d <= mx;
  let counter = 0;
  if (canCounter) {
    counter = Math.max(1, def.dmg - CLASSES[atk.cls].def - terrainAt(st, atk.x, atk.y).def - (shielded(st, atk) ? 3 : 0));
  }
  return { dmg, hit, counter, canCounter, notes, lethal: dmg >= def.hp };
}

function gainXp(st, u, amount) {
  if (u.side !== 'player' || u.hp <= 0) return;
  u.xp += amount;
  while (u.xp >= 10) { u.xp -= 10; u.level += 1; u.maxHp += 2; u.hp = Math.min(u.maxHp, u.hp + 4); st.log.push(`${CLASSES[u.cls].name} reached level ${u.level}.`); }
}

// Apply an attack (or a cleric heal). Checks map end immediately, in the action path,
// so victory/defeat screens appear on the input that ends the map.
export function applyAttack(st, atk, def) {
  const events = [];
  if (CLASSES[atk.cls].ability === 'heal' && def.side === atk.side) {
    const healed = Math.min(10, def.maxHp - def.hp);
    def.hp += healed; atk.acted = true;
    events.push({ type: 'heal', unit: def, amount: healed });
    st.log.push(`${CLASSES[atk.cls].name} healed ${CLASSES[def.cls].name} for ${healed}.`);
    gainXp(st, atk, 4);
    checkEnd(st);
    return events;
  }
  const f = forecast(st, atk, def);
  atk.acted = true;
  if (st.rng() * 100 < f.hit) {
    def.hp -= f.dmg;
    events.push({ type: 'hit', unit: def, amount: f.dmg, by: atk });
    if (atk.side === 'player') st.stats.dealt += f.dmg; else st.stats.taken += f.dmg;
    st.log.push(`${CLASSES[atk.cls].name} hit ${CLASSES[def.cls].name} for ${f.dmg}.`);
    if (CLASSES[atk.cls].ability === 'blast') {
      for (const n of st.units.filter((u) => u.hp > 0 && u.side !== atk.side && dist(u, def) === 1)) {
        n.hp -= 3; events.push({ type: 'blast', unit: n, amount: 3, by: atk });
        st.log.push(`Blast caught ${CLASSES[n.cls].name} for 3.`);
      }
    }
    if (def.hp <= 0) { events.push({ type: 'death', unit: def }); gainXp(st, atk, 6); }
    else gainXp(st, atk, 3);
  } else {
    events.push({ type: 'miss', unit: def, by: atk });
    st.log.push(`${CLASSES[atk.cls].name} missed ${CLASSES[def.cls].name}.`);
    gainXp(st, atk, 1);
  }
  if (def.hp > 0 && f.canCounter) {
    atk.hp -= f.counter;
    events.push({ type: 'counter', unit: atk, amount: f.counter, by: def });
    st.log.push(`${CLASSES[def.cls].name} countered for ${f.counter}.`);
    if (atk.hp <= 0) events.push({ type: 'death', unit: atk });
  }
  for (const u of st.units) if (u.hp <= 0 && !u.countedDead) { u.countedDead = true; if (u.side === 'player') st.stats.lost += 1; else st.stats.kills += 1; }
  checkEnd(st);
  return events;
}

export function moveUnit(st, u, tile) {
  u.x = tile.x; u.y = tile.y; u.moved = true;
  u.movedTiles = Math.max(0, tile.path.length - 1);
  return tile.path;
}

export function checkEnd(st) {
  if (st.screen !== 'battle') return st.screen;
  const players = alive(st, 'player'), enemies = alive(st, 'enemy');
  if (players.length === 0) { st.screen = 'defeat'; st.log.push('Your force has fallen.'); return st.screen; }
  const obj = st.map.objective;
  if (obj === 'rout' && enemies.length === 0) { st.screen = 'victory'; }
  if (obj === 'boss' && !enemies.some((u) => u.boss)) { st.screen = 'victory'; }
  if (obj === 'defend' && st.holdCount >= st.map.defendRounds) { st.screen = 'victory'; }
  if (st.screen === 'victory') {
    st.campaign.wins += 1;
    st.campaign.roster = players.map((u) => ({ cls: u.cls, level: u.level, xp: u.xp, used: false }));
    st.log.push('Victory.');
  }
  return st.screen;
}

export function endPlayerPhase(st) {
  if (st.screen !== 'battle') return;
  if (st.map.objective === 'defend') {
    const [bx, by] = st.map.banner;
    const holder = alive(st, 'player').find((u) => u.x === bx && u.y === by);
    st.holdCount = holder ? st.holdCount + 1 : 0;
    st.log.push(holder ? `Banner held: ${st.holdCount}/${st.map.defendRounds} rounds.` : 'No unit on the banner stone — the count resets.');
    if (checkEnd(st) !== 'battle') return;
  }
  st.phase = 'enemy';
  for (const u of st.units) { u.acted = false; u.moved = false; u.movedTiles = 0; }
}

// One enemy unit's turn. Returns events. Always terminates: the unit acts at most once.
export function enemyAct(st, e) {
  const events = [];
  if (e.hp <= 0 || st.screen !== 'battle') return events;
  const targets = alive(st, 'player');
  if (!targets.length) { checkEnd(st); return events; }
  // Clerics heal the most hurt ally in reach.
  if (CLASSES[e.cls].ability === 'heal') {
    const hurt = alive(st, 'enemy').filter((u) => u.hp < u.maxHp && dist(e, u) <= 2).sort((a, b) => a.hp - b.hp)[0];
    if (hurt) return applyAttack(st, e, hurt);
  }
  const reach = reachable(st, e);
  let bestPlan = null;
  for (const tile of reach.values()) {
    for (const t of targets) {
      const d = Math.abs(t.x - tile.x) + Math.abs(t.y - tile.y);
      const [mn, mx] = rangeOf(st, { ...e, x: tile.x, y: tile.y });
      if (d < mn || d > mx) continue;
      const sim = { ...e, x: tile.x, y: tile.y, movedTiles: Math.max(0, tile.path.length - 1) };
      const f = forecast(st, sim, t);
      const score = f.dmg * (f.hit / 100) + (f.lethal ? 40 : 0) - t.hp * 0.3 - f.counter * 0.5;
      if (!bestPlan || score > bestPlan.score) bestPlan = { tile, target: t, score };
    }
  }
  const guardHome = e.ai === 'guard';
  const nearest = targets.slice().sort((a, b) => dist(e, a) - dist(e, b))[0];
  const guardLeash = guardHome && dist(e, nearest) > 4;
  if (bestPlan && !guardLeash) {
    moveUnit(st, e, bestPlan.tile);
    events.push({ type: 'move', unit: e, path: bestPlan.tile.path });
    events.push(...applyAttack(st, e, bestPlan.target));
    return events;
  }
  if (!guardHome) {
    // Chase: move to the reachable tile closest to the weakest reachable target.
    const goal = targets.slice().sort((a, b) => a.hp - b.hp || dist(e, a) - dist(e, b))[0];
    let bestTile = null, bestScore = Infinity;
    for (const tile of reach.values()) {
      const score = Math.abs(goal.x - tile.x) + Math.abs(goal.y - tile.y) + tile.cost * 0.01;
      if (score < bestScore) { bestScore = score; bestTile = tile; }
    }
    if (bestTile && (bestTile.x !== e.x || bestTile.y !== e.y)) {
      moveUnit(st, e, bestTile);
      events.push({ type: 'move', unit: e, path: bestTile.path });
    }
  }
  e.acted = true;
  return events;
}

export function runEnemyPhase(st) {
  const all = [];
  const order = alive(st, 'enemy').sort((a, b) => CLASSES[b.cls].spd - CLASSES[a.cls].spd);
  for (const e of order) {
    if (st.screen !== 'battle') break;
    all.push(...enemyAct(st, e));
  }
  if (st.screen === 'battle') {
    st.round += 1;
    st.phase = 'player';
    for (const u of st.units) { u.acted = false; u.moved = false; u.movedTiles = 0; }
    st.selectedId = null;
    st.log.push(`Round ${st.round} — your phase.`);
  }
  return all;
}

// Turn-order strip: player units by speed, then enemies by speed.
export function turnOrder(st) {
  const bySpd = (a, b) => CLASSES[b.cls].spd - CLASSES[a.cls].spd;
  return [...alive(st, 'player').sort(bySpd), ...alive(st, 'enemy').sort(bySpd)];
}

export function applyUpgrade(st, upgradeId) {
  st.campaign.upgrades.push(upgradeId);
  st.campaign.mapIndex += 1;
  return UPGRADES.find((u) => u.id === upgradeId);
}

export function objectiveText(st) {
  const m = st.map;
  if (m.objective === 'rout') return `Rout all enemies (${alive(st, 'enemy').length} left)`;
  if (m.objective === 'boss') return 'Defeat the Cinderlord (BOSS)';
  return `Hold the banner stone: ${st.holdCount}/${m.defendRounds} rounds`;
}
