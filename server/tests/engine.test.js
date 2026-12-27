import test from 'node:test';
import assert from 'node:assert/strict';

import { AvlTree } from '../src/engine/avlTree.js';
import { FifoQueue } from '../src/engine/fifoQueue.js';
import { NaiveMatchingEngine } from '../src/engine/naiveEngine.js';
import { OptimizedMatchingEngine } from '../src/engine/optimizedEngine.js';
import { generateEvents } from '../src/engine/eventGenerator.js';
import { Side, EventType } from '../src/engine/types.js';

function bothEngines(name, fn) {
  test(`[Naive] ${name}`, () => fn(new NaiveMatchingEngine()));
  test(`[Optimized] ${name}`, () => {
    const engine = new OptimizedMatchingEngine();
    fn(engine);
    const check = engine.verifyInvariants();
    assert.equal(check.ok, true, `Invariant violation: ${check.reason}`);
  });
}

// ---------------------------------------------------------------------------
// Data structure unit tests
// ---------------------------------------------------------------------------
test('AVL Tree maintains strict balance across ascending, descending, and random insert/delete', () => {
  const tree = new AvlTree();
  // Ascending inserts force frequent RR / left rotations
  for (let i = 1; i <= 500; i += 1) {
    tree.insert(i, { price: i });
  }
  assert.equal(tree.size, 500);
  assert.equal(tree.findMin().price, 1);
  assert.equal(tree.findMax().price, 500);
  assert.ok(tree.height() <= Math.ceil(1.44 * Math.log2(500 + 2)), `Height too large: ${tree.height()}`);
  assert.equal(tree.verifyInvariants().ok, true);

  // Delete every even key
  for (let i = 2; i <= 500; i += 2) {
    assert.equal(tree.delete(i), true);
  }
  assert.equal(tree.size, 250);
  assert.equal(tree.findMin().price, 1);
  assert.equal(tree.findMax().price, 499);
  assert.equal(tree.verifyInvariants().ok, true);

  // Delete non-existent key
  assert.equal(tree.delete(9999), false);

  // Descending & alternating inserts to exercise LL, LR, RL rotations
  const mixKeys = [50, 20, 70, 10, 30, 25, 22, 60, 80, 65, 62, 5];
  const tree2 = new AvlTree();
  for (const k of mixKeys) {
    tree2.insert(k, k);
    assert.equal(tree2.verifyInvariants().ok, true);
  }
  for (const k of [70, 20, 50, 65, 10, 60, 80, 25, 22, 30, 62, 5]) {
    assert.equal(tree2.delete(k), true);
    assert.equal(tree2.verifyInvariants().ok, true);
  }
  assert.equal(tree2.size, 0);
  assert.equal(tree2.findMin(), null);
  assert.equal(tree2.findMax(), null);
});

test('FIFO Doubly-Linked List handles head, middle, and tail removal in O(1)', () => {
  const q = new FifoQueue();
  const a = { id: 'A', prev: null, next: null };
  const b = { id: 'B', prev: null, next: null };
  const c = { id: 'C', prev: null, next: null };
  const d = { id: 'D', prev: null, next: null };

  q.enqueue(a);
  q.enqueue(b);
  q.enqueue(c);
  q.enqueue(d);
  assert.equal(q.size, 4);
  assert.equal(q.peek(), a);

  // Remove middle node B
  q.remove(b);
  assert.equal(q.size, 3);
  assert.deepEqual(q.toArray().map((n) => n.id), ['A', 'C', 'D']);

  // Remove tail node D
  q.remove(d);
  assert.equal(q.size, 2);
  assert.equal(q.tail, c);
  assert.deepEqual(q.toArray().map((n) => n.id), ['A', 'C']);

  // Dequeue head node A
  assert.equal(q.dequeue(), a);
  assert.equal(q.head, c);
  assert.equal(q.tail, c);

  // Remove last node C
  q.remove(c);
  assert.equal(q.isEmpty(), true);
  assert.equal(q.head, null);
  assert.equal(q.tail, null);
});

// ---------------------------------------------------------------------------
// Specification Sample Examples & Exercise
// ---------------------------------------------------------------------------
bothEngines('Sample Example 1: BUY crosses resting SELLs with FIFO tie-break & resting price execution', (engine) => {
  engine.addOrder({ id: 'S1', side: Side.SELL, price: 100, qty: 5, timestamp: 1 });
  engine.addOrder({ id: 'S2', side: Side.SELL, price: 100, qty: 4, timestamp: 2 });
  engine.addOrder({ id: 'S3', side: Side.SELL, price: 101, qty: 6, timestamp: 3 });

  const res = engine.addOrder({ id: 'B1', side: Side.BUY, price: 101, qty: 7, timestamp: 4 });

  assert.equal(res.trades.length, 2);
  assert.equal(res.trades[0].buyOrderId, 'B1');
  assert.equal(res.trades[0].sellOrderId, 'S1');
  assert.equal(res.trades[0].price, 100); // resting sell price, NOT 101
  assert.equal(res.trades[0].qty, 5);

  assert.equal(res.trades[1].buyOrderId, 'B1');
  assert.equal(res.trades[1].sellOrderId, 'S2');
  assert.equal(res.trades[1].price, 100); // resting sell price, NOT 101
  assert.equal(res.trades[1].qty, 2);
  assert.equal(res.trades[1].restingPartialFill, true);

  assert.equal(res.remainingQty, 0);
  assert.equal(res.rested, false);
  assert.equal(engine.getBestAsk(), 100);
  assert.equal(engine.getBestBid(), null);

  const book = engine.getCanonicalBookState();
  assert.deepEqual(book, [
    { id: 'S2', side: Side.SELL, price: 100, qty: 2, timestamp: 2 },
    { id: 'S3', side: Side.SELL, price: 101, qty: 6, timestamp: 3 },
  ]);
});

bothEngines('Sample Example 2: SELL crosses resting BUYs with FIFO tie-break & partial fill', (engine) => {
  engine.addOrder({ id: 'B1', side: Side.BUY, price: 100, qty: 3, timestamp: 1 });
  engine.addOrder({ id: 'B2', side: Side.BUY, price: 100, qty: 4, timestamp: 2 });
  engine.addOrder({ id: 'B3', side: Side.BUY, price: 99, qty: 5, timestamp: 3 });

  const res = engine.addOrder({ id: 'S1', side: Side.SELL, price: 99, qty: 4, timestamp: 4 });

  assert.equal(res.trades.length, 2);
  assert.equal(res.trades[0].buyOrderId, 'B1');
  assert.equal(res.trades[0].sellOrderId, 'S1');
  assert.equal(res.trades[0].price, 100); // resting buy price
  assert.equal(res.trades[0].qty, 3);

  assert.equal(res.trades[1].buyOrderId, 'B2');
  assert.equal(res.trades[1].sellOrderId, 'S1');
  assert.equal(res.trades[1].price, 100);
  assert.equal(res.trades[1].qty, 1);

  assert.equal(engine.getBestBid(), 100);
  assert.equal(engine.getBestAsk(), null);

  const book = engine.getCanonicalBookState();
  assert.deepEqual(book, [
    { id: 'B2', side: Side.BUY, price: 100, qty: 3, timestamp: 2 },
    { id: 'B3', side: Side.BUY, price: 99, qty: 5, timestamp: 3 },
  ]);
});

bothEngines('Exercise: multi-step price-time matching and follow-up aggressive SELL', (engine) => {
  engine.addOrder({ id: 'S1', side: Side.SELL, price: 105, qty: 5, timestamp: 1 });
  engine.addOrder({ id: 'S2', side: Side.SELL, price: 103, qty: 3, timestamp: 2 });
  engine.addOrder({ id: 'S3', side: Side.SELL, price: 103, qty: 4, timestamp: 3 });

  // B1(104, 5) matches S2(103, 3) @103 and S3(103, 2) @103; S3 has 2 left
  const b1 = engine.addOrder({ id: 'B1', side: Side.BUY, price: 104, qty: 5, timestamp: 4 });
  assert.equal(b1.trades.length, 2);
  assert.deepEqual(
    b1.trades.map((t) => [t.buyOrderId, t.sellOrderId, t.price, t.qty]),
    [
      ['B1', 'S2', 103, 3],
      ['B1', 'S3', 103, 2],
    ]
  );

  // B2(106, 4) matches remaining S3(103, 2) @103 and S1(105, 2) @105; S1 has 3 left
  const b2 = engine.addOrder({ id: 'B2', side: Side.BUY, price: 106, qty: 4, timestamp: 5 });
  assert.equal(b2.trades.length, 2);
  assert.deepEqual(
    b2.trades.map((t) => [t.buyOrderId, t.sellOrderId, t.price, t.qty]),
    [
      ['B2', 'S3', 103, 2],
      ['B2', 'S1', 105, 2],
    ]
  );

  assert.equal(engine.getBestBid(), null);
  assert.equal(engine.getBestAsk(), 105);

  // Follow-up: SELL(102, 2) arrives — no bids exist, so it rests on the ask book and becomes new bestAsk!
  const s4 = engine.addOrder({ id: 'S4', side: Side.SELL, price: 102, qty: 2, timestamp: 6 });
  assert.equal(s4.trades.length, 0);
  assert.equal(s4.rested, true);
  assert.equal(engine.getBestAsk(), 102);
  assert.equal(engine.getBestBid(), null);

  assert.deepEqual(engine.getCanonicalBookState(), [
    { id: 'S4', side: Side.SELL, price: 102, qty: 2, timestamp: 6 },
    { id: 'S1', side: Side.SELL, price: 105, qty: 3, timestamp: 1 },
  ]);
});

bothEngines('Cancellation removes head, middle, tail, and non-existent orders correctly', (engine) => {
  engine.addOrder({ id: 'B1', side: Side.BUY, price: 100, qty: 10, timestamp: 1 });
  engine.addOrder({ id: 'B2', side: Side.BUY, price: 100, qty: 20, timestamp: 2 });
  engine.addOrder({ id: 'B3', side: Side.BUY, price: 100, qty: 30, timestamp: 3 });
  engine.addOrder({ id: 'B4', side: Side.BUY, price: 99, qty: 15, timestamp: 4 });

  // Cancel middle
  assert.equal(engine.cancelOrder('B2'), true);
  // Cancel again fails
  assert.equal(engine.cancelOrder('B2'), false);
  // Cancel non-existent fails
  assert.equal(engine.cancelOrder('MISSING'), false);

  // Match 15: should hit B1(10) then B3(5), never B2
  const res = engine.addOrder({ id: 'S1', side: Side.SELL, price: 100, qty: 15, timestamp: 5 });
  assert.deepEqual(
    res.trades.map((t) => [t.buyOrderId, t.qty]),
    [
      ['B1', 10],
      ['B3', 5],
    ]
  );

  // Cancel remaining B3 -> price level 100 disappears, bestBid becomes 99
  assert.equal(engine.cancelOrder('B3'), true);
  assert.equal(engine.getBestBid(), 99);
});

bothEngines('Validates integer price ticks and positive quantities', (engine) => {
  assert.throws(() => engine.addOrder({ id: 'X1', side: Side.BUY, price: 100.5, qty: 5 }), /integer/);
  assert.throws(() => engine.addOrder({ id: 'X2', side: Side.BUY, price: -10, qty: 5 }), /positive/);
  assert.throws(() => engine.addOrder({ id: 'X3', side: Side.SELL, price: 100, qty: 0 }), /positive/);
  assert.throws(() => engine.addOrder({ id: 'X4', side: 'HOLD', price: 100, qty: 5 }), /Invalid/);
});

// ---------------------------------------------------------------------------
// Differential parity test: Naive === Optimized on deterministic event stream
// ---------------------------------------------------------------------------
test('Differential Parity: Naive and Optimized produce identical trades, stats, and book state across 10,000 events', () => {
  const events = generateEvents({ totalEvents: 10000, targetActiveOrders: 1000, seed: 1337 });
  const naive = new NaiveMatchingEngine({ recordTrades: true });
  const opt = new OptimizedMatchingEngine({ recordTrades: true });

  for (const evt of events) {
    if (evt.type === EventType.ADD) {
      naive.addOrder(evt, true);
      opt.addOrder(evt, true);
    } else {
      naive.cancelOrder(evt.id);
      opt.cancelOrder(evt.id);
    }
  }

  assert.equal(opt.verifyInvariants().ok, true, 'Optimized engine invariants must hold');
  assert.deepEqual(opt.trades, naive.trades, 'Trade logs must match exactly');
  assert.deepEqual(opt.stats, naive.stats, 'Stats and tradeChecksum must match exactly');
  assert.deepEqual(opt.getCanonicalBookState(), naive.getCanonicalBookState(), 'Final order book state must match exactly');
  assert.equal(opt.getBestBid(), naive.getBestBid());
  assert.equal(opt.getBestAsk(), naive.getBestAsk());
});

test('Differential Parity holds across multiple random seeds (stress fuzzing)', () => {
  for (const seed of [1, 7, 42, 999, 20261227]) {
    const events = generateEvents({ totalEvents: 2500, targetActiveOrders: 300, seed });
    const naive = new NaiveMatchingEngine({ recordTrades: true });
    const opt = new OptimizedMatchingEngine({ recordTrades: true });

    for (const evt of events) {
      if (evt.type === EventType.ADD) {
        naive.addOrder(evt, true);
        opt.addOrder(evt, true);
      } else {
        naive.cancelOrder(evt.id);
        opt.cancelOrder(evt.id);
      }
    }

    assert.equal(opt.verifyInvariants().ok, true, `Seed ${seed} invariant failed`);
    assert.deepEqual(opt.stats, naive.stats, `Seed ${seed} stats mismatch`);
    assert.deepEqual(opt.getCanonicalBookState(), naive.getCanonicalBookState(), `Seed ${seed} book state mismatch`);
  }
});
