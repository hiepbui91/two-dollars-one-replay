// Fourth sweep: guardrail breadth vs edge. Tier-A cap 1.12/1.15, wider stops,
// shorter holds, bigger-coin preference; prints the best trip too (right tail).

import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate } from './sim.ts';

const kit = process.argv[2];
if (kit === undefined) {
  console.error('usage: node tools/sweep4.ts <kit dir>');
  process.exit(2);
}
const ds = loadDataset(kit);
const hello = makeHello(phaseSeed('u-quick-wren-74-4139-two-dollars-one-replay-4c63010b', 'dev', ds.sha256));
const sol = (x: bigint) => (Number(x) / 1e9).toFixed(4);

const grids: Array<[string, Partial<Params>]> = [
  ['A110+sl3k+tp15', { maxRunupBps2: 0, slBps: 3000, tpBps: 1500 }],
  ['A110+sl3k+tp15+h60', { maxRunupBps2: 0, slBps: 3000, tpBps: 1500, maxHold: 60 }],
  ['A110+sl3k+tp15+fade', { maxRunupBps2: 0, slBps: 3000, tpBps: 1500, fadeNetLamports: 50_000_000 }],
  ['A110+sl3k+tp15+age30', { maxRunupBps2: 0, slBps: 3000, tpBps: 1500, minAge: 30 }],
  ['A110+sl3k+tp15+buy5', { maxRunupBps2: 0, slBps: 3000, tpBps: 1500, minBuyers: 5 }],
  ['A112+sl3k+tp15', { maxRunupBps: 11200, maxRunupBps2: 0, slBps: 3000, tpBps: 1500 }],
  ['A112+sl3k+tp15+h60', { maxRunupBps: 11200, maxRunupBps2: 0, slBps: 3000, tpBps: 1500, maxHold: 60 }],
  ['A112+B118+sl3k+tp15', { maxRunupBps: 11200, slBps: 3000, tpBps: 1500 }],
  ['A112+B118+sl3k+tp15+h60', { maxRunupBps: 11200, slBps: 3000, tpBps: 1500, maxHold: 60 }],
  ['A115+sl3k+tp15', { maxRunupBps: 11500, maxRunupBps2: 0, slBps: 3000, tpBps: 1500 }],
  ['A115+sl3k+tp15+h60', { maxRunupBps: 11500, maxRunupBps2: 0, slBps: 3000, tpBps: 1500, maxHold: 60 }],
  ['A115+sl3k+tp15+rq2', { maxRunupBps: 11500, maxRunupBps2: 0, slBps: 3000, tpBps: 1500, minRealSol: 2_000_000_000 }],
  ['A112+sl3k+tp15+rq2', { maxRunupBps: 11200, maxRunupBps2: 0, slBps: 3000, tpBps: 1500, minRealSol: 2_000_000_000 }],
  ['A115+sl3k+tp15+rq5', { maxRunupBps: 11500, maxRunupBps2: 0, slBps: 3000, tpBps: 1500, minRealSol: 5_000_000_000 }],
  ['A110+Bloose+sl3k', { minBuyers2: 3, minTrades2: 3, slBps: 3000, tpBps: 1500 }],
  ['A112+buy5+sl3k', { maxRunupBps: 11200, maxRunupBps2: 0, minBuyers: 5, slBps: 3000, tpBps: 1500 }],
];

for (const [name, over] of grids) {
  const r = simulate(ds, hello, createStrategy({ ...DEFAULT_PARAMS, ...over }));
  const wins = r.trips.filter((t) => t.pnl > 0n).length;
  const best = r.trips.reduce((m, t) => (t.pnl > m ? t.pnl : m), 0n);
  const big = r.trips.filter((t) => t.pnl > 10_000_000n).length;
  console.log(`${name.padEnd(24)} net ${sol(r.netPnl)}  coins ${r.mints}  wins ${wins}  best ${sol(best)}  trips>0.01 ${big}  dd ${r.maxDrawdown.toFixed(4)}`);
}
