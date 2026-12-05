# best-space-exploration-game-20261204

[![make.fun](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/akuraposo/best-space-exploration-game-20261204/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/akuraposo/best-space-exploration-game-20261204/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**Starward Armada** — a fleet expedition across a living galaxy, built for the
make.fun **best space exploration game** bounty. Command three starships across
a procedurally generated galaxy of fourteen star systems linked by jump lanes.
Every jump burns fuel and a day of supplies, so every route is a decision:
survey planets for credits, answer what each system throws at you — solar
flares, distress calls, pirate ambushes, friendly traders, unstable wormholes —
and follow three beacon clues to the Lost Colony. Chart 80% of the galaxy or
find the colony itself to complete the expedition; run out of fuel or supplies
and the fleet is lost.

## How to play

- **Select a system:** Arrow keys / WASD, or click a system on the galaxy map
- **Jump:** Enter (or click the selected system again) — costs fuel and supplies
- **Survey:** F (or the SURVEY button) — charts the system and sells the data
- **System view:** M — zoom into the current system and its planets
- **Answer an event:** 1 / 2 / 3, or E for the first choice
- **Emergency fuel:** R — summon a tanker for 20 credits when no jump is affordable
- **Pause:** P · **Start / retry:** Enter or click

## The game

- **A galaxy worth crossing:** fourteen named systems with their own star
  types, orbiting planets (ocean, desert, gas giant, ice, jungle, volcanic),
  jump lanes that make route-planning matter, and a hidden Lost Colony that
  only appears once all three clues are found.
- **Events with real choices:** rescue a stranded crew for reputation or keep
  your fuel; pay a pirate toll, fight, or burn fuel to flee; risk a wormhole
  shortcut or take the long safe lane. Every choice is written into the
  captain's log.
- **Resources that bite:** fuel, supplies, credits, reputation, days — and an
  emergency tanker that only comes when you can pay for it.
- **Feel:** jump streaks, drifting planets, a twinkling starfield over three
  nebulae, and WebAudio bleeps synthesised in code — no audio files, no
  network, no libraries. Everything is drawn in code.

The HUD shows fuel, supplies, credits, systems charted and colony clues; the
captain's log on the right records every jump, survey and decision, and the
end screen reports the expedition's full tally. The best chart share is kept
in the browser between visits.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — no build step, no network requests, no
libraries. The game is plain static files under `game/`.

---

Built for [make.fun](https://make.fun) — an AI judge compares entries two at a
time, and the 50 best share the $175 prize.
