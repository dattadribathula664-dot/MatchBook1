import { Side, EventType } from './types.js';

/**
 * Mulberry32 deterministic seeded PRNG.
 * Guarantees both Naive and Optimized engines receive the exact same sequence
 * of orders, prices, quantities, and cancellations on every benchmark run.
 */
export function createSeededRng(seed = 42) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic order-event stream generator matching the MatchBook spec:
 *   - 40% limit orders that initially rest
 *   - 30% marketable orders that cross existing resting orders
 *   - 15% cancellations (targeting previously placed resting order IDs)
 *   - 15% additional limit orders
 *
 * Includes:
 *   - Integer price ticks only (never floating point)
 *   - Multiple orders at identical price levels (testing FIFO priority)
 *   - Many distinct price levels (testing AVL tree depth & balancing)
 *   - Large sweep orders consuming multiple resting orders/levels
 *   - Small orders producing partial fills
 */
export function createEventStream({
  totalEvents = 10000,
  targetActiveOrders = 1000,
  seed = 20261227,
  basePrice = 100000,
} = {}) {
  const rng = createSeededRng(seed);

  // Price spread scales with targetActiveOrders so we get both many distinct
  // price levels AND multiple FIFO orders sharing identical prices.
  const maxDistinctHalfSpread = Math.max(50, Math.min(20000, Math.floor(targetActiveOrders * 0.45)));

  const initialRestEnd = Math.floor(totalEvents * 0.40);
  const marketEnd = Math.floor(totalEvents * 0.70);
  const cancelEnd = Math.floor(totalEvents * 0.85);

  // Track candidate order IDs in a bounded ring buffer for cancellations
  // so cancellations actually hit live resting orders at scale without unbounded memory.
  const candidateIds = [];
  let nextOrderId = 1;
  let timestamp = 1;

  // Build deterministic event-kind counts via exact quotas:
  // 40% initial rest, then interleaved 30% marketable, 15% cancel, 15% extra limit
  // (keeping the book close to targetActiveOrders while preserving exact percentages!).
  const restingWarmupCount = Math.min(
    initialRestEnd,
    Math.max(Math.floor(targetActiveOrders * 0.9), Math.floor(totalEvents * 0.20))
  );
  let remainingInitialRest = initialRestEnd - restingWarmupCount;
  let remainingMarket = marketEnd - initialRestEnd;
  let remainingCancel = cancelEnd - marketEnd;
  let remainingExtraLimit = totalEvents - cancelEnd;

  // Reusable event object for zero-allocation streaming at 1M scale
  const evt = {
    category: 'REST', // 'REST' | 'MARKET' | 'CANCEL' | 'EXTRA_LIMIT'
    type: EventType.ADD,
    id: 0,
    side: Side.BUY,
    price: 0,
    qty: 0,
    timestamp: 0,
  };

  function pickCategory(index) {
    if (index < restingWarmupCount) {
      return 'REST';
    }
    const left = remainingInitialRest + remainingMarket + remainingCancel + remainingExtraLimit;
    if (left <= 0) return 'EXTRA_LIMIT';
    let r = Math.floor(rng() * left);
    if (r < remainingInitialRest) {
      remainingInitialRest -= 1;
      return 'REST';
    }
    r -= remainingInitialRest;
    if (r < remainingMarket) {
      remainingMarket -= 1;
      return 'MARKET';
    }
    r -= remainingMarket;
    if (r < remainingCancel) {
      remainingCancel -= 1;
      return 'CANCEL';
    }
    remainingExtraLimit -= 1;
    return 'EXTRA_LIMIT';
  }

  function makeRestingPrice(side) {
    // 35% clustered tightly near the touch (multiple orders at identical prices!)
    // 65% spread across the full half-spread (many distinct price levels!)
    const tight = rng() < 0.35;
    const offset = tight
      ? 1 + Math.floor(rng() * Math.min(12, maxDistinctHalfSpread))
      : 1 + Math.floor(rng() * maxDistinctHalfSpread);
    return side === Side.BUY ? basePrice - offset : basePrice + offset;
  }

  function makeQty(isMarketable) {
    const roll = rng();
    if (isMarketable) {
      if (roll < 0.55) {
        // Small order likely to produce partial fills
        return 1 + Math.floor(rng() * 12);
      }
      if (roll < 0.90) {
        // Medium order
        return 15 + Math.floor(rng() * 45);
      }
      // Large sweep order consuming multiple resting orders & price levels
      return 80 + Math.floor(rng() * 240);
    }
    // Resting limit orders
    if (roll < 0.70) return 10 + Math.floor(rng() * 40);
    return 40 + Math.floor(rng() * 80);
  }

  return {
    totalEvents,
    forEach(callback) {
      for (let i = 0; i < totalEvents; i += 1) {
        const category = pickCategory(i);
        evt.category = category;
        evt.timestamp = timestamp;
        timestamp += 1;

        if (category === 'CANCEL' && candidateIds.length > 0) {
          const pickIdx = Math.floor(rng() * candidateIds.length);
          const cancelId = candidateIds[pickIdx];
          // Remove from candidate pool (swap-pop) so we don't try to cancel same ID repeatedly
          const lastIdx = candidateIds.length - 1;
          candidateIds[pickIdx] = candidateIds[lastIdx];
          candidateIds.pop();

          evt.type = EventType.CANCEL;
          evt.id = cancelId;
          evt.side = Side.BUY;
          evt.price = 0;
          evt.qty = 0;
        } else {
          evt.type = EventType.ADD;
          const id = nextOrderId;
          nextOrderId += 1;
          const side = rng() < 0.5 ? Side.BUY : Side.SELL;
          evt.id = id;
          evt.side = side;

          if (category === 'MARKET') {
            // Aggressive price that crosses resting orders on the opposite side
            const crossDepth = 1 + Math.floor(rng() * Math.min(25, Math.max(5, Math.floor(maxDistinctHalfSpread * 0.25))));
            evt.price = side === Side.BUY ? basePrice + crossDepth : basePrice - crossDepth;
            evt.qty = makeQty(true);
            // If a marketable order partially rests, it could also be cancellable later
            if (evt.qty > 60 && candidateIds.length < targetActiveOrders * 2) {
              candidateIds.push(id);
            }
          } else {
            // Non-crossing resting limit order (strictly inside/at passive side of basePrice)
            evt.price = makeRestingPrice(side);
            evt.qty = makeQty(false);
            candidateIds.push(id);
          }
        }

        callback(evt, i);
      }
    },
  };
}

/**
 * Materializes an event stream as a plain array (convenient for tests & API).
 */
export function generateEvents(config) {
  const events = [];
  const stream = createEventStream(config);
  stream.forEach((evt) => {
    events.push({
      category: evt.category,
      type: evt.type,
      id: evt.id,
      side: evt.side,
      price: evt.price,
      qty: evt.qty,
      timestamp: evt.timestamp,
    });
  });
  return events;
}
