// Screen projection for the battlefield grid, and keyboard cursor mapping derived from it.
// The board is drawn axis-aligned: tile (x,y) occupies screen rect
// [originX + x*tile, originY + y*tile]. Screen right = +x, screen down = +y.
// The keyboard mapping is computed from those basis vectors, not hand-tabled:
// a key asks for a screen direction, and we pick the tile step whose rendered
// displacement best matches that screen direction.

export const TILE = 56;
export const ORIGIN = { x: 24, y: 24 };

export function tileToScreen(x, y) {
  return { x: ORIGIN.x + x * TILE, y: ORIGIN.y + y * TILE };
}
export function tileCenter(x, y) {
  const p = tileToScreen(x, y);
  return { x: p.x + TILE / 2, y: p.y + TILE / 2 };
}
export function screenToTile(px, py) {
  return { x: Math.floor((px - ORIGIN.x) / TILE), y: Math.floor((py - ORIGIN.y) / TILE) };
}

// Rendered displacement of one tile step in each grid direction, from the projection.
export function stepDisplacements() {
  const c = tileCenter(5, 5);
  return {
    east:  { dx: tileCenter(6, 5).x - c.x, dy: tileCenter(6, 5).y - c.y },
    west:  { dx: tileCenter(4, 5).x - c.x, dy: tileCenter(4, 5).y - c.y },
    south: { dx: tileCenter(5, 6).x - c.x, dy: tileCenter(5, 6).y - c.y },
    north: { dx: tileCenter(5, 4).x - c.x, dy: tileCenter(5, 4).y - c.y },
  };
}

const SCREEN_DIRS = {
  up:    { dx: 0, dy: -1 },
  down:  { dx: 0, dy: 1 },
  left:  { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

// Tile step for a screen direction, chosen by best alignment with the projection.
export function stepForScreenDir(dir) {
  const want = SCREEN_DIRS[dir];
  const steps = { east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1] };
  const disp = stepDisplacements();
  let best = null, bestDot = -Infinity;
  for (const name of Object.keys(steps)) {
    const d = disp[name];
    const len = Math.hypot(d.dx, d.dy) || 1;
    const dot = (d.dx / len) * want.dx + (d.dy / len) * want.dy;
    if (dot > bestDot) { bestDot = dot; best = steps[name]; }
  }
  return best;
}

export function keyToScreenDir(code) {
  switch (code) {
    case 'KeyW': case 'ArrowUp': return 'up';
    case 'KeyS': case 'ArrowDown': return 'down';
    case 'KeyA': case 'ArrowLeft': return 'left';
    case 'KeyD': case 'ArrowRight': return 'right';
    default: return null;
  }
}
