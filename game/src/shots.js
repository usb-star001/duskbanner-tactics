// Screenshot staging: ?shot=battle|forecast|victory|help sets up a deterministic
// scene with the game's own code so entry screenshots are real renders of play.
import * as E from './engine.js';

export function stageShot(shot, api) {
  if (!shot) return;
  api.startCampaign(true);
  const st = api.getState();
  api.setMode('battle');
  const players = E.alive(st, 'player');
  const knight = players.find((u) => u.cls === 'knight');
  const rider = players.find((u) => u.cls === 'rider');
  const archer = players.find((u) => u.cls === 'archer');

  if (shot === 'battle') {
    // Mid-battle: advance the rider toward the ford, select the knight with ranges shown.
    st.round = 3;
    const reach = E.reachable(st, rider);
    const dest = [...reach.values()].sort((a, b) => b.x - a.x)[0];
    E.moveUnit(st, rider, dest); rider.acted = true;
    const reachA = E.reachable(st, archer);
    const destA = [...reachA.values()].sort((a, b) => b.x - a.x)[0];
    E.moveUnit(st, archer, destA); archer.acted = true;
    const enemy = E.alive(st, 'enemy')[0];
    enemy.hp = Math.max(6, enemy.hp - 7);
    st.log.push('Rider charged to the ford.', 'Archer hit Spearman for 7.', 'Round 3 — your phase.');
    api.selectUnit(knight);
  } else if (shot === 'forecast') {
    // Knight beside an enemy with the damage forecast open.
    const enemy = E.alive(st, 'enemy').find((u) => u.cls === 'spearman');
    knight.x = enemy.x - 1; knight.y = enemy.y; knight.moved = true; knight.movedTiles = 3;
    enemy.hp = 14;
    st.round = 4;
    st.log.push('Knight advanced to the far bank.', 'Round 4 — your phase.');
    api.selectUnit(knight);
    api.setPending(enemy);
  } else if (shot === 'victory') {
    // Final blow already landed: results screen with exact stats.
    for (const e of E.alive(st, 'enemy')) e.hp = 0;
    st.round = 7;
    st.stats = { dealt: 96, taken: 41, lost: 1, kills: 6 };
    E.checkEnd(st);
    api.setMode('results');
  } else if (shot === 'help') {
    api.setMode('help');
  }
  api.render();
}
