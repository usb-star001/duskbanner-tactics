// Headless tests for Duskbanner Tactics. Run: node tools/test.mjs
// 1) Keyboard mapping is screen-relative, derived from the render projection.
// 2) Movement respects terrain costs, blocking, and enemy pass-through rules.
// 3) Combat forecast matches applied damage; counterattacks fire in range only.
// 4) The attack that ends a map flips the screen to victory inside applyAttack
//    (the input-triggered path, not a later update loop).
// 5) Enemy phases always terminate; a scripted greedy player wins every map
//    (maps are winnable, no soft-locks: every unit can always wait).
import assert from 'node:assert';
import * as E from '../game/src/engine.js';
import { CLASSES, MAPS } from '../game/src/data.js';
import { stepForScreenDir, keyToScreenDir, tileCenter } from '../game/src/inputmap.js';

let passed = 0;
function ok(name, fn) { fn(); passed += 1; console.log('ok -', name); }

// --- 1. input mapping derived from the projection ---
ok('WASD/arrows move the cursor in the matching screen direction', () => {
  const expect = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  for (const [code, [ex, ey]] of Object.entries(expect)) {
    const dir = keyToScreenDir(code);
    const [dx, dy] = stepForScreenDir(dir);
    assert.equal(dx, ex, code + ' dx'); assert.equal(dy, ey, code + ' dy');
    // The rendered cursor must move into the key's screen quadrant.
    const from = tileCenter(5, 4), to = tileCenter(5 + dx, 4 + dy);
    if (dir === 'up') assert.ok(to.y < from.y && to.x === from.x);
    if (dir === 'down') assert.ok(to.y > from.y && to.x === from.x);
    if (dir === 'left') assert.ok(to.x < from.x && to.y === from.y);
    if (dir === 'right') assert.ok(to.x > from.x && to.y === from.y);
  }
});

// --- 2. movement rules ---
ok('movement respects terrain costs, water/rock block, enemies block passage', () => {
  const st = E.startMap(E.newCampaign(), 42);
  const knight = st.units.find((u) => u.cls === 'knight' && u.side === 'player');
  const reach = E.reachable(st, knight);
  assert.ok(reach.size > 3, 'knight has moves');
  for (const t of reach.values()) {
    assert.ok(!E.terrainAt(st, t.x, t.y).blocked, 'no blocked tile reachable');
    assert.ok(t.cost <= knight.move + 0.001, 'cost within move points');
    const occ = E.unitAt(st, t.x, t.y);
    assert.ok(!occ || occ.id === knight.id, 'cannot stop on a unit');
  }
  // Place an enemy in a corridor tile next to the knight: its tile must vanish from reach.
  const enemy = st.units.find((u) => u.side === 'enemy');
  enemy.x = knight.x + 1; enemy.y = knight.y;
  const reach2 = E.reachable(st, knight);
  assert.ok(!reach2.has(E.key(enemy.x, enemy.y)), 'enemy tile not a stop tile');
  // A unit boxed in by rock still has its own tile (wait is always legal).
  knight.x = 0; knight.y = 0;
  assert.ok(E.reachable(st, knight).has(E.key(0, 0)), 'own tile always reachable');
});

// --- 3. combat ---
ok('forecast damage equals applied damage; counter only when in range', () => {
  const st = E.startMap(E.newCampaign(), 7);
  st.rng = () => 0; // always hit
  const knight = st.units.find((u) => u.cls === 'knight' && u.side === 'player');
  const spear = st.units.find((u) => u.cls === 'spearman' && u.side === 'enemy');
  knight.x = spear.x - 1; knight.y = spear.y; knight.movedTiles = 0;
  const f = E.forecast(st, knight, spear);
  const hpBefore = spear.hp;
  E.applyAttack(st, knight, spear);
  assert.equal(hpBefore - spear.hp, f.dmg, 'applied == forecast');
  assert.ok(f.canCounter && knight.hp < knight.maxHp, 'adjacent spearman counters');
  // Archer at range 3: spearman (range 1) cannot counter.
  const st2 = E.startMap(E.newCampaign(), 7);
  st2.rng = () => 0;
  const archer = st2.units.find((u) => u.cls === 'archer' && u.side === 'player');
  const spear2 = st2.units.find((u) => u.cls === 'spearman' && u.side === 'enemy');
  archer.x = spear2.x - 3; archer.y = spear2.y;
  const f2 = E.forecast(st2, archer, spear2);
  assert.equal(f2.canCounter, false, 'no counter at range 3 vs melee');
  E.applyAttack(st2, archer, spear2);
  assert.equal(archer.hp, archer.maxHp, 'archer unhurt');
});

// --- 4. input-triggered map end ---
ok('killing the last enemy inside applyAttack sets victory immediately', () => {
  const st = E.startMap(E.newCampaign(), 3);
  st.rng = () => 0;
  const knight = st.units.find((u) => u.cls === 'knight' && u.side === 'player');
  const enemies = E.alive(st, 'enemy');
  for (const e of enemies.slice(1)) e.hp = 0;
  const last = enemies[0];
  last.hp = 1; knight.x = last.x - 1; knight.y = last.y;
  assert.equal(st.screen, 'battle');
  E.applyAttack(st, knight, last); // the same call the Attack button makes
  assert.equal(st.screen, 'victory', 'victory set in the action path');
  // Defeat path: last player unit falls to an enemy attack.
  const st2 = E.startMap(E.newCampaign(), 3);
  st2.rng = () => 0;
  const players = E.alive(st2, 'player');
  for (const p of players.slice(1)) p.hp = 0;
  const victim = players[0]; victim.hp = 1;
  const foe = E.alive(st2, 'enemy')[0];
  foe.x = victim.x + 1; foe.y = victim.y;
  E.applyAttack(st2, foe, victim);
  assert.equal(st2.screen, 'defeat', 'defeat set in the action path');
});

// --- 5. AI termination + winnability simulation ---
function greedyPlayerPhase(st) {
  for (const u of E.alive(st, 'player')) {
    if (st.screen !== 'battle') return;
    if (u.acted) continue;
    if (CLASSES[u.cls].ability === 'heal') {
      const hurt = E.alive(st, 'player').filter((a) => a.hp < a.maxHp - 4 && E.dist(u, a) <= 2).sort((a, b) => a.hp - b.hp)[0];
      if (hurt) { E.applyAttack(st, u, hurt); continue; }
    }
    const reach = E.reachable(st, u);
    let best = null;
    for (const tile of reach.values()) {
      for (const t of E.alive(st, 'enemy')) {
        const d = Math.abs(t.x - tile.x) + Math.abs(t.y - tile.y);
        const [mn, mx] = E.rangeOf(st, { ...u, x: tile.x, y: tile.y });
        if (d < mn || d > mx) continue;
        const sim = { ...u, x: tile.x, y: tile.y, movedTiles: Math.max(0, tile.path.length - 1) };
        const f = E.forecast(st, sim, t);
        const score = f.dmg * (f.hit / 100) + (f.lethal ? 50 : 0) + (t.boss ? 20 : 0) - f.counter * 0.4
          + E.terrainAt(st, tile.x, tile.y).def * 2 - t.hp * 0.2;
        if (!best || score > best.score) best = { tile, target: t, score };
      }
    }
    if (best) {
      E.moveUnit(st, u, best.tile);
      E.applyAttack(st, u, best.target);
      continue;
    }
    // Move toward the objective: banner tile on defend maps, else nearest enemy.
    let goal;
    if (st.map.objective === 'defend') goal = { x: st.map.banner[0], y: st.map.banner[1] };
    else goal = E.alive(st, 'enemy').sort((a, b) => E.dist(u, a) - E.dist(u, b))[0];
    if (!goal) { u.acted = true; continue; }
    let bt = null, bs = Infinity;
    for (const tile of reach.values()) {
      const s = Math.abs(goal.x - tile.x) + Math.abs(goal.y - tile.y);
      if (s < bs) { bs = s; bt = tile; }
    }
    if (bt) E.moveUnit(st, u, bt);
    u.acted = true; // wait — always legal, so no soft-lock
  }
}

for (let m = 0; m < MAPS.length; m++) {
  ok(`map ${m + 1} (${MAPS[m].id}) is winnable and enemy phases terminate`, () => {
    let wins = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const campaign = E.newCampaign();
      campaign.mapIndex = m;
      campaign.upgrades = m === 0 ? [] : ['vigor', 'whet'].slice(0, m);
      const st = E.startMap(campaign, seed * 131 + m);
      let guard = 0;
      while (st.screen === 'battle' && guard++ < 60) {
        greedyPlayerPhase(st);
        if (st.screen !== 'battle') break;
        E.endPlayerPhase(st);
        if (st.screen !== 'battle') break;
        E.runEnemyPhase(st); // must return; a hang fails the whole run
      }
      assert.ok(guard < 60, 'game ended within 60 rounds (no stall)');
      if (st.screen === 'victory') wins += 1;
    }
    console.log(`   map ${m + 1}: greedy player won ${wins}/12 seeds`);
    assert.ok(wins >= 8, `map ${m + 1} winnable by a simple greedy player (${wins}/12)`);
  });
}

ok('threat overlay and turn order cover every living unit', () => {
  const st = E.startMap(E.newCampaign(), 5);
  const threat = E.threatTiles(st);
  assert.ok(threat.size > 0, 'threat tiles exist');
  assert.equal(E.turnOrder(st).length, E.alive(st).length, 'turn order lists all units');
});

console.log(`\n${passed} tests passed.`);
