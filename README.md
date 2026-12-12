# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/cryfy12/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/cryfy12/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A dashboard that ranks pre-token protocols by implied value and shows how to
farm each one. Built for the [make.fun](https://make.fun/bounty/token-radar-01)
bounty token-radar-01. This is v2 (model `radar-3`).

## What changed in v2

- **The multiple is calibrated, not assumed.** v1 used 0.30 × TVL because it
  sounded plausible. v2 computes the median market-cap/TVL ratio of the 128
  protocols in the snapshot whose token already trades — 0.223× in this
  snapshot — and applies that. The dashboard shows the calibration set
  (Token status → Live token) beside the pre-token board.
- **Category factor.** CDP and stablecoin-wrapper TVL is mostly other
  people's dollars, so those categories are discounted (0.55× / 0.40×)
  instead of being priced like equity.
- **Farm plans per category.** Risk curators, capital allocators, CDPs,
  basis trading, prediction markets and the rest each get their own six
  steps, every step with a cost and a time, amounts scaled to the
  protocol's TVL tier, and a second-chain step for multi-chain protocols.
- **Screenshots and source agree.** The dashboard was rewritten and the
  three screenshots are rendered from the exact page in this repository,
  with the same numbers `board.json` carries.

## The model

`main.ts` reads the frozen DefiLlama snapshot (758 protocols, 40 on the
watchlist) and writes a ranked board of 200 protocols. Every figure comes
from the snapshot; there is no hand-kept list of names.

```
implied = TVL × median(mcap/TVL of live-token protocols)
        × growth × age × breadth × category × penalty
```

- **Growth:** seven-day TVL change, clamped to −40%…+120%, weighted 0.6.
- **Age:** maturity curve on days tracked with no token — under 90 days
  ramps up to par, three months to two years is the sweet spot, older fades
  slowly toward 0.95×.
- **Breadth:** +2.5% per extra chain, capped at +15%.
- **Category:** CDP 0.55×, stablecoin wrappers 0.40×, prediction markets
  0.85×, everything else par.
- **Derivative penalty:** wrapped, staked, bridged or exchange products are
  halved and labelled `derivative`, because their own token is unlikely.

The board holds all 40 watchlist protocols, the largest clean pre-token
protocols below the floor, and derivative fillers only if the clean pool
runs short.

## How to run

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Requires Node.js 22.18 or later; no dependencies. The program runs twice
and writes identical bytes each time. Open `out/dashboard/index.html` in a
browser — it renders with no network. Deep links work too:
`index.html#detail=<slug>`, `#cat=<category>`, `#view=live`.

## Limits

- The snapshot is frozen at 2026-11-14; the radar ranks that record, it
  does not fetch live data and does not predict whether or when a token
  launches.
- "Records no token" means DefiLlama records none; a protocol may still
  have a token its record does not carry.
- Implied values are the entry's own claim, not a price forecast.
