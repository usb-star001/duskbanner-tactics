// Duskbanner Tactics — UI, input, screens, campaign flow.
// Player flow: select a unit -> move (undo allowed) -> attack with forecast, heal, or wait.
// Every map-ending action checks the end state inside the action itself (see engine.checkEnd).
import { CLASSES, TERRAIN, MAPS, UPGRADES, ABILITIES } from './data.js';
import * as E from './engine.js';
import { drawBoard, boardSize, COLORS } from './render.js';
import { screenToTile, tileCenter, keyToScreenDir, stepForScreenDir } from './inputmap.js';
import { sfx, startMusic, setMuted, isMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board'), ctx = canvas.getContext('2d');
const SAVE_KEY = 'duskbanner-save-v1';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let campaign = E.newCampaign();
let st = null;
let mode = 'title'; // title | intro | battle | help | pause | results | upgrade | campaignEnd
let sel = null; // selected unit
let moveTiles = null, atkTiles = null, pendingTarget = null;
let preMove = null; // {x,y,movedTiles} for undo
let showThreat = false, threatSet = null;
let floaters = [];
let enemyQueue = [], enemyTimer = 0;
let hover = null;
let audioStarted = false;

function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ campaign, screen: st ? st.screen : null })); } catch {}
}
function loadSave() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); return s && s.campaign ? s.campaign : null; } catch { return null; }
}

function startCampaign(fresh) {
  campaign = fresh ? E.newCampaign() : (loadSave() || E.newCampaign());
  beginMap();
}
function beginMap() {
  st = E.startMap(campaign);
  sel = null; moveTiles = null; atkTiles = null; pendingTarget = null; preMove = null;
  floaters = []; enemyQueue = [];
  const size = boardSize(st.map);
  canvas.width = size.w; canvas.height = size.h;
  mode = 'intro';
  render();
}

function ensureAudio() {
  if (!audioStarted) { audioStarted = true; startMusic(); }
}

// ---------- selection & actions ----------
function selectUnit(u) {
  sel = u; pendingTarget = null; preMove = null;
  moveTiles = u && !u.moved && !u.acted ? E.reachable(st, u) : null;
  atkTiles = u && !u.acted ? E.attackTiles(st, u) : null;
  if (u) { st.cursor = { x: u.x, y: u.y }; sfx.select(); }
  render();
}
function clearSelection() { sel = null; moveTiles = null; atkTiles = null; pendingTarget = null; preMove = null; }

function targetsFrom(u, x, y) {
  const tiles = E.attackTiles(st, u, x, y);
  const out = [];
  for (const t of tiles) {
    const occ = E.unitAt(st, t.x, t.y);
    if (!occ) continue;
    if (occ.side !== u.side) out.push(occ);
    else if (CLASSES[u.cls].ability === 'heal' && occ.hp < occ.maxHp && E.dist({ x, y }, occ) <= 2) out.push(occ);
  }
  return out;
}

function doMove(u, tile) {
  preMove = { x: u.x, y: u.y };
  E.moveUnit(st, u, tile);
  sfx.move();
  moveTiles = null;
  atkTiles = E.attackTiles(st, u);
  render();
}
function undoMove() {
  if (!sel || !preMove || sel.acted) return;
  sel.x = preMove.x; sel.y = preMove.y; sel.moved = false; sel.movedTiles = 0;
  preMove = null; pendingTarget = null;
  moveTiles = E.reachable(st, sel); atkTiles = E.attackTiles(st, sel);
  sfx.select(); render();
}

function addFloaters(events) {
  for (const ev of events) {
    if (!ev.unit) continue;
    const c = tileCenter(ev.unit.x, ev.unit.y);
    if (ev.type === 'hit' || ev.type === 'blast') floaters.push({ text: '-' + ev.amount, x: c.x, y: c.y - 30, color: '#FCA5A5', age: 0 });
    if (ev.type === 'counter') floaters.push({ text: '-' + ev.amount, x: c.x, y: c.y - 30, color: '#FDBA74', age: 0 });
    if (ev.type === 'heal') floaters.push({ text: '+' + ev.amount, x: c.x, y: c.y - 30, color: '#86EFAC', age: 0 });
    if (ev.type === 'miss') floaters.push({ text: 'MISS', x: c.x, y: c.y - 30, color: '#E5E7EB', age: 0 });
    if (ev.type === 'death') floaters.push({ text: 'DOWN', x: c.x, y: c.y - 30, color: '#F87171', age: 0 });
  }
}
function playEventSounds(events) {
  for (const ev of events) {
    if (ev.type === 'hit' || ev.type === 'counter' || ev.type === 'blast') sfx.hit();
    if (ev.type === 'miss') sfx.miss();
    if (ev.type === 'heal') sfx.heal();
    if (ev.type === 'death') sfx.death();
    if (ev.type === 'move') sfx.move();
  }
}

function confirmAttack() {
  if (!sel || !pendingTarget) return;
  const events = E.applyAttack(st, sel, pendingTarget);
  addFloaters(events); playEventSounds(events);
  pendingTarget = null; preMove = null;
  const ended = st.screen !== 'battle';
  clearSelection();
  if (ended) { onMapEnd(); return; }
  maybeAutoEnd();
  render();
}

function waitUnit() {
  if (!sel) return;
  sel.acted = true; preMove = null; pendingTarget = null;
  clearSelection();
  maybeAutoEnd();
  render();
}

function maybeAutoEnd() {
  if (st.screen === 'battle' && E.alive(st, 'player').every((u) => u.acted)) endPhase();
}

function endPhase() {
  if (!st || st.screen !== 'battle' || st.phase !== 'player') return;
  clearSelection();
  E.endPlayerPhase(st);
  if (st.screen !== 'battle') { onMapEnd(); return; }
  sfx.phase();
  enemyQueue = E.alive(st, 'enemy').sort((a, b) => CLASSES[b.cls].spd - CLASSES[a.cls].spd);
  enemyTimer = 0;
  render();
}

function stepEnemyPhase() {
  if (!enemyQueue.length) {
    if (st.screen === 'battle') {
      st.round += 1; st.phase = 'player';
      for (const u of st.units) { u.acted = false; u.moved = false; u.movedTiles = 0; }
      st.log.push(`Round ${st.round} — your phase.`);
      sfx.phase();
    }
    render(); return;
  }
  const e = enemyQueue.shift();
  const events = E.enemyAct(st, e);
  addFloaters(events); playEventSounds(events);
  if (st.screen !== 'battle') { enemyQueue = []; onMapEnd(); return; }
  render();
}

function onMapEnd() {
  if (st.screen === 'victory') sfx.victory(); else sfx.defeat();
  save();
  mode = 'results';
  render();
}

// ---------- input ----------
function tileAction(x, y) {
  if (mode !== 'battle' || !st || st.phase !== 'player' || st.screen !== 'battle') return;
  ensureAudio();
  st.cursor = { x, y };
  const occ = E.unitAt(st, x, y);
  if (pendingTarget) {
    if (occ && occ.id === pendingTarget.id) { confirmAttack(); return; }
    pendingTarget = null;
  }
  if (sel) {
    // attack / heal target?
    if (!sel.acted && occ && targetsFrom(sel, sel.x, sel.y).some((t) => t.id === occ.id)) {
      pendingTarget = occ; sfx.select(); render(); return;
    }
    // move?
    if (moveTiles && moveTiles.has(E.key(x, y)) && !(x === sel.x && y === sel.y)) {
      doMove(sel, moveTiles.get(E.key(x, y))); return;
    }
    if (occ && occ.side === 'player' && !occ.acted) { selectUnit(occ); return; }
    if (x === sel.x && y === sel.y) { render(); return; }
    clearSelection(); render(); return;
  }
  if (occ && occ.side === 'player' && !occ.acted) selectUnit(occ);
  else render();
}

canvas.addEventListener('pointermove', (ev) => {
  const r = canvas.getBoundingClientRect();
  const t = screenToTile((ev.clientX - r.left) * (canvas.width / r.width), (ev.clientY - r.top) * (canvas.height / r.height));
  hover = t;
});
canvas.addEventListener('pointerdown', (ev) => {
  const r = canvas.getBoundingClientRect();
  const t = screenToTile((ev.clientX - r.left) * (canvas.width / r.width), (ev.clientY - r.top) * (canvas.height / r.height));
  if (st && t.x >= 0 && t.y >= 0 && t.x < st.map.rows[0].length && t.y < st.map.rows.length) tileAction(t.x, t.y);
});

window.addEventListener('keydown', (ev) => {
  if (ev.code === 'KeyM') { setMuted(!isMuted()); render(); return; }
  if (mode === 'battle' && st) {
    const dir = keyToScreenDir(ev.code);
    if (dir) {
      const [dx, dy] = stepForScreenDir(dir);
      st.cursor.x = Math.max(0, Math.min(st.map.rows[0].length - 1, st.cursor.x + dx));
      st.cursor.y = Math.max(0, Math.min(st.map.rows.length - 1, st.cursor.y + dy));
      ev.preventDefault(); render(); return;
    }
    if (ev.code === 'Enter' || ev.code === 'Space') { tileAction(st.cursor.x, st.cursor.y); ev.preventDefault(); return; }
    if (ev.code === 'Escape') {
      if (pendingTarget) pendingTarget = null;
      else if (sel) clearSelection();
      render(); return;
    }
    if (ev.code === 'KeyE') { endPhase(); return; }
    if (ev.code === 'KeyU') { undoMove(); return; }
    if (ev.code === 'KeyT') { showThreat = !showThreat; render(); return; }
    if (ev.code === 'KeyP') { mode = 'pause'; render(); return; }
  } else if (mode === 'pause' && (ev.code === 'KeyP' || ev.code === 'Escape')) { mode = 'battle'; render(); }
});

// ---------- rendering (DOM panels + canvas) ----------
function unitInfoHtml(u) {
  if (!u) return '<p class="muted">Select a teal unit to see its exact numbers.</p>';
  const c = CLASSES[u.cls];
  const t = E.terrainAt(st, u.x, u.y);
  const [mn, mx] = E.rangeOf(st, u);
  return `<div class="unit-head"><span class="chip ${u.side}">${c.letter}</span>
    <div><strong>${c.name}</strong> <span class="muted">Lv ${u.level} · ${u.side === 'player' ? 'Your force' : 'Enemy'}${u.boss ? ' · BOSS' : ''}</span></div></div>
    <table class="stats">
      <tr><td>HP</td><td><strong>${Math.max(0, u.hp)} / ${u.maxHp}</strong></td><td>Move</td><td><strong>${u.move}</strong></td></tr>
      <tr><td>Damage</td><td><strong>${u.dmg}</strong></td><td>Defense</td><td><strong>${c.def} + ${t.def} (${t.name})</strong></td></tr>
      <tr><td>Range</td><td><strong>${mn}–${mx}</strong></td><td>Speed</td><td><strong>${c.spd}</strong></td></tr>
    </table>
    <p class="ability">${ABILITIES[c.ability]}</p>
    <p class="muted small">${c.blurb}</p>
    ${u.side === 'player' ? `<p class="small">XP ${u.xp}/10 · ${u.acted ? 'Acted this round' : u.moved ? 'Moved — attack, heal or wait' : 'Ready'}</p>` : ''}`;
}

function forecastHtml() {
  if (!sel || !pendingTarget) return '';
  if (CLASSES[sel.cls].ability === 'heal' && pendingTarget.side === 'player') {
    const healed = Math.min(10, pendingTarget.maxHp - pendingTarget.hp);
    return `<div class="forecast"><h3>Heal forecast</h3>
      <p>${CLASSES[sel.cls].name} heals ${CLASSES[pendingTarget.cls].name} for <strong class="good">+${healed} HP</strong> (${pendingTarget.hp} → ${pendingTarget.hp + healed}).</p>
      <div class="btnrow"><button id="btn-attack" class="primary">Heal</button><button id="btn-cancel">Cancel</button></div></div>`;
  }
  const f = E.forecast(st, sel, pendingTarget);
  return `<div class="forecast"><h3>Damage forecast</h3>
    <table class="stats">
      <tr><td>${CLASSES[sel.cls].name} hits for</td><td><strong class="bad">${f.dmg}</strong></td></tr>
      <tr><td>Hit chance</td><td><strong>${f.hit}%</strong></td></tr>
      <tr><td>${CLASSES[pendingTarget.cls].name} HP</td><td><strong>${pendingTarget.hp} → ${Math.max(0, pendingTarget.hp - f.dmg)}</strong>${f.lethal ? ' <span class="bad">DEFEATED</span>' : ''}</td></tr>
      <tr><td>Counterattack</td><td><strong>${f.canCounter ? f.counter + ' damage' : 'none'}</strong></td></tr>
    </table>
    ${f.notes.length ? `<p class="small muted">${f.notes.join(' · ')}</p>` : ''}
    <div class="btnrow"><button id="btn-attack" class="primary">Attack</button><button id="btn-cancel">Cancel</button></div></div>`;
}

function turnOrderHtml() {
  const order = E.turnOrder(st);
  return order.map((u) => `<span class="to-chip ${u.side} ${u.acted ? 'done' : ''} ${sel && sel.id === u.id ? 'sel' : ''}" title="${CLASSES[u.cls].name} SPD ${CLASSES[u.cls].spd}">${CLASSES[u.cls].letter}<small>${Math.max(0, u.hp)}</small></span>`).join('');
}

function classTableHtml() {
  const rows = Object.values(CLASSES).map((c) => `<tr><td><span class="chip player">${c.letter}</span> ${c.name}</td><td>${c.hp}</td><td>${c.move}</td><td>${c.range[0]}–${c.range[1]}</td><td>${c.dmg}</td><td>${c.def}</td><td>${c.spd}</td><td class="small">${ABILITIES[c.ability]}</td></tr>`).join('');
  return `<table class="classtable"><tr><th>Class</th><th>HP</th><th>Move</th><th>Range</th><th>Dmg</th><th>Def</th><th>Spd</th><th>Ability</th></tr>${rows}</table>`;
}

function render() {
  const overlay = $('overlay');
  document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
  if (mode !== 'battle' && mode !== 'pause') overlay.classList.remove('hidden'); else overlay.classList.add('hidden');
  if (mode === 'title') { $('screen-title').classList.remove('hidden'); return; }
  if (!st) return;
  $('banner').textContent = `Round ${st.round} — ${st.phase === 'player' ? 'Your phase' : 'Enemy phase'}`;
  $('banner').className = st.phase === 'player' ? 'banner player-phase' : 'banner enemy-phase';
  $('objective').textContent = `${st.map.name} · Objective: ${E.objectiveText(st)}`;
  $('counts').textContent = `Your units: ${E.alive(st, 'player').length} · Enemies: ${E.alive(st, 'enemy').length}`;
  drawFrame(performance.now());
  if (mode === 'intro') {
    $('screen-intro').classList.remove('hidden');
    $('intro-title').textContent = st.map.name;
    $('intro-text').textContent = st.map.intro;
    $('intro-force').textContent = `Your force: ${E.alive(st, 'player').length} units · Enemy: ${E.alive(st, 'enemy').length} units · Objective: ${E.objectiveText(st)}`;
    return;
  }
  if (mode === 'help') { $('screen-help').classList.remove('hidden'); $('help-table').innerHTML = classTableHtml(); return; }
  if (mode === 'results') {
    $('screen-results').classList.remove('hidden');
    const win = st.screen === 'victory';
    $('results-title').textContent = win ? 'Victory' : 'Defeat';
    $('results-stats').innerHTML = `<table class="stats">
      <tr><td>Rounds used</td><td><strong>${st.round}</strong></td></tr>
      <tr><td>Damage dealt</td><td><strong>${st.stats.dealt}</strong></td></tr>
      <tr><td>Damage taken</td><td><strong>${st.stats.taken}</strong></td></tr>
      <tr><td>Enemies defeated</td><td><strong>${st.stats.kills}</strong></td></tr>
      <tr><td>Units lost</td><td><strong>${st.stats.lost}</strong></td></tr></table>`;
    $('btn-next').textContent = win ? (campaign.mapIndex >= MAPS.length - 1 ? 'Finish campaign' : 'Choose an upgrade') : 'Retry this map';
    return;
  }
  if (mode === 'upgrade') { $('screen-upgrade').classList.remove('hidden'); return; }
  if (mode === 'campaignEnd') {
    $('screen-campaign').classList.remove('hidden');
    $('campaign-stats').textContent = `Maps won: ${campaign.wins} of ${MAPS.length}. Upgrades taken: ${campaign.upgrades.map((id) => UPGRADES.find((u) => u.id === id).name).join(', ') || 'none'}.`;
    return;
  }
  // battle / pause
  $('banner').textContent = `Round ${st.round} — ${st.phase === 'player' ? 'Your phase' : 'Enemy phase'}`;
  $('banner').className = st.phase === 'player' ? 'banner player-phase' : 'banner enemy-phase';
  $('objective').textContent = `${st.map.name} · Objective: ${E.objectiveText(st)}`;
  $('counts').textContent = `Your units: ${E.alive(st, 'player').length} · Enemies: ${E.alive(st, 'enemy').length}`;
  $('turnorder').innerHTML = turnOrderHtml();
  const focusUnit = pendingTarget || sel || (hover ? E.unitAt(st, hover.x, hover.y) : null) || E.unitAt(st, st.cursor.x, st.cursor.y);
  $('unitinfo').innerHTML = unitInfoHtml(focusUnit);
  $('forecast').innerHTML = forecastHtml();
  $('log').innerHTML = st.log.slice(-6).map((l) => `<div>${l}</div>`).join('');
  $('btn-end').disabled = st.phase !== 'player';
  $('btn-undo').disabled = !(sel && preMove && !sel.acted);
  $('btn-wait').disabled = !(sel && !sel.acted);
  $('btn-threat').textContent = showThreat ? 'Threat: ON (T)' : 'Threat: OFF (T)';
  $('btn-mute').textContent = isMuted() ? 'Sound: OFF (M)' : 'Sound: ON (M)';
  const ba = $('btn-attack'), bc = $('btn-cancel');
  if (ba) ba.onclick = confirmAttack;
  if (bc) bc.onclick = () => { pendingTarget = null; render(); };
  if (mode === 'pause') $('screen-pause').classList.remove('hidden'), overlay.classList.remove('hidden');
  drawFrame(performance.now());
}

function drawFrame(time) {
  if (!st) return;
  const view = {
    selectedId: sel ? sel.id : null,
    moveTiles: mode === 'battle' ? moveTiles : null,
    attackTiles: mode === 'battle' ? atkTiles : null,
    threat: showThreat ? (threatSet = E.threatTiles(st)) : null,
    cursor: mode === 'battle' ? st.cursor : null,
    floaters, reducedMotion,
    pathPreview: sel && moveTiles && hover && moveTiles.has(E.key(hover.x, hover.y)) ? moveTiles.get(E.key(hover.x, hover.y)).path : null,
  };
  drawBoard(ctx, st, view, time);
}

let lastT = 0;
function loop(t) {
  const dt = Math.min(50, t - lastT); lastT = t;
  if (st && (mode === 'battle')) {
    floaters = floaters.filter((f) => (f.age += dt) < 1100);
    if (st.phase === 'enemy' && st.screen === 'battle') {
      enemyTimer += dt;
      if (enemyTimer > 420) { enemyTimer = 0; stepEnemyPhase(); }
    }
    drawFrame(t);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------- buttons ----------
$('btn-new').onclick = () => { ensureAudio(); startCampaign(true); };
$('btn-continue').onclick = () => { ensureAudio(); startCampaign(false); };
$('btn-begin').onclick = () => { mode = 'battle'; save(); render(); };
$('btn-help').onclick = () => { mode = 'help'; render(); };
$('btn-help-back').onclick = () => { mode = st ? 'battle' : 'title'; render(); };
$('btn-help-title').onclick = () => { mode = 'help'; render(); };
$('btn-end').onclick = endPhase;
$('btn-undo').onclick = undoMove;
$('btn-wait').onclick = waitUnit;
$('btn-threat').onclick = () => { showThreat = !showThreat; render(); };
$('btn-mute').onclick = () => { setMuted(!isMuted()); render(); };
$('btn-pause').onclick = () => { mode = 'pause'; render(); };
$('btn-resume').onclick = () => { mode = 'battle'; render(); };
$('btn-restart').onclick = () => { beginMap(); mode = 'battle'; render(); };
$('btn-quit').onclick = () => { mode = 'title'; render(); };
$('btn-next').onclick = () => {
  if (st.screen !== 'victory') { beginMap(); mode = 'battle'; render(); return; }
  if (campaign.mapIndex >= MAPS.length - 1) { mode = 'campaignEnd'; save(); render(); return; }
  mode = 'upgrade'; render();
};
document.querySelectorAll('[data-upgrade]').forEach((b) => {
  b.onclick = () => { E.applyUpgrade(st, b.dataset.upgrade); save(); beginMap(); };
});
$('btn-again').onclick = () => { startCampaign(true); };

if (loadSave()) $('btn-continue').classList.remove('hidden');
render();

// Screenshot staging (?shot=...): deterministic scenes for the entry screenshots.
import { stageShot } from './shots.js';
stageShot(new URLSearchParams(location.search).get('shot'), {
  startCampaign, beginMap,
  setMode: (m) => { mode = m; },
  getState: () => st,
  selectUnit, tileAction, render,
  setPending: (u) => { pendingTarget = u; },
  setCampaign: (c) => { campaign = c; },
});
