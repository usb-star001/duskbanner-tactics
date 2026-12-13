// Canvas rendering: terrain, units with class silhouettes, ranges, effects.
// Colors follow the design tokens: slate battlefield, teal player, rust enemy, gold selection.
import { TERRAIN, CLASSES } from './data.js';
import { TILE, ORIGIN, tileToScreen, tileCenter } from './inputmap.js';
import { alive, key } from './engine.js';

export const COLORS = {
  base: '#22303C', grid: '#31485C', player: '#2DD4BF', enemy: '#F87171',
  gold: '#F59E0B', panel: '#14222E', text: '#F2F8FB', muted: '#9FB8C4',
  danger: '#DC2626', success: '#22C55E',
};

export function boardSize(map) {
  return { w: ORIGIN.x * 2 + map.rows[0].length * TILE, h: ORIGIN.y * 2 + map.rows.length * TILE };
}

function drawTerrain(ctx, st) {
  const { rows } = st.map;
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[0].length; x++) {
    const ch = rows[y][x], t = TERRAIN[ch];
    const p = tileToScreen(x, y);
    ctx.fillStyle = t.color;
    ctx.fillRect(p.x, p.y, TILE, TILE);
    ctx.strokeStyle = COLORS.grid; ctx.lineWidth = 1;
    ctx.strokeRect(p.x + 0.5, p.y + 0.5, TILE - 1, TILE - 1);
    const c = tileCenter(x, y);
    if (ch === 'f') { // pine trees
      ctx.fillStyle = '#1E4A26';
      for (const [ox, oy, s] of [[-10, 6, 1], [9, 9, 0.8], [0, -8, 0.9]]) {
        ctx.beginPath();
        ctx.moveTo(c.x + ox, c.y + oy - 13 * s); ctx.lineTo(c.x + ox - 8 * s, c.y + oy + 8 * s); ctx.lineTo(c.x + ox + 8 * s, c.y + oy + 8 * s);
        ctx.closePath(); ctx.fill();
      }
    } else if (ch === 'h') { // hill peak
      ctx.strokeStyle = '#5E5136'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(c.x - 15, c.y + 10); ctx.lineTo(c.x, c.y - 12); ctx.lineTo(c.x + 15, c.y + 10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c.x - 5, c.y - 4); ctx.lineTo(c.x, c.y - 12); ctx.lineTo(c.x + 5, c.y - 4); ctx.stroke();
    } else if (ch === 'w') { // waves
      ctx.strokeStyle = '#7CC4E8'; ctx.lineWidth = 2;
      for (const oy of [-8, 4]) {
        ctx.beginPath();
        ctx.moveTo(c.x - 16, c.y + oy); ctx.quadraticCurveTo(c.x - 8, c.y + oy - 5, c.x, c.y + oy);
        ctx.quadraticCurveTo(c.x + 8, c.y + oy + 5, c.x + 16, c.y + oy); ctx.stroke();
      }
    } else if (ch === '#') { // rock
      ctx.fillStyle = '#454F59';
      ctx.beginPath();
      ctx.moveTo(c.x - 16, c.y + 12); ctx.lineTo(c.x - 8, c.y - 8); ctx.lineTo(c.x + 2, c.y - 14); ctx.lineTo(c.x + 15, c.y - 2); ctx.lineTo(c.x + 16, c.y + 12);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#39424B'; ctx.stroke();
    } else if (ch === 'r') { // road planks
      ctx.strokeStyle = '#A9956B'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(c.x - 16, c.y); ctx.lineTo(c.x + 16, c.y); ctx.stroke();
    }
  }
  if (st.map.objective === 'defend') {
    const [bx, by] = st.map.banner, p = tileToScreen(bx, by);
    ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 3;
    ctx.strokeRect(p.x + 3, p.y + 3, TILE - 6, TILE - 6);
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('BANNER', p.x + TILE / 2, p.y + 14);
  }
}

function drawRanges(ctx, view) {
  if (view.threat) {
    ctx.fillStyle = 'rgba(220,38,38,0.16)';
    for (const k of view.threat) {
      const [x, y] = k.split(',').map(Number), p = tileToScreen(x, y);
      ctx.fillRect(p.x, p.y, TILE, TILE);
    }
  }
  if (view.moveTiles) {
    ctx.fillStyle = 'rgba(45,212,191,0.34)';
    for (const t of view.moveTiles.values()) {
      const p = tileToScreen(t.x, t.y);
      ctx.fillRect(p.x + 2, p.y + 2, TILE - 4, TILE - 4);
    }
  }
  if (view.attackTiles) {
    ctx.fillStyle = 'rgba(248,113,113,0.40)';
    for (const t of view.attackTiles) {
      const p = tileToScreen(t.x, t.y);
      ctx.fillRect(p.x + 2, p.y + 2, TILE - 4, TILE - 4);
    }
  }
  if (view.pathPreview && view.pathPreview.length > 1) {
    ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 3; ctx.setLineDash([6, 4]);
    ctx.beginPath();
    view.pathPreview.forEach((t, i) => { const c = tileCenter(t.x, t.y); i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y); });
    ctx.stroke(); ctx.setLineDash([]);
  }
}

// Distinct silhouette per class: body shape + weapon mark, always with the class letter.
function drawUnit(ctx, u, view, time) {
  const c = tileCenter(u.x, u.y);
  const side = u.side === 'player' ? COLORS.player : COLORS.enemy;
  const dark = u.side === 'player' ? '#0F766E' : '#991B1B';
  const bob = view.reducedMotion ? 0 : Math.sin(time / 500 + u.id.length * 2 + u.x) * 1.2;
  const cy = c.y + bob;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(c.x, c.y + 16, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = side; ctx.strokeStyle = dark; ctx.lineWidth = 2;
  const cls = u.cls;
  ctx.beginPath();
  if (cls === 'knight' || cls === 'warden') { // broad shield body
    ctx.rect(c.x - 13, cy - 12, 26, 26);
  } else if (cls === 'rider') { // horse: wide body
    ctx.ellipse(c.x, cy + 2, 17, 10, 0, 0, Math.PI * 2);
  } else if (cls === 'mage' || cls === 'cleric') { // robed triangle
    ctx.moveTo(c.x, cy - 16); ctx.lineTo(c.x - 12, cy + 14); ctx.lineTo(c.x + 12, cy + 14); ctx.closePath();
  } else if (cls === 'rogue') { // slim diamond
    ctx.moveTo(c.x, cy - 15); ctx.lineTo(c.x + 10, cy); ctx.lineTo(c.x, cy + 14); ctx.lineTo(c.x - 10, cy); ctx.closePath();
  } else { // spearman, archer: round body
    ctx.arc(c.x, cy, 12.5, 0, Math.PI * 2);
  }
  ctx.fill(); ctx.stroke();
  // weapon / role marks
  ctx.strokeStyle = '#0B141C'; ctx.lineWidth = 2.2;
  ctx.beginPath();
  if (cls === 'archer') { ctx.arc(c.x + 11, cy - 2, 8, -1.2, 1.2); }
  else if (cls === 'spearman' || cls === 'rider') { ctx.moveTo(c.x + 9, cy + 10); ctx.lineTo(c.x + 15, cy - 13); }
  else if (cls === 'mage') { ctx.moveTo(c.x + 10, cy + 10); ctx.lineTo(c.x + 14, cy - 12); }
  else if (cls === 'cleric') { ctx.moveTo(c.x + 11, cy - 6); ctx.lineTo(c.x + 11, cy + 6); ctx.moveTo(c.x + 5, cy); ctx.lineTo(c.x + 17, cy); }
  else if (cls === 'rogue') { ctx.moveTo(c.x + 8, cy + 8); ctx.lineTo(c.x + 15, cy - 4); }
  else { ctx.moveTo(c.x - 14, cy - 6); ctx.lineTo(c.x - 14, cy + 8); }
  ctx.stroke();
  // class letter (never color alone)
  ctx.fillStyle = '#0B141C';
  ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(CLASSES[cls].letter, c.x, cy + 1);
  // HP bar + number
  const bw = 34, frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = '#0B141C'; ctx.fillRect(c.x - bw / 2 - 1, c.y - 26, bw + 2, 7);
  ctx.fillStyle = frac > 0.5 ? COLORS.success : frac > 0.25 ? COLORS.gold : COLORS.danger;
  ctx.fillRect(c.x - bw / 2, c.y - 25, bw * frac, 5);
  ctx.fillStyle = COLORS.text; ctx.font = 'bold 10px sans-serif';
  ctx.fillText(String(Math.max(0, u.hp)), c.x, c.y - 32);
  if (u.boss) {
    ctx.fillStyle = COLORS.gold; ctx.font = 'bold 10px sans-serif';
    ctx.fillText('BOSS', c.x, c.y + 24);
  }
  if (u.acted && u.side === 'player') {
    ctx.fillStyle = 'rgba(10,18,26,0.45)';
    ctx.fillRect(c.x - TILE / 2 + 2, c.y - TILE / 2 + 2, TILE - 4, TILE - 4);
  }
  if (view.selectedId === u.id) {
    ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 3;
    ctx.strokeRect(c.x - TILE / 2 + 2, c.y - TILE / 2 + 2, TILE - 4, TILE - 4);
  }
}

export function drawBoard(ctx, st, view, time = 0) {
  const size = boardSize(st.map);
  ctx.fillStyle = '#16232F';
  ctx.fillRect(0, 0, size.w, size.h);
  drawTerrain(ctx, st);
  drawRanges(ctx, view);
  for (const u of alive(st)) drawUnit(ctx, u, view, time);
  // keyboard cursor
  if (view.cursor) {
    const p = tileToScreen(view.cursor.x, view.cursor.y);
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2;
    ctx.strokeRect(p.x + 1, p.y + 1, TILE - 2, TILE - 2);
    ctx.strokeStyle = COLORS.gold;
    const m = 9;
    ctx.beginPath();
    ctx.moveTo(p.x + 1, p.y + m); ctx.lineTo(p.x + 1, p.y + 1); ctx.lineTo(p.x + m, p.y + 1);
    ctx.moveTo(p.x + TILE - m - 1, p.y + 1); ctx.lineTo(p.x + TILE - 1, p.y + 1); ctx.lineTo(p.x + TILE - 1, p.y + m);
    ctx.moveTo(p.x + TILE - 1, p.y + TILE - m - 1); ctx.lineTo(p.x + TILE - 1, p.y + TILE - 1); ctx.lineTo(p.x + TILE - m - 1, p.y + TILE - 1);
    ctx.moveTo(p.x + m, p.y + TILE - 1); ctx.lineTo(p.x + 1, p.y + TILE - 1); ctx.lineTo(p.x + 1, p.y + TILE - m - 1);
    ctx.stroke();
  }
  // floating combat text
  for (const f of view.floaters || []) {
    ctx.globalAlpha = Math.max(0, 1 - f.age / 1100);
    ctx.fillStyle = f.color; ctx.font = 'bold 17px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x, f.y - f.age / 28);
    ctx.globalAlpha = 1;
  }
}

export { key };
