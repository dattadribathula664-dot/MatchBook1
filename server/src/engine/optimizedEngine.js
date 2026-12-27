import { AvlTree } from './avlTree.js';
import { FifoQueue } from './fifoQueue.js';
import { Side, validateOrderInput, compareOrdersCanonical } from './types.js';

function mixHash(hash, value) {
  let h = hash | 0;
  h ^= value | 0;
  h = Math.imul(h, 0x01000193);
  return h >>> 0;
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

class PriceLevel {
  constructor(price) {
    this.price = price;
    this.queue = new FifoQueue();
    this.totalQty = 0;
  }
}

/**
 * Optimized Price-Time Priority Matching Engine.
 *
 * Data Structures:
 *   1. Two self-balancing AVL Trees (bids, asks) keyed by integer price ticks.
 *   2. Each price-level node stores a Doubly-Linked List FIFO Queue of orders
 *      sharing that price, plus cached `totalQty`.
 *   3. Hash Map (`Map<orderId, orderNode>`) for O(1) lookup and O(1) mid-queue
 *      removal (plus O(log P) tree delete only when a price level becomes empty).
 *   4. Cached `bestBidLevel` (highest bid) and `bestAskLevel` (lowest ask) for
 *      O(1) top-of-book retrieval.
 *
 * Complexity (N = resting orders, P = distinct price levels, F = fills, L = levels consumed):
 *   - Add resting order:        O(log P) (O(1) if price level already exists)
 *   - Find best opposite price: O(1) cached / O(log P) tree min/max
 *   - Match incoming order:     O(log P + F + L)
 *   - Cancel by order ID:       O(1) lookup + O(1) queue unlink + O(log P) if level empties
 *   - Get best bid/ask:         O(1) cached
 *   - Auxiliary space:          O(N + P)
 */
export class OptimizedMatchingEngine {
  constructor(options = {}) {
    this.recordTrades = options.recordTrades ?? true;
    this.reset();
  }

  reset() {
    this.bids = new AvlTree(); // Ordered by price; best bid = max
    this.asks = new AvlTree(); // Ordered by price; best ask = min
    this.orders = new Map();   // orderId -> orderNode
    this.bestBidLevel = null;  // Cached highest bid PriceLevel
    this.bestAskLevel = null;  // Cached lowest ask PriceLevel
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
    const active = this.orders.size;
    if (active > this.stats.maxActiveOrders) {
      this.stats.maxActiveOrders = active;
    }
  }

  _addRestingOrder(orderNode) {
    const isBuy = orderNode.side === Side.BUY;
    const tree = isBuy ? this.bids : this.asks;

    let level = tree.find(orderNode.price);
    if (level === null) {
      level = new PriceLevel(orderNode.price);
      tree.insert(orderNode.price, level);
      if (isBuy) {
        if (this.bestBidLevel === null || level.price > this.bestBidLevel.price) {
          this.bestBidLevel = level;
        }
      } else {
        if (this.bestAskLevel === null || level.price < this.bestAskLevel.price) {
          this.bestAskLevel = level;
        }
      }
    }

    orderNode.level = level;
    level.queue.enqueue(orderNode);
    level.totalQty += orderNode.qty;
    this.orders.set(orderNode.id, orderNode);
    this._updateMaxActive();
  }

  _removeEmptyLevel(side, level) {
    if (side === Side.BUY) {
      this.bids.delete(level.price);
      if (this.bestBidLevel === level) {
        this.bestBidLevel = this.bids.findMax();
      }
    } else {
      this.asks.delete(level.price);
      if (this.bestAskLevel === level) {
        this.bestAskLevel = this.asks.findMin();
      }
    }
  }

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
    const isBuy = side === Side.BUY;
    const oppositeSide = isBuy ? Side.SELL : Side.BUY;
    let fillsCount = 0;
    let levelsConsumed = 0;

    while (remainingQty > 0) {
      const bestLevel = isBuy ? this.bestAskLevel : this.bestBidLevel;
      if (bestLevel === null) break;

      // Price compatibility check: BUY matches SELL when buyPrice >= sellPrice
      if (isBuy ? price < bestLevel.price : price > bestLevel.price) {
        break;
      }

      const resting = bestLevel.queue.peek();
      const fillQty = remainingQty < resting.qty ? remainingQty : resting.qty;
      const tradePrice = resting.price; // Resting (maker) price

      remainingQty -= fillQty;
      resting.qty -= fillQty;
      bestLevel.totalQty -= fillQty;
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
          buyOrderId: isBuy ? id : resting.id,
          sellOrderId: isBuy ? resting.id : id,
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
        bestLevel.queue.dequeue();
        this.orders.delete(resting.id);
        resting.level = null;
        if (bestLevel.queue.size === 0) {
          this._removeEmptyLevel(oppositeSide, bestLevel);
          levelsConsumed += 1;
        }
      }
    }

    let rested = false;
    if (remainingQty > 0) {
      const orderNode = {
        id,
        side,
        price,
        qty: remainingQty,
        origQty: input.qty,
        timestamp,
        prev: null,
        next: null,
        level: null,
      };
      this._addRestingOrder(orderNode);
      rested = true;
    }

    return {
      orderId: id,
      trades: executedTrades,
      fillsCount,
      levelsConsumed,
      remainingQty,
      rested,
    };
  }

  /**
   * Cancels an order in O(1) lookup + O(1) doubly-linked list unlink,
   * and O(log P) AVL delete only if that price level becomes empty.
   */
  cancelOrder(orderId) {
    const node = this.orders.get(orderId);
    if (node === undefined) {
      this.stats.failedCancellations += 1;
      return false;
    }

    const level = node.level;
    level.queue.remove(node);
    level.totalQty -= node.qty;
    node.level = null;
    this.orders.delete(orderId);

    if (level.queue.size === 0) {
      this._removeEmptyLevel(node.side, level);
    }

    this.stats.cancellations += 1;
    return true;
  }

  getBestBid() {
    return this.bestBidLevel !== null ? this.bestBidLevel.price : null;
  }

  getBestAsk() {
    return this.bestAskLevel !== null ? this.bestAskLevel.price : null;
  }

  getActiveOrderCount() {
    return this.orders.size;
  }

  getBookStats() {
    return {
      activeOrders: this.orders.size,
      bidLevels: this.bids.size,
      askLevels: this.asks.size,
      bidTreeHeight: this.bids.height(),
      askTreeHeight: this.asks.height(),
      bestBid: this.getBestBid(),
      bestAsk: this.getBestAsk(),
    };
  }

  /**
   * Returns top-K bid and ask levels directly from the AVL trees in O(log P + K).
   * No sorting required!
   */
  getDepthSnapshot(levelsLimit = 15) {
    const bidLevels = this.bids.reverseInOrder(levelsLimit);
    const askLevels = this.asks.inOrder(levelsLimit);

    const bids = bidLevels.map((lvl) => ({
      price: lvl.price,
      totalQty: lvl.totalQty,
      orderCount: lvl.queue.size,
    }));
    const asks = askLevels.map((lvl) => ({
      price: lvl.price,
      totalQty: lvl.totalQty,
      orderCount: lvl.queue.size,
    }));

    const bestBid = this.getBestBid();
    const bestAsk = this.getBestAsk();

    return {
      bestBid,
      bestAsk,
      spread: bestBid !== null && bestAsk !== null ? bestAsk - bestBid : null,
      bids,
      asks,
      activeOrders: this.orders.size,
      bidLevels: this.bids.size,
      askLevels: this.asks.size,
      bidTreeHeight: this.bids.height(),
      askTreeHeight: this.asks.height(),
    };
  }

  /**
   * Returns resting orders ordered by price-time priority for the UI inspector.
   */
  getRestingOrders(limit = 60) {
    const out = [];
    const bidLevels = this.bids.reverseInOrder(limit);
    for (const lvl of bidLevels) {
      let cur = lvl.queue.head;
      while (cur !== null && out.length < limit) {
        out.push({
          id: cur.id,
          side: cur.side,
          price: cur.price,
          qty: cur.qty,
          origQty: cur.origQty,
          timestamp: cur.timestamp,
        });
        cur = cur.next;
      }
      if (out.length >= limit) break;
    }

    const askOut = [];
    const askLevels = this.asks.inOrder(limit);
    for (const lvl of askLevels) {
      let cur = lvl.queue.head;
      while (cur !== null && askOut.length < limit) {
        askOut.push({
          id: cur.id,
          side: cur.side,
          price: cur.price,
          qty: cur.qty,
          origQty: cur.origQty,
          timestamp: cur.timestamp,
        });
        cur = cur.next;
      }
      if (askOut.length >= limit) break;
    }

    return { bids: out, asks: askOut };
  }

  /**
   * Canonical full order-book dump used for parity verification with Naive engine.
   */
  getCanonicalBookState() {
    const all = [];
    for (const node of this.orders.values()) {
      all.push({
        id: node.id,
        side: node.side,
        price: node.price,
        qty: node.qty,
        timestamp: node.timestamp,
      });
    }
    all.sort(compareOrdersCanonical);
    return all;
  }

  verifyInvariants() {
    const bidCheck = this.bids.verifyInvariants();
    if (!bidCheck.ok) return { ok: false, reason: `Bids AVL: ${bidCheck.reason}` };
    const askCheck = this.asks.verifyInvariants();
    if (!askCheck.ok) return { ok: false, reason: `Asks AVL: ${askCheck.reason}` };

    let totalOrders = 0;
    const verifySide = (levels, expectedSide) => {
      for (const lvl of levels) {
        let sumQty = 0;
        let count = 0;
        let prevTs = -1;
        let cur = lvl.queue.head;
        while (cur !== null) {
          if (cur.side !== expectedSide) return `Side mismatch at ${lvl.price}`;
          if (cur.price !== lvl.price) return `Price mismatch at ${lvl.price}`;
          if (cur.qty <= 0) return `Non-positive qty for order ${cur.id}`;
          if (cur.timestamp < prevTs) return `FIFO order violated at price ${lvl.price}`;
          if (this.orders.get(cur.id) !== cur) return `Hash map mismatch for order ${cur.id}`;
          prevTs = cur.timestamp;
          sumQty += cur.qty;
          count += 1;
          cur = cur.next;
        }
        if (count === 0) return `Empty price level left in tree at ${lvl.price}`;
        if (count !== lvl.queue.size) return `Queue size mismatch at ${lvl.price}`;
        if (sumQty !== lvl.totalQty) return `totalQty mismatch at ${lvl.price}`;
        totalOrders += count;
      }
      return null;
    };

    const bidErr = verifySide(this.bids.reverseInOrder(), Side.BUY);
    if (bidErr) return { ok: false, reason: bidErr };
    const askErr = verifySide(this.asks.inOrder(), Side.SELL);
    if (askErr) return { ok: false, reason: askErr };

    if (totalOrders !== this.orders.size) {
      return { ok: false, reason: `Order count mismatch: map=${this.orders.size}, trees=${totalOrders}` };
    }

    const expectedBestBid = this.bids.findMax();
    if (this.bestBidLevel !== expectedBestBid) {
      return { ok: false, reason: 'Cached bestBidLevel is stale' };
    }
    const expectedBestAsk = this.asks.findMin();
    if (this.bestAskLevel !== expectedBestAsk) {
      return { ok: false, reason: 'Cached bestAskLevel is stale' };
    }

    return { ok: true, totalOrders };
  }
}
