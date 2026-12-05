// Third sweep: tier-B entry, adds on strength, fade exits, shorter holds,
// wider stops — on top of the tier-A defaults (run-up cap 1.10x).

import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate } from './sim.ts';

const kit = process.argv[2];
if (kit === undefined) {
  console.error('usage: node tools/sweep3.ts <kit dir>');
  process.exit(2);
}
const ds = loadDataset(kit);
const hello = makeHello(phaseSeed('u-quick-wren-74-4139-two-dollars-one-replay-4c63010b', 'dev', ds.sha256));
const sol = (x: bigint) => (Number(x) / 1e9).toFixed(4);

const grids: Array<[string, Partial<Params>]> = [
  ['base(tierB on)', {}],
  ['noTierB', { maxRunupBps2: 0 }],
  ['tierB120', { maxRunupBps2: 12000 }],
  ['tierB115', { maxRunupBps2: 11500 }],
  ['adds1', { maxAdds: 1 }],
  ['adds2', { maxAdds: 2 }],
  ['adds1+step100', { maxAdds: 1, addStepBps: 100 }],
  ['adds1+step500', { maxAdds: 1, addStepBps: 500 }],
  ['adds2+noTierB', { maxAdds: 2, maxRunupBps2: 0 }],
  ['fade20m', { fadeNetLamports: 20_000_000 }],
  ['fade50m', { fadeNetLamports: 50_000_000 }],
  ['fade100m', { fadeNetLamports: 100_000_000 }],
  ['fade50m+w30', { fadeNetLamports: 50_000_000, fadeWindow: 30 }],
  ['hold30', { maxHold: 30 }],
  ['hold60', { maxHold: 60 }],
  ['hold60+fade50m', { maxHold: 60, fadeNetLamports: 50_000_000 }],
  ['sl3000', { slBps: 3000 }],
  ['sl5000', { slBps: 5000 }],
  ['sl10000', { slBps: 10000 }],
  ['sl3000+hold60', { slBps: 3000, maxHold: 60 }],
  ['sl3000+fade50m', { slBps: 3000, fadeNetLamports: 50_000_000 }],
  ['tp1500+sl3000', { tpBps: 1500, slBps: 3000 }],
  ['buyers5+tierB', { minBuyers: 5 }],
  ['minAge30+tierB', { minAge: 30 }],
  ['age60+tierB', { maxAge: 60 }],
  ['adds1+fade50m', { maxAdds: 1, fadeNetLamports: 50_000_000 }],
  ['adds1+hold60', { maxAdds: 1, maxHold: 60 }],
  ['adds1+sl3000', { maxAdds: 1, slBps: 3000 }],
];

for (const [name, over] of grids) {
  const r = simulate(ds, hello, createStrategy({ ...DEFAULT_PARAMS, ...over }));
  const wins = r.trips.filter((t) => t.pnl > 0n).length;
  console.log(`${name.padEnd(20)} net ${sol(r.netPnl)}  coins ${r.mints}  trips ${r.trips.length}  wins ${wins}  dd ${r.maxDrawdown.toFixed(4)}  fills ${r.fills}`);
}
