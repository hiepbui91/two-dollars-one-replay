// Slice test: run the strategy on 6-hour slices of the dev window (the final
// window's length) to check the guardrail pacing buys ~20 coins even on a thin
// slice, with pacing on vs off.
//
//   node tools/slice-test.ts <kit dir>

import { createStrategy, DEFAULT_PARAMS, type Params } from '../strategy.ts';
import { loadDataset, makeHello, phaseSeed, simulate, type Dataset } from './sim.ts';

const kit = process.argv[2];
if (kit === undefined) {
  console.error('usage: node tools/slice-test.ts <kit dir>');
  process.exit(2);
}
const ds = loadDataset(kit);
const sol = (x: bigint) => (Number(x) / 1e9).toFixed(4);

function slice(startSec: number, spanSec: number): Dataset {
  // Keep only mints created inside the slice, like the real final window: every
  // tradeable mint then has its CreateEvent in the slice.
  const created = new Set<string>();
  for (const e of ds.events) {
    if (e.event === 'CreateEvent' && e.block_time !== null && e.block_time >= startSec && e.block_time < startSec + spanSec) {
      created.add(e.mint);
    }
  }
  const batches: Dataset['batches'] = [];
  for (const b of ds.batches) {
    const kept = b.events.filter((e: any) => created.has(e.mint));
    if (kept.length > 0) batches.push({ slot: b.slot, events: kept });
  }
  const endSlot = batches.length > 0 ? batches[batches.length - 1]!.slot : ds.endSlot;
  return { sha256: ds.sha256, events: batches.flatMap((b) => b.events), endSlot, batches };
}

const first = ds.batches[0]!.events.find((e: any) => e.block_time !== null)!.block_time as number;
const hello = makeHello(phaseSeed('u-quick-wren-74-4139-two-dollars-one-replay-4c63010b', 'slice', ds.sha256));

const slices: Array<[string, number]> = [
  ['first 6h', first],
  ['6h at +6h', first + 21_600],
  ['6h at +12h', first + 43_200],
  ['6h at +18h', first + 64_800],
];

for (const [name, start] of slices) {
  const s = slice(start, 21_600);
  const line: string[] = [`${name.padEnd(12)}`];
  for (const pace of [24, 26]) {
    const r = simulate(s, hello, createStrategy({ ...DEFAULT_PARAMS, paceCoins: pace }));
    line.push(`pace${pace}: ${r.mints} coins net ${sol(r.netPnl)}`);
  }
  const off = simulate(s, hello, createStrategy({ ...DEFAULT_PARAMS, paceCoins: 0 }));
  line.push(`off: ${off.mints} coins net ${sol(off.netPnl)}`);
  console.log(line.join('  |  '));
}
