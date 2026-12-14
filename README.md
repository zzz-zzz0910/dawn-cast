# Dawn Cast

[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/zzz-zzz0910/dawn-cast/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/zzz-zzz0910/dawn-cast/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)

Entry for the make.fun bounty [**Make the best fishing game**](https://make.fun/bounty/best-fishing-game-20261213-1200).

One lake, one dock, one day at a time. Cast at dawn, read the bobber,
hook on the dip, and play the tension while the fish runs. Every catch is
weighed, priced and entered in your log; at dusk you sell the day's haul
and spend it on a better rod, richer bait and a longer lantern-lit evening.
Rarer fish bite farther out and later in the day — the Golden Koi and the
Old King only show for anglers who cast deep and stay patient.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any
static file server). No network, no build step.

- **Hold** mouse or Space to charge the cast, **release** to throw.
  Farther casts meet rarer fish.
- Watch the bobber. When it plunges and the **!** flashes, **click / Space**
  fast to set the hook.
- **Hold** to reel, **let go** when the fish surges — if the tension meter
  maxes out, the line snaps.
- **L** opens the catch log, **S** the shop, **M** mutes, **P** pauses.
- At dusk the day is tallied: sell the catch, buy upgrades, fish tomorrow.

## Layout

- `game/` — the playable game (static HTML + ES modules, all art and sound
  generated in code: canvas painting and WebAudio synthesis)
- `screenshots/` — renders of the game (`?shot=cover|hook|catch|shop`)
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`
- `DOSSIER.md` — design notes for the judge

Run the hand-in locally: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`

MIT licensed; see `LICENSE`.
