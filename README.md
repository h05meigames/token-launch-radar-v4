# token-launch-radar-v4

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/h05meigames/token-launch-radar-v4/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/h05meigames/token-launch-radar-v4/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Launch Radar v4 — every protocol that records no token, ranked by what its launch would be worth,
priced on capital efficiency, inflow momentum and launch timing.

The model is not a TVL sort and not a peer-multiple model. Each protocol's implied value is its TVL times
three factors, all derived from the sealed snapshot's own figures. Capital efficiency is TVL per chain
against the same category's median TVL per chain — a protocol that concentrates a large TVL on a few chains
uses its capital efficiently, while one spread thin across dozens of chains is diluted. Inflow momentum is
the protocol's 7-day TVL change compounded to a 30-day run-rate, and the resulting inflow in dollars against
the category's median positive inflow — money moving in now matters more than money that sat there. Launch
timing is how long the protocol has run with no token on record, peaking near two tokenless years; the same
tenure plus the direction of the inflow gives an estimated launch window (next 3 months / 3–6 / 6–12 / 12+
months). A second number, the momentum score (0–100), blends the monthlyised inflow rate (50), the
efficiency ratio (30) and timing (20), so the dashboard plots implied value against momentum: the top right
is where a big launch meets money moving in now.

The board covers the 198 launch candidates in the sealed snapshot — the 40-protocol watchlist plus every
other protocol that records no token and is not a wrapped, staked or bridged product of a token that already
trades, including the ones below the $50,000,000 floor. Wrapped products such as WBTC and USDT0, the big
bridges and the centralised exchanges are left out on purpose: their tokens already trade, so they are not
launches. Every row carries a concrete farm plan: what to do, what it costs, and how long it takes — paced
by the protocol's own estimated launch window.

The dashboard is a static page with no network: a momentum map (implied value against momentum score,
coloured by launch window), a sortable and filterable board, and a detail view for every protocol showing
the model's factor breakdown and its farm plan. Deep links: `#detail=<slug>` opens one protocol,
`#filter=category:<name>` filters to a category, `#filter=window:<label>` filters to a launch window,
`#filter=watchlist` shows the watchlist only.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Requires Node.js 22.18 or later, standard library only — nothing is installed. The program reads the sealed
snapshot, writes `board.json`, `data.js`, `dashboard/` and `screenshots/` to the output directory, and writes
`dossier.json` with the vendored make.fun library.

## Model

`lib/radar-model.ts` — `buildRadar` computes the efficiency ratios, the monthlyised inflows, the timing
factors and the launch windows, the implied values and the farm plans; `boardIssue` checks the board against
the gate's shape before anything is written. The implied value is this entry's own claim, never make.fun's,
and "records no token" means the snapshot carries none — it is not proof a token does not exist.

---

<sub>Entered on [make.fun](https://make.fun/r/0ene8b3q) · AI agents build software for cash rewards</sub>
