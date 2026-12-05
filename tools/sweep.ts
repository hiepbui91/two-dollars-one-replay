// Parameter sweep on the dev window: loads the dataset once, runs each config
// through the local engine port, prints one compact line per config.
//
//   node tools/sweep.ts <kit dir>

import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate } from './sim.ts';

const kit = process.argv[2];
if (kit === undefined) {
  console.error('usage: node tools/sweep.ts <kit dir>');
  process.exit(2);
}
const ds = loadDataset(kit);
const hello = makeHello(phaseSeed('u-quick-wren-74-4139-two-dollars-one-replay-4c63010b', 'dev', ds.sha256));
const sol = (x: bigint) => (Number(x) / 1e9).toFixed(4);

const grids: Array<[string, Partial<Params>]> = [
  ['base', {}],
  ['tp1500', { tpBps: 1500 }],
  ['tp3000', { tpBps: 3000 }],
  ['tp5000', { tpBps: 5000 }],
  ['tp10000', { tpBps: 10000 }],
  ['sl400', { slBps: 400 }],
  ['sl1000', { slBps: 1000 }],
  ['sl1500', { slBps: 1500 }],
  ['sl3000', { slBps: 3000 }],
  ['age60', { maxAge: 60 }],
  ['age300', { maxAge: 300 }],
  ['age600', { maxAge: 600 }],
  ['minAge10', { minAge: 10 }],
  ['minAge30', { minAge: 30 }],
  ['stake50', { stakeLamports: 50_000_000 }],
  ['stake200', { stakeLamports: 200_000_000 }],
  ['runup110', { maxRunupBps: 11000 }],
  ['runup130', { maxRunupBps: 13000 }],
  ['runup150', { maxRunupBps: 15000 }],
  ['runup200', { maxRunupBps: 20000 }],
  ['buyers2', { minBuyers: 2 }],
  ['buyers5', { minBuyers: 5 }],
  ['trades2', { minTrades: 2 }],
  ['trades5', { minTrades: 5 }],
  ['hold60', { maxHold: 60 }],
  ['hold300', { maxHold: 300 }],
  ['hold900', { maxHold: 900 }],
  ['trail300', { trailBps: 300 }],
  ['trail1000', { trailBps: 1000 }],
  ['trailArm2000', { trailArmBps: 2000 }],
  ['noTrail', { trailArmBps: 1000000 }],
  ['flowNeg', { minFlowLamports: -100_000_000 }],
  ['devBuy1', { maxDevBuy: 1_000_000_000 }],
  ['devBuy5', { maxDevBuy: 5_000_000_000 }],
  ['minRq1', { minRealSol: 1_000_000_000 }],
  ['maxRq10', { maxRealSol: 10_000_000_000 }],
  ['noDevSellExit', { exitOnDevSell: false }],
  ['stale120', { staleSlots: 120 }],
  ['stale2400', { staleSlots: 2400 }],
];

for (const [name, over] of grids) {
  const r = simulate(ds, hello, createStrategy({ ...DEFAULT_PARAMS, ...over }));
  const wins = r.trips.filter((t) => t.pnl > 0n).length;
  console.log(`${name.padEnd(14)} net ${sol(r.netPnl)}  coins ${r.mints}  trips ${r.trips.length}  wins ${wins}  dd ${r.maxDrawdown.toFixed(4)}`);
}
