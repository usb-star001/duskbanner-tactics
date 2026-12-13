# duskbanner-tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/usb-star001/duskbanner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/usb-star001/duskbanner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**[▶ Play Duskbanner Tactics in your browser](https://usb-star001.github.io/duskbanner-tactics/)**

[![Duskbanner Tactics — mid-battle with movement and attack ranges](screenshots/1-battle.jpg)](https://usb-star001.github.io/duskbanner-tactics/)

Duskbanner Tactics is a complete turn-based tactics game that runs in a desktop browser from static files, with no network request. You command a teal force on a 12×9 grid against a rust-red enemy force. Each round you move and act with every unit, then the enemy phase runs. Every map ends in victory or defeat.

## What is in the game (exact counts)

- **8 unit classes** with exact stats: Knight (HP 30, move 4, dmg 9, def 4), Spearman (24/4/8/3), Rider (24/7/8/2), Rogue (20/6/7/1), Archer (18/4, range 2–3, dmg 8), Mage (16/4, range 1–2, dmg 10), Cleric (18/4, heals), Warden (34/3/7/5).
- **6 terrain types**: plain, road (fast to travel along), forest (+2 defense, cost 2, −15 enemy hit chance), hill (+1 defense, cost 2, +1 range for ranged units), water (blocked), rock (blocked).
- **6 special abilities**: Heal 10 HP, Volley +2 from hill/forest, Shield (adjacent ally −3 damage taken), Charge +4 after moving 3+ tiles, Blast (neighbours of the target take 3), Flank +4 with an ally beside the target. Spearmen also deal +3 against Riders.
- **3 maps** in one campaign: Ember Ford (rout all 6 enemies), The Banner Stones (hold the banner tile for 6 rounds against 7 enemies), Cinderkeep Gate (defeat the boss, a Warden with +22 HP and +4 damage, guarded by 6 units).
- **2 enemy AI behaviors**: chasers pathfind around terrain and units and attack the best target they can reach; guards hold position near the boss and only engage units that come within 4 tiles.
- Counterattacks when a surviving defender can reach the attacker. A damage forecast (damage, hit chance, counter damage) shows before every attack. Movement range, attack range, and an enemy-threat overlay are drawn on the grid. The turn order strip lists every unit by speed with its HP.
- Units gain XP (6 per kill, 3 per hit) and level up at 10 XP. Between maps you pick 1 of 3 upgrades (Vigor, Whetstones, Trail Boots). Campaign progress saves in localStorage.
- Title screen, map intros, how-to-play with the full class table, pause, restart map, undo move before attacking, and victory/defeat screens with rounds used, damage dealt and taken, kills, and units lost.
- Sound is generated in code with WebAudio: select, move, hit, miss, heal, defeat, level-up, phase-change, victory and defeat cues, plus a quiet music loop. M mutes.
- Controls: mouse click to select, move, and attack. Keyboard: WASD/arrows move the cursor (screen-relative, derived from the grid projection and covered by a headless test), Enter confirms, Esc cancels, E ends the phase, U undoes a move, T toggles the threat overlay, P pauses.

## How balance was tested

`node tools/test.mjs` runs 8 headless tests: keyboard mapping against the render projection, movement costs and blocking, forecast-versus-applied damage, counterattack range rules, victory/defeat flipping inside the attack action itself, and full-map simulations. A scripted greedy player won map 1 in 11 of 12 seeded runs, map 2 in 10 of 12, and map 3 in 10 of 12; every simulated enemy phase terminated and every game ended within 60 rounds. A human player who uses terrain and the forecast should do better than the greedy script, but the maps are not tuned beyond that test.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Hand the entry in with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
