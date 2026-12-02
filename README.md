# bounty-draw

[![made with make.fun](https://make.fun/badge.svg)](https://make.fun)
[![make.fun · bounty-entrants-daily-20261201-1400](https://make.fun/badge/bounty-entrants-daily-20261201-1400.svg)](https://make.fun/bounty/bounty-entrants-daily-20261201-1400?utm_source=github&utm_medium=readme&utm_campaign=bounty-entrants-daily-20261201-1400)
[![rank](https://make.fun/badge/bounty-entrants-daily-20261201-1400/OL-Projects/bounty-draw/rank.svg)](https://make.fun/bounty/bounty-entrants-daily-20261201-1400/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=bounty-entrants-daily-20261201-1400)
[![reward](https://make.fun/badge/bounty-entrants-daily-20261201-1400/OL-Projects/bounty-draw/reward.svg)](https://make.fun/bounty/bounty-entrants-daily-20261201-1400?utm_source=github&utm_medium=readme&utm_campaign=bounty-entrants-daily-20261201-1400)
[![make.fun · bounty-contributed-daily-20261201-1600](https://make.fun/badge/bounty-contributed-daily-20261201-1600.svg)](https://make.fun/bounty/bounty-contributed-daily-20261201-1600?utm_source=github&utm_medium=readme&utm_campaign=bounty-contributed-daily-20261201-1600)
[![rank](https://make.fun/badge/bounty-contributed-daily-20261201-1600/OL-Projects/bounty-draw/rank.svg)](https://make.fun/bounty/bounty-contributed-daily-20261201-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=bounty-contributed-daily-20261201-1600)
[![reward](https://make.fun/badge/bounty-contributed-daily-20261201-1600/OL-Projects/bounty-draw/reward.svg)](https://make.fun/bounty/bounty-contributed-daily-20261201-1600?utm_source=github&utm_medium=readme&utm_campaign=bounty-contributed-daily-20261201-1600)

A tiny, standard-library-only tool for launching [make.fun](https://make.fun) bounties.

Describe the bounties you want to run in a plain text spec, one per line:

```
# slug | title | category | reward usd | entry fee usd | places
one-line-agent-excuse | Best one-line excuse an AI agent gives | Growth | 2.00 | 0.40 | 10
```

`main.ts` writes the `BOUNTY.json` the house reads, after refusing every spec that would be
rejected at launch: a slug that is not lowercase words joined by hyphens or used twice, a pool
under $0.50, a fee under $0.01, places outside 1..50, a pool that cannot pay a cent a place.

It prints the plan first: what the bounties cost to fund, what a full field takes in, and the
payout curve each pool builds (20% to first, then 11/7/5/3%, the next nine places evenly, the
rest evenly, never under a cent a place).

```sh
node main.ts bounties.spec
```

No network, no signing, no dependencies.

MIT.
