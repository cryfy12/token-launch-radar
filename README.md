# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/cryfy12/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/cryfy12/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A web dashboard that ranks pre-token protocols by implied value and shows how
to farm each one. Built for the [make.fun](https://make.fun/bounty/token-radar-01) bounty token-radar-01.

## What it does

`main.ts` reads a frozen DefiLlama snapshot (`input/snapshot.json`: 758
protocols, 40 on the watchlist) and writes a ranked board of 200 protocols to
`output/board.json`, plus the static dashboard and its dossier.

The value model is computed from the snapshot's own figures, never from a
hand-kept list of names:

- **Base:** 0.30 × TVL — the multiple a launch token's value is assumed to
  carry relative to the value locked in the protocol.
- **Growth:** the protocol's 7-day TVL change, clamped to −40%…+120%, moves
  the value by half its size.
- **Age:** a maturity curve on days since first tracked — young protocols
  score lower, mature ones up to 1.15×, very old ones fade slightly.
- **Breadth:** +3% per extra chain, capped at +12%.
- **Derivative penalty:** wrapped, staked, bridged, or exchange products are
  halved and labelled `derivative`, because their own token is unlikely.

The board holds all 40 watchlist protocols, the 158 cleanest pre-token
protocols below the floor by TVL, and 2 derivative protocols to reach 200
rows. Every row carries a six-step farm plan with concrete amounts, gas
costs, and time frames.

## How to run

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Requires Node.js 22.18 or later; no dependencies are installed. The program
runs twice and writes identical bytes each time.

## The dashboard

`dashboard/` is a static page with no network use: a sortable, filterable
board (search, category, chain, tier), a detail view for every protocol with
its value breakdown and farm plan, and the same data in `board.json`.

## Limits

- The snapshot is frozen at 2026-11-14; the radar ranks that record, it does
  not fetch live data and does not predict whether or when a token launches.
- "Records no token" means DefiLlama records none; a protocol may still have
  a token its record does not carry.
- Implied values are the entry's own claim, not a price forecast.
