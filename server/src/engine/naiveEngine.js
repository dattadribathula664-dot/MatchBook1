import { Side, validateOrderInput, compareOrdersCanonical } from './types.js';

/**
 * Lightweight deterministic checksum helper (FNV-1a 32-bit mixing)
 * so we can verify exact trade-log equality even across 1M+ events
 * without keeping millions of trade objects in memory.
 */
function mixHash(hash, value) {
  let h = hash | 0;
  h ^= value | 0;
  h = Math.imul(h, 0x01000193);
  return h >>> 0;
}

/**
 * Naive Array/List Scan Matching Engine.
 *
 * Stores resting BUY and SELL orders in plain JavaScript arrays.
 * Every match scans the entire opposite-side array to find the best
 * compatible price and earliest timestamp.
 *
 * Complexity (N = resting orders, F = resting orders filled by incoming order):
 *   - Add resting order:        O(1)
 *   - Find best opposite price: O(N)
 *   - Match incoming order:     O(N * F) worst case
 *   - Cancel by order ID:       O(N)
 *   - Get best bid/ask:         O(N)
 *   - Auxiliary space:          O(N)
 */
export class NaiveMatchingEngine {
  constructor(options = {}) {
    this.recordTrades = options.recordTrades ?? true;
    this.reset();
  }

  reset() {
    this.bids = [];
    this.asks = [];
    this.trades = [];
    this.nextSeq = 1;
    this.stats = {
      ordersSubmitted: 0,
      tradesExecuted: 0,
      partialFills: 0,
      cancellations: 0,
      failedCancellations: 0,
      totalVolumeTraded: 0,
      maxActiveOrders: 0,
      tradeChecksum: 2166136261,
    };
  }

  _updateMaxActive() {
    const active = this.bids.length + this.asks.length;
    if (active > this.stats.maxActiveOrders) {
      this.stats.maxActiveOrders = active;
    }
  }

  _findBestCompatibleIndex(side, limitPrice) {
    if (side === Side.BUY) {
      // Looking for lowest-priced SELL <= limitPrice, earliest timestamp on tie
      let bestIdx = -1;
      let bestPrice = Infinity;
      let bestTs = Infinity;
      const arr = this.asks;
      for (let i = 0; i < arr.length; i += 1) {
        const order = arr[i];
        if (order.price <= limitPrice) {
          if (
            order.price < bestPrice ||
            (order.price === bestPrice && order.timestamp < bestTs)
          ) {
            bestPrice = order.price;
            bestTs = order.timestamp;
            bestIdx = i;
          }
        }
      }
      return bestIdx;
    }

    // Looking for highest-priced BUY >= limitPrice, earliest timestamp on tie
    let bestIdx = -1;
    let bestPrice = -1;
    let bestTs = Infinity;
    const arr = this.bids;
    for (let i = 0; i < arr.length; i += 1) {
      const order = arr[i];
      if (order.price >= limitPrice) {
        if (
          order.price > bestPrice ||
          (order.price === bestPrice && order.timestamp < bestTs)
        ) {
          bestPrice = order.price;
          bestTs = order.timestamp;
          bestIdx = i;
        }
      }
    }
    return bestIdx;
  }

  _removeAt(arr, idx) {
    const lastIdx = arr.length - 1;
    if (idx !== lastIdx) {
      arr[idx] = arr[lastIdx];
    }
    arr.pop();
  }

  /**
   * Submits a limit order. Assumes caller validated or passes valid integer ticks.
   * For hot benchmark loops, `skipValidation: true` may be passed via constructor or arg.
   */
  addOrder(input, skipValidation = false) {
    if (!skipValidation) {
      validateOrderInput(input);
    }

    const id = input.id;
    const side = input.side;
    const price = input.price;
    let remainingQty = input.qty;
    const timestamp = input.timestamp !== undefined ? input.timestamp : this.nextSeq++;
    if (timestamp >= this.nextSeq) {
      this.nextSeq = timestamp + 1;
    }

    this.stats.ordersSubmitted += 1;
    const executedTrades = this.recordTrades ? [] : null;
    const oppositeArr = side === Side.BUY ? this.asks : this.bids;
    let fillsCount = 0;

    while (remainingQty > 0) {
      const bestIdx = this._findBestCompatibleIndex(side, price);
      if (bestIdx === -1) break;

      const resting = oppositeArr[bestIdx];
      const fillQty = remainingQty < resting.qty ? remainingQty : resting.qty;
      const tradePrice = resting.price; // Execute at resting (maker) order's price

      remainingQty -= fillQty;
      resting.qty -= fillQty;
      fillsCount += 1;

      const restingPartial = resting.qty > 0;
      const incomingPartial = remainingQty > 0;

      if (restingPartial) {
        this.stats.partialFills += 1;
      }

      this.stats.tradesExecuted += 1;
      this.stats.totalVolumeTraded += fillQty;

      // Update rolling trade checksum
      let h = this.stats.tradeChecksum;
      h = mixHash(h, typeof resting.id === 'number' ? resting.id : hashString(String(resting.id)));
      h = mixHash(h, typeof id === 'number' ? id : hashString(String(id)));
      h = mixHash(h, tradePrice);
      h = mixHash(h, fillQty);
      this.stats.tradeChecksum = h;

      if (this.recordTrades) {
        const trade = {
          tradeId: this.stats.tradesExecuted,
          buyOrderId: side === Side.BUY ? id : resting.id,
          sellOrderId: side === Side.SELL ? id : resting.id,
          makerOrderId: resting.id,
          takerOrderId: id,
          makerSide: resting.side,
          price: tradePrice,
          qty: fillQty,
          timestamp,
          restingPartialFill: restingPartial,
          incomingPartialFill: incomingPartial,
        };
        executedTrades.push(trade);
        this.trades.push(trade);
      }

      if (resting.qty === 0) {
        this._removeAt(oppositeArr, bestIdx);
      }
    }

    let rested = false;
    if (remainingQty > 0) {
      const order = {
        id,
        side,
        price,
        qty: remainingQty,
        origQty: input.qty,
        timestamp,
      };
      if (side === Side.BUY) {
        this.bids.push(order);
      } else {
        this.asks.push(order);
      }
      rested = true;
      this._updateMaxActive();
    }

    return {
      orderId: id,
      trades: executedTrades,
      fillsCount,
      remainingQty,
      rested,
    };
  }

  cancelOrder(orderId) {
    for (let i = 0; i < this.bids.length; i += 1) {
      if (this.bids[i].id === orderId) {
        this._removeAt(this.bids, i);
        this.stats.cancellations += 1;
        return true;
      }
    }
    for (let i = 0; i < this.asks.length; i += 1) {
      if (this.asks[i].id === orderId) {
        this._removeAt(this.asks, i);
        this.stats.cancellations += 1;
        return true;
      }
    }
    this.stats.failedCancellations += 1;
    return false;
  }

  getBestBid() {
    if (this.bids.length === 0) return null;
    let best = -1;
    for (let i = 0; i < this.bids.length; i += 1) {
      if (this.bids[i].price > best) best = this.bids[i].price;
    }
    return best;
  }

  getBestAsk() {
    if (this.asks.length === 0) return null;
    let best = Infinity;
    for (let i = 0; i < this.asks.length; i += 1) {
      if (this.asks[i].price < best) best = this.asks[i].price;
    }
    return best;
  }

  getActiveOrderCount() {
    return this.bids.length + this.asks.length;
  }

  /**
   * Returns all resting orders in canonical price-time priority order
   * (used for parity verification against the optimized engine).
   */
  getCanonicalBookState() {
    const all = [...this.bids, ...this.asks].map((o) => ({
      id: o.id,
      side: o.side,
      price: o.price,
      qty: o.qty,
      timestamp: o.timestamp,
    }));
    all.sort(compareOrdersCanonical);
    return all;
  }

  getDepthSnapshot(levelsLimit = 15) {
    const bidMap = new Map();
    for (const o of this.bids) {
      const entry = bidMap.get(o.price) || { price: o.price, totalQty: 0, orderCount: 0 };
      entry.totalQty += o.qty;
      entry.orderCount += 1;
      bidMap.set(o.price, entry);
    }
    const askMap = new Map();
    for (const o of this.asks) {
      const entry = askMap.get(o.price) || { price: o.price, totalQty: 0, orderCount: 0 };
      entry.totalQty += o.qty;
      entry.orderCount += 1;
      askMap.set(o.price, entry);
    }

    const bids = [...bidMap.values()].sort((a, b) => b.price - a.price).slice(0, levelsLimit);
    const asks = [...askMap.values()].sort((a, b) => a.price - b.price).slice(0, levelsLimit);
    const bestBid = bids.length > 0 ? bids[0].price : null;
    const bestAsk = asks.length > 0 ? asks[0].price : null;

    return {
      bestBid,
      bestAsk,
      spread: bestBid !== null && bestAsk !== null ? bestAsk - bestBid : null,
      bids,
      asks,
      activeOrders: this.getActiveOrderCount(),
      bidLevels: bidMap.size,
      askLevels: askMap.size,
    };
  }
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
