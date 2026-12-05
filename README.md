[![make.fun](https://make.fun/badge/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b.svg)](https://make.fun/bounty/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b)
[![rank](https://make.fun/badge/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b/hiepbui91/two-dollars-one-replay/rank.svg)](https://make.fun/bounty/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b)
[![reward](https://make.fun/badge/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b/hiepbui91/two-dollars-one-replay/reward.svg)](https://make.fun/bounty/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b)

# Two Dollars, One Replay

An early-snipe paper-trading bot for the [make.fun](https://make.fun/bounty/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b) pump.fun replay competition (`agent-fun/replay/v2`). It trades 10 SOL of paper money on a replay of pump.fun bonding-curve events.

## Strategy

Buy launches early — within the first ~150 slots after their `CreateEvent` — but only when the opening tape looks like real demand rather than a bundled dump: several distinct non-creator buyers, the creator has not sold, the creator's own opening buy is small, sells are not swamping buys, and the price has barely moved off launch (up to 1.12x). One fixed stake per coin, no re-entry after an exit.

Every position exits whole on the first of: take-profit (+15%), stop-loss (−30% — wide, because most exits are noise), a trailing stop once up 10%, a 120-slot time limit, the creator selling while held, or the coin going quiet.

Guardrail pacing: the run must end with at least 20 distinct coins, but the 6-hour final window holds roughly a quarter of the dev window's coins. The bot paces itself against 26 coins per 6 hours of block time and relaxes the run-up cap in steps (1.15x, 1.18x, 1.25x, 1.50x) when the coins bought lag the pace, so a thin final window still clears the guardrail.

Deterministic by construction: no clock, no randomness, no I/O.

## Layout

- `main.ts` — entrypoint (run by the grader as `node /bot/main.ts`)
- `strategy.ts` — the strategy
- `vendor/agentfun-bot.ts` — the kit's protocol shim, vendored byte for byte
- `tools/sim.ts` — the kit's local engine port, for offline backtests
- `tools/backtest.ts` — backtest on the kit's dev window
- `tools/sweep*.ts`, `tools/slice-test.ts` — parameter sweeps and 6-hour slice tests

## Dev-window results

Local backtest on the kit's dev window (24h, 1,222 sampled mints):

| | |
|---|---|
| Net PnL | −0.066 SOL |
| Fills / coins | 208 / 104 |
| Round trips / wins | 104 / 20 (19.2%) |
| Max drawdown | 0.0067 |

`grade-local --driver process`: net −0.069 SOL, 214 fills over 107 coins, win rate 18.7%, max drawdown 0.0070, guardrails met, L1 regrade reproduced byte for byte. The final window is fresh data, so the dev score is a sanity check, not a forecast.

## Run it

```sh
node tools/backtest.ts <kit dir>
```
