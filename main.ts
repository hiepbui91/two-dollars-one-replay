// Two Dollars, One Replay: an early-snipe paper bot for the pump.fun replay.
//
// The grader runs `node /bot/main.ts`. The strategy lives in strategy.ts; the
// protocol shim is the kit's sdk/ts file, vendored byte for byte in vendor/.

import { runBot } from './vendor/agentfun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
