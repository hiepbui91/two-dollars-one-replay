// Second sweep: combinations around the run-up filter (the dominant factor),
// plus dip/confirmation variants of the lower run-up bound.

import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate } from './sim.ts';

const kit = process.argv[2];
if (kit === undefined) {
  console.error('usage: node tools/sweep2.ts <kit dir>');
  process.exit(2);
}
const ds = loadDataset(kit);
const hello = makeHello(phaseSeed('u-quick-wren-74-4139-two-dollars-one-replay-4c63010b', 'dev', ds.sha256));
const sol = (x: bigint) => (Number(x) / 1e9).toFixed(4);

const grids: Array<[string, Partial<Params>]> = [
  ['r105', { maxRunupBps: 10500 }],
  ['r108', { maxRunupBps: 10800 }],
  ['r110', { maxRunupBps: 11000 }],
  ['r112', { maxRunupBps: 11200 }],
  ['r115', { maxRunupBps: 11500 }],
  ['r110+age60', { maxRunupBps: 11000, maxAge: 60 }],
  ['r110+age300', { maxRunupBps: 11000, maxAge: 300 }],
  ['r110+minAge10', { maxRunupBps: 11000, minAge: 10 }],
  ['r110+minAge30', { maxRunupBps: 11000, minAge: 30 }],
  ['r110+sl3000', { maxRunupBps: 11000, slBps: 3000 }],
  ['r110+sl1500', { maxRunupBps: 11000, slBps: 1500 }],
  ['r110+tp1500', { maxRunupBps: 11000, tpBps: 1500 }],
  ['r110+tp3000', { maxRunupBps: 11000, tpBps: 3000 }],
  ['r110+buyers5', { maxRunupBps: 11000, minBuyers: 5 }],
  ['r110+hold60', { maxRunupBps: 11000, maxHold: 60 }],
  ['r110+hold300', { maxRunupBps: 11000, maxHold: 300 }],
  ['r110+devBuy1', { maxRunupBps: 11000, maxDevBuy: 1_000_000_000 }],
  ['r110+trades5', { maxRunupBps: 11000, minTrades: 5 }],
  ['r110+minRun9800', { maxRunupBps: 11000, minRunupBps: 9800 }],
  ['r110+minRun10050', { maxRunupBps: 11000, minRunupBps: 10050 }],
  ['r112+age60', { maxRunupBps: 11200, maxAge: 60 }],
  ['r112+sl3000', { maxRunupBps: 11200, slBps: 3000 }],
  ['r112+buyers5', { maxRunupBps: 11200, minBuyers: 5 }],
  ['r112+minAge30', { maxRunupBps: 11200, minAge: 30 }],
  ['r115+age60', { maxRunupBps: 11500, maxAge: 60 }],
  ['r115+sl3000', { maxRunupBps: 11500, slBps: 3000 }],
  ['r115+buyers5', { maxRunupBps: 11500, minBuyers: 5 }],
  ['r115+minAge30', { maxRunupBps: 11500, minAge: 30 }],
  ['r115+hold60', { maxRunupBps: 11500, maxHold: 60 }],
  ['r115+tp1500', { maxRunupBps: 11500, tpBps: 1500 }],
  ['r115+devBuy1', { maxRunupBps: 11500, maxDevBuy: 1_000_000_000 }],
];

for (const [name, over] of grids) {
  const r = simulate(ds, hello, createStrategy({ ...DEFAULT_PARAMS, ...over }));
  const wins = r.trips.filter((t) => t.pnl > 0n).length;
  console.log(`${name.padEnd(18)} net ${sol(r.netPnl)}  coins ${r.mints}  trips ${r.trips.length}  wins ${wins}  dd ${r.maxDrawdown.toFixed(4)}`);
}
