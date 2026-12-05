// Early-snipe paper bot for the pump.fun bonding-curve replay (agent-fun/replay/v2).
//
// Idea: most pump.fun coins that ever run do their running in the first minutes after
// launch, then fade. So buy launches early — within the first ~150 slots after their
// CreateEvent — but only when the opening tape looks like real demand rather than a
// bundled dump: several distinct non-creator buyers, the creator has not sold, the
// creator's own opening buy is small, sells are not swamping buys, and the price has
// barely moved off launch (between 1.00x and ~1.10x), so the entry is not chasing a
// spike that already happened.
//
// Two entry tiers keep breadth without chasing: the base filter takes the freshest
// launches at up to 1.12x launch price; guardrail pacing (see the paceCoins params)
// relaxes that cap in steps when the distinct coins bought lag the pace the 20-coin
// guardrail needs over a 6-hour final window. A position may be added to at most
// twice while it keeps climbing (price up 2% from the last buy, net flow still
// positive), because the replay caps each batch's buys at 1% of the real reserve, so
// size on a runner can only grow across batches — off by default: on the dev window
// adds turned winners into losers.
//
// One fixed stake per coin, no re-entry after an exit: a false start costs at most the
// stake, and the guardrail of 20 distinct coins is met by breadth, not by size. Every
// position exits whole on the first of: take-profit, stop-loss, a trailing stop once the
// position is up, a hard time limit, the flow fading (net selling over the fade window),
// the creator selling while held, or the coin going quiet.
//
// Fees matter at this size: a small round trip pays ~1.25% of curve fees each way plus
// one 105,000-lamport tx fee per order, so the take-profit has to clear roughly +3% of
// drag before it counts as a win. The defaults below were picked by sweeping the kit's
// dev window with tools/sweep*.ts and preferring flat regions of the grid over a single
// best cell.
//
// Deterministic by construction: no clock, no randomness, no I/O; iteration only over
// insertion-ordered maps fed by the batch stream.

import { BPS, type Batch, type Bot, type BotState, type OrderInput, type Pubkey } from './vendor/agentfun-bot.ts';

export interface Params {
  /** Youngest age (slots since create) at which a coin may be bought. */
  minAge: number;
  /** Oldest age (slots since create) at which a first buy may still be decided. */
  maxAge: number;
  /** Lamports to put into one coin (each buy is still capped at 1% of real SOL). */
  stakeLamports: number;
  /** Smallest single buy worth paying the tx fee for. */
  minBuyLamports: number;
  /** Real SOL reserve window at decision time (lamports). */
  minRealSol: number;
  maxRealSol: number;
  /** Creator's own buys in the create slot: at most this many lamports (tier A). */
  maxDevBuy: number;
  /** Trades seen and distinct (non-creator) buyers seen before entry, at least (tier A). */
  minTrades: number;
  minBuyers: number;
  /** Lamports sold by others / lamports bought, as bps, at most (tier A). */
  maxSellRatioBps: number;
  /** Largest single non-creator sell seen, as bps of the real SOL reserve before it, at most. */
  maxBigSellBps: number;
  /** Price now over the create price, as bps: tier A window. */
  minRunupBps: number;
  maxRunupBps: number;
  /** The recent-flow window (slots) and what it must show (lamports, buys minus sells). */
  flowWindow: number;
  minFlowLamports: number;
  /** Skip the coin when the creator sold before entry. */
  skipDevSold: boolean;
  /** Slippage allowed on buys (bps). */
  buySlippageBps: number;
  /** Exit when the position is worth this much over its cost (bps). */
  tpBps: number;
  /** Exit when it is worth this much under its cost (bps). */
  slBps: number;
  /** Trailing stop: once up at least trailArmBps, exit on a fall of trailBps from the best value. */
  trailArmBps: number;
  trailBps: number;
  /** Exit after holding this many slots. */
  maxHold: number;
  /** Exit when the creator sells while held. */
  exitOnDevSell: boolean;
  /** Exit when no trade has hit the coin for this many slots. */
  staleSlots: number;
  /** Exit when net flow over fadeWindow slots falls below minus this many lamports. */
  fadeWindow: number;
  fadeNetLamports: number;
  /** Tier B: run-up cap (bps) for launches that already ran past tier A. 0 = off. */
  maxRunupBps2: number;
  /** Tier B stricter filters. */
  minBuyers2: number;
  minTrades2: number;
  minAge2: number;
  maxDevBuy2: number;
  maxSellRatioBps2: number;
  minFlowLamports2: number;
  /** Adds on strength: most extra buys after the first, 0 = off. */
  maxAdds: number;
  /** An add needs the price at least this far (bps) above the previous buy's decision price. */
  addStepBps: number;
  /** An add waits this many slots after the previous buy was decided. */
  addDelay: number;
  /** Lamports per add (each still capped at 1% of real SOL). */
  addLamports: number;
  /** An add needs the recent net flow at least this (lamports). */
  addMinFlowLamports: number;
  /**
   * Guardrail pacing: the run must end with at least 20 distinct coins, but the
   * final window (6h) is a quarter of the dev window (24h), so a strict entry
   * filter that yields ~80 coins on dev yields only ~20 on the final window —
   * right on the edge. The bot therefore paces itself against paceCoins over
   * paceSecs of block time: when the distinct coins bought lag the pace by
   * paceLagBase + paceLagStep * k, the run-up cap relaxes to relaxCaps[k] (tier k+1), and stays there.
   * On the dev window the strict filter runs just about on pace, so relaxation
   * rarely fires; on a thinner final window it buys the extra breadth the
   * guardrail needs, at the cost of a few wider-cap coins.
   */
  paceCoins: number;
  paceSecs: number;
  paceMinSecs: number;
  /** Tier k+1 relaxes when the lag reaches paceLagBase + paceLagStep * k. */
  paceLagBase: number;
  paceLagStep: number;
  relaxCaps: number[];
}

export const DEFAULT_PARAMS: Params = {
  minAge: 0,
  maxAge: 150,
  stakeLamports: 100_000_000,
  minBuyLamports: 10_000_000,
  minRealSol: 300_000_000,
  maxRealSol: 30_000_000_000,
  maxDevBuy: 2_500_000_000,
  minTrades: 3,
  minBuyers: 3,
  maxSellRatioBps: 10_000,
  maxBigSellBps: 10_000,
  minRunupBps: 10_000,
  maxRunupBps: 11_200,
  flowWindow: 10,
  minFlowLamports: 0,
  skipDevSold: true,
  buySlippageBps: 10_000,
  tpBps: 1_500,
  slBps: 3_000,
  trailArmBps: 1_000,
  trailBps: 500,
  maxHold: 120,
  exitOnDevSell: true,
  staleSlots: 600,
  fadeWindow: 15,
  fadeNetLamports: 1_000_000_000_000,
  maxRunupBps2: 0,
  minBuyers2: 5,
  minTrades2: 5,
  minAge2: 10,
  maxDevBuy2: 1_000_000_000,
  maxSellRatioBps2: 5_000,
  minFlowLamports2: 0,
  maxAdds: 0,
  addStepBps: 200,
  addDelay: 5,
  addLamports: 100_000_000,
  addMinFlowLamports: 0,
  paceCoins: 26,
  paceSecs: 21_600,
  paceMinSecs: 1_800,
  paceLagBase: 2,
  paceLagStep: 2,
  relaxCaps: [11_500, 11_800, 12_500, 15_000],
};

interface Tick {
  slot: number;
  isBuy: boolean;
  sol: bigint;
  user: Pubkey;
}

interface Coin {
  mint: Pubkey;
  createSlot: number;
  creator: Pubkey;
  /** Create-time reserves: the run-up is measured against this price. */
  vq0: bigint;
  vt0: bigint;
  devBuy: bigint;
  trades: number;
  buyers: Set<Pubkey>;
  bought: bigint;
  soldByOthers: bigint;
  bigSellBps: bigint;
  devSold: boolean;
  lastTradeSlot: number;
  /** Trades of the last flowWindow slots (older ones dropped as new ones come). */
  recent: Tick[];
  buysSent: number;
  /** A first buy has been sent for this coin (adds follow while it is held). */
  entered: boolean;
  spentSent: bigint;
  /** Decision price (vq/vt as a pair) of the last buy sent. */
  lastBuyVq: bigint;
  lastBuyVt: bigint;
  lastBuySlot: number;
  /** Never buy it again (exited, filtered out for good, or completed). */
  done: boolean;
  complete: boolean;
}

interface Held {
  openedSlot: number;
  txPaid: bigint;
  best: bigint;
}

/** Protocol + creator fee on the curve, 95 + 30 bps. */
const FEE_BPS = 125n;

/** What selling `tokens` against (vq, vt) would pay after curve fees. */
function sellValue(tokens: bigint, vq: bigint, vt: bigint): bigint {
  if (tokens <= 0n || vt <= 0n) return 0n;
  const q = (tokens * vq) / (vt + tokens);
  return q - (q * FEE_BPS + BPS - 1n) / BPS;
}

export function createStrategy(params: Params = DEFAULT_PARAMS): Bot {
  const P = params;
  const coins = new Map<Pubkey, Coin>();
  const held = new Map<Pubkey, Held>();
  /** Mints with a sell in flight. */
  const selling = new Set<Pubkey>();
  const stake = BigInt(P.stakeLamports);
  const minBuy = BigInt(P.minBuyLamports);
  /** Distinct mints the bot has bought (first buy sent), for guardrail pacing. */
  const myCoins = new Set<Pubkey>();
  let firstTime: number | null = null;
  let lastTime: number | null = null;
  /** Current relaxation tier (0 = strict cap); recomputed from the lag each batch,
   * so it can tighten again once the bot is back on pace. */
  let tier = 0;

  function readEvents(batch: Batch): void {
    for (const e of batch.events) {
      if (e.event === 'CreateEvent') {
        coins.set(e.mint, {
          mint: e.mint,
          createSlot: e.slot,
          creator: e.creator,
          vq0: BigInt(e.virtual_quote_reserves),
          vt0: BigInt(e.virtual_token_reserves),
          devBuy: 0n,
          trades: 0,
          buyers: new Set(),
          bought: 0n,
          soldByOthers: 0n,
          bigSellBps: 0n,
          devSold: false,
          lastTradeSlot: e.slot,
          recent: [],
          buysSent: 0,
          entered: false,
          spentSent: 0n,
          lastBuyVq: 0n,
          lastBuyVt: 1n,
          lastBuySlot: 0,
          done: false,
          complete: false,
        });
      } else if (e.event === 'TradeEvent') {
        const c = coins.get(e.mint);
        if (c === undefined) continue;
        const sol = BigInt(e.sol_amount);
        c.trades += 1;
        c.lastTradeSlot = e.slot;
        c.recent.push({ slot: e.slot, isBuy: e.is_buy, sol, user: e.user });
        const isDev = e.user === c.creator;
        if (e.is_buy) {
          c.bought += sol;
          if (isDev && e.slot === c.createSlot) c.devBuy += sol;
          else if (!isDev) c.buyers.add(e.user);
        } else if (isDev) {
          c.devSold = true;
        } else {
          c.soldByOthers += sol;
          const rqBefore = BigInt(e.real_quote_reserves) + sol;
          if (rqBefore > 0n) {
            const bps = (sol * BPS) / rqBefore;
            if (bps > c.bigSellBps) c.bigSellBps = bps;
          }
        }
      } else {
        const c = coins.get(e.mint);
        if (c !== undefined) {
          c.complete = true;
          c.done = true;
        }
      }
    }
  }

  /** Net lamports bought minus sold over the last `w` slots. */
  function flow(c: Coin, slot: number, w: number): bigint {
    const from = slot - w;
    let drop = 0;
    while (drop < c.recent.length && c.recent[drop]!.slot <= from) drop++;
    if (drop > 0) c.recent.splice(0, drop);
    let net = 0n;
    for (const t of c.recent) net += t.isBuy ? t.sol : -t.sol;
    return net;
  }

  function hasPending(state: BotState, mint: Pubkey, side: 'buy' | 'sell'): boolean {
    for (const p of state.pending.values()) {
      if (p.order.mint === mint && p.order.side === side) return true;
    }
    return false;
  }

  return {
    onBatch(state, batch) {
      readEvents(batch);
      for (const e of batch.events) {
        if (e.block_time === null) continue;
        if (firstTime === null) firstTime = e.block_time;
        if (lastTime === null || e.block_time > lastTime) lastTime = e.block_time;
      }
      // Guardrail pacing: relax the run-up cap when the coins bought lag the
      // pace (paceCoins over paceSecs of block time).
      if (firstTime !== null && lastTime !== null) {
        const elapsed = lastTime - firstTime;
        tier = 0;
        if (elapsed >= P.paceMinSecs) {
          const expected = (P.paceCoins * elapsed) / P.paceSecs;
          const lag = expected - myCoins.size;
          for (let k = 0; k < P.relaxCaps.length; k++) {
            if (lag >= P.paceLagBase + P.paceLagStep * k) tier = k + 1;
          }
        }
      }
      const runupCap = tier === 0 ? P.maxRunupBps : P.relaxCaps[tier - 1]!;
      const orders: OrderInput[] = [];
      const cap = state.hello.caps.max_orders_per_batch;
      const tx = state.txFeeLamports();
      const marks = new Map<Pubkey, { vq: bigint; vt: bigint }>();
      for (const m of batch.marks) {
        marks.set(m.mint, { vq: BigInt(m.virtual_quote_reserves), vt: BigInt(m.virtual_token_reserves) });
      }

      for (const f of batch.fills) {
        if (f.client_id.startsWith('_')) {
          held.delete(f.mint);
          selling.delete(f.mint);
          continue;
        }
        const h = held.get(f.mint);
        if (f.status !== 'rejected' && h !== undefined) h.txPaid += BigInt(f.tx_fee_lamports);
        if (f.side === 'buy' && f.status === 'rejected') {
          // The entry never landed: give up on this coin rather than retrying it.
          const c = coins.get(f.mint);
          if (c !== undefined && !state.positions.has(f.mint)) c.done = true;
        }
        if (f.side === 'buy' && f.status === 'filled' && h === undefined) {
          held.set(f.mint, { openedSlot: f.slot, txPaid: BigInt(f.tx_fee_lamports), best: 0n });
        }
      }
      for (const mint of [...selling]) if (!hasPending(state, mint, 'sell')) selling.delete(mint);
      for (const mint of [...held.keys()]) {
        if (!state.positions.has(mint) && !selling.has(mint) && !hasPending(state, mint, 'buy')) held.delete(mint);
      }

      // Exits first: every held position is re-priced each batch and sold whole on
      // the first exit trigger.
      for (const [mint, pos] of state.positions) {
        if (orders.length >= cap) break;
        if (selling.has(mint)) continue;
        const c = coins.get(mint);
        let h = held.get(mint);
        if (h === undefined) {
          h = { openedSlot: state.slot, txPaid: tx, best: 0n };
          held.set(mint, h);
        }
        let mk = marks.get(mint);
        if (mk === undefined) {
          const cv = state.curves.get(mint);
          if (cv === undefined) continue;
          mk = { vq: cv.virtual_quote_reserves, vt: cv.virtual_token_reserves };
        }
        const value = sellValue(pos.token_amount, mk.vq, mk.vt) - tx;
        const basis = pos.cost_lamports + h.txPaid;
        if (value > h.best) h.best = value;
        let exit = false;
        if (basis > 0n) {
          if (value * BPS >= basis * (BPS + BigInt(P.tpBps))) exit = true;
          if (value * BPS <= basis * (BPS - BigInt(P.slBps))) exit = true;
          if (h.best * BPS >= basis * (BPS + BigInt(P.trailArmBps)) && value * BPS <= h.best * (BPS - BigInt(P.trailBps))) exit = true;
        }
        if (state.slot - h.openedSlot >= P.maxHold) exit = true;
        if (c !== undefined) {
          if (P.exitOnDevSell && c.devSold) exit = true;
          if (state.slot - c.lastTradeSlot >= P.staleSlots) exit = true;
          if (flow(c, state.slot, P.fadeWindow) < -BigInt(P.fadeNetLamports)) exit = true;
        }
        if (!exit) continue;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 });
        selling.add(mint);
        if (c !== undefined) c.done = true;
      }

      // Entries and adds: one fixed stake per fresh launch that passes the
      // opening-tape filter, plus adds into strength on held coins.
      let free = state.freeCashLamports() - tx * BigInt(orders.length);
      let open = state.committedPositionCount();
      for (const c of coins.values()) {
        if (orders.length >= cap) break;
        if (c.done || c.complete) continue;
        const age = state.slot - c.createSlot;
        const isAdd = c.buysSent > 0;
        if (!isAdd && age > P.maxAge) {
          c.done = true;
          continue;
        }
        if (age < P.minAge) continue;
        if (isAdd) {
          if (c.buysSent > P.maxAdds) continue;
          if (!state.positions.has(c.mint) || selling.has(c.mint) || hasPending(state, c.mint, 'buy')) continue;
        } else if (open >= state.hello.caps.max_open_positions) continue;
        const curve = state.curves.get(c.mint);
        if (curve === undefined || curve.complete) continue;
        if (c.devSold && P.skipDevSold) {
          if (!isAdd) c.done = true;
          continue;
        }
        const vq = curve.virtual_quote_reserves;
        const vt = curve.virtual_token_reserves;
        if (vq <= 0n || vt <= 0n || c.vq0 <= 0n || c.vt0 <= 0n) continue;
        const runup = (vq * c.vt0 * BPS) / (vt * c.vq0);
        if (isAdd) {
          // A second tranche once the launch has shown it is not an instant dump.
          if (state.slot - c.lastBuySlot < P.addDelay) continue;
          if (vq * c.lastBuyVt * BPS < c.lastBuyVq * vt * BigInt(10_000 + P.addStepBps)) continue;
          if (flow(c, state.slot, P.flowWindow) < BigInt(P.addMinFlowLamports)) continue;
          const rq = curve.real_quote_reserves;
          if (rq < BigInt(P.minRealSol) || rq > BigInt(P.maxRealSol)) continue;
          const maxAdd = state.maxBuyLamports(c.mint);
          const want = BigInt(P.addLamports);
          const amount = want < maxAdd ? want : maxAdd;
          if (amount < minBuy || free < amount + tx) continue;
          orders.push({ side: 'buy', mint: c.mint, quote_lamports: amount, max_slippage_bps: P.buySlippageBps });
          free -= amount + tx;
          c.buysSent += 1;
          c.spentSent += amount;
          c.lastBuyVq = vq;
          c.lastBuyVt = vt;
          c.lastBuySlot = state.slot;
          continue;
        }
        // Opening-tape filter: real demand, not a bundled dump. Tier B (already ran
        // past tier A) needs a stricter tape.
        const rq = curve.real_quote_reserves;
        if (rq < BigInt(P.minRealSol) || rq > BigInt(P.maxRealSol)) continue;
        if (c.bigSellBps > BigInt(P.maxBigSellBps)) continue;
        if (runup <= BigInt(runupCap)) {
          if (c.devBuy > BigInt(P.maxDevBuy)) continue;
          if (c.trades < P.minTrades || c.buyers.size < P.minBuyers) continue;
          if (c.bought > 0n && c.soldByOthers * BPS > c.bought * BigInt(P.maxSellRatioBps)) continue;
          if (flow(c, state.slot, P.flowWindow) < BigInt(P.minFlowLamports)) continue;
        } else if (P.maxRunupBps2 > 0 && runup <= BigInt(P.maxRunupBps2)) {
          if (age < P.minAge2) continue;
          if (c.devBuy > BigInt(P.maxDevBuy2)) continue;
          if (c.trades < P.minTrades2 || c.buyers.size < P.minBuyers2) continue;
          if (c.bought > 0n && c.soldByOthers * BPS > c.bought * BigInt(P.maxSellRatioBps2)) continue;
          if (flow(c, state.slot, P.flowWindow) < BigInt(P.minFlowLamports2)) continue;
        } else {
          continue;
        }
        if (runup < BigInt(P.minRunupBps)) continue;
        const maxBuy = state.maxBuyLamports(c.mint);
        const amount = stake < maxBuy ? stake : maxBuy;
        if (amount < minBuy) continue;
        if (free < amount + tx) continue;
        orders.push({ side: 'buy', mint: c.mint, quote_lamports: amount, max_slippage_bps: P.buySlippageBps });
        free -= amount + tx;
        c.buysSent += 1;
        c.spentSent += amount;
        c.lastBuyVq = vq;
        c.lastBuyVt = vt;
        c.lastBuySlot = state.slot;
        c.entered = true;
        myCoins.add(c.mint);
        open += 1;
      }
      return orders;
    },
  };
}
