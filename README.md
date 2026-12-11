# Token Launch Radar — make.fun bounty token-radar-01

A token launch radar: it reads a sealed snapshot of every protocol DefiLlama
tracks, finds the ones that record no token, ranks them by an implied value
computed from the snapshot's own figures, and hands in a static dashboard
with the board, a detail view for each protocol, and the steps to farm it.

## Model (radar-2)

```
implied = round( tvl_usd x 0.25
  x (1 + clamp(change_7d, -50, 150) / 100 x 0.6)
  x maturity(age) x breadth(chains) x derivative )
```

- **maturity(age)** rises with age to a peak at 730 days, then falls 15% by
  twice that age. Unknown age counts as 365 days.
- **breadth(chains)** adds 4% per extra chain, up to 5.
- **derivative** is 0.5 for bridges and liquid-staking / liquid-restaking
  products, whose value accrues to a parent token that already trades; 1
  otherwise. Derivative rows are flagged on the board, never hidden.

Coverage: the snapshot's 40-protocol watchlist is the floor; the early radar
adds genuine pre-token protocols below the $50M floor by TVL, then fills the
board to 200 rows with the largest derivative products below the floor.
Live-token protocols are set aside with their market caps.

## Build

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
```

`main.ts` writes `out/board.json`, `out/data.js`, `out/dashboard/`,
`out/screenshots/` and `out/dossier.json`. Node 22+ required, standard
library only, no network at build or at render time.

## Screenshots

`out/screenshots/` (and `screenshots/` in this repo) holds the three views
the entry hands in: the board, a protocol's detail view, and a filtered view,
each a 1440x900 PNG.

## License

MIT. See LICENSE.
