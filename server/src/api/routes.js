import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OptimizedMatchingEngine } from '../engine/optimizedEngine.js';
import { NaiveMatchingEngine } from '../engine/naiveEngine.js';
import { createEventStream } from '../engine/eventGenerator.js';
import { EventType, Side } from '../engine/types.js';
import { SCENARIOS, listScenarios } from './scenarios.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BENCH_RESULTS_PATH = path.resolve(__dirname, '../../bench/results.json');

export function createApiRouter() {
  const router = express.Router();

  // Live order book state (powered by Optimized AVL + FIFO + Hash Map engine)
  const engine = new OptimizedMatchingEngine({ recordTrades: true });
  let customOrderSeq = 1000;
  let activeScenarioId = 'liveBook';

  function loadScenario(scenarioId) {
    const scenario = SCENARIOS[scenarioId];
    if (!scenario) return null;
    engine.reset();
    for (const order of scenario.orders) {
      engine.addOrder(order);
    }
    customOrderSeq = 1000;
    activeScenarioId = scenarioId;
    return scenario;
  }

  // Seed default live order book on startup so the UI opens immediately with rich data
  loadScenario('liveBook');

  function buildFullState(depthLimit = 15, tradeLimit = 50, restingLimit = 60) {
    const depth = engine.getDepthSnapshot(depthLimit);
    const resting = engine.getRestingOrders(restingLimit);
    const recentTrades = engine.trades.slice(-tradeLimit).reverse();
    return {
      activeScenarioId,
      depth,
      resting,
      recentTrades,
      stats: {
        ...engine.stats,
        activeOrders: engine.getActiveOrderCount(),
        bidLevels: depth.bidLevels,
        askLevels: depth.askLevels,
        bidTreeHeight: depth.bidTreeHeight,
        askTreeHeight: depth.askTreeHeight,
      },
    };
  }

  // Health check
  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      engine: 'MatchBook Optimized (AVL + FIFO DLL + HashMap)',
      activeOrders: engine.getActiveOrderCount(),
    });
  });

  // Get full order book snapshot + trades + stats
  router.get('/book', (req, res) => {
    const depthLimit = Math.min(50, Math.max(1, Number(req.query.depth) || 15));
    const tradeLimit = Math.min(200, Math.max(1, Number(req.query.trades) || 50));
    res.json(buildFullState(depthLimit, tradeLimit));
  });

  // Submit a new limit order
  router.post('/orders', (req, res) => {
    try {
      const side = String(req.body.side || '').toUpperCase();
      const price = Number(req.body.price);
      const qty = Number(req.body.qty);
      const providedId = req.body.id ? String(req.body.id).trim() : '';
      const id = providedId || `${side === Side.BUY ? 'B' : 'S'}${customOrderSeq++}`;

      if (engine.orders.has(id)) {
        return res.status(409).json({ error: `Order ID "${id}" already exists in the active book.` });
      }

      const startNs = process.hrtime.bigint();
      const result = engine.addOrder({ id, side, price, qty });
      const elapsedUs = Number(process.hrtime.bigint() - startNs) / 1000;

      res.status(201).json({
        order: { id, side, price, qty },
        result,
        latencyUs: Number(elapsedUs.toFixed(2)),
        state: buildFullState(),
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Cancel an order by ID
  router.delete('/orders/:id', (req, res) => {
    const id = String(req.params.id);
    const startNs = process.hrtime.bigint();
    const cancelled = engine.cancelOrder(id);
    const elapsedUs = Number(process.hrtime.bigint() - startNs) / 1000;

    if (!cancelled) {
      return res.status(404).json({
        error: `Order "${id}" not found in active book.`,
        latencyUs: Number(elapsedUs.toFixed(2)),
      });
    }

    res.json({
      cancelled: true,
      orderId: id,
      latencyUs: Number(elapsedUs.toFixed(2)),
      state: buildFullState(),
    });
  });

  // Reset the live order book
  router.post('/book/reset', (_req, res) => {
    engine.reset();
    customOrderSeq = 1000;
    activeScenarioId = 'empty';
    res.json({ reset: true, state: buildFullState() });
  });

  // List available scenarios
  router.get('/scenarios', (_req, res) => {
    res.json({ scenarios: listScenarios(), raw: SCENARIOS });
  });

  // Load a specific scenario into the live book
  router.post('/scenarios/:id/load', (req, res) => {
    const scenario = loadScenario(req.params.id);
    if (!scenario) {
      return res.status(404).json({ error: `Unknown scenario "${req.params.id}"` });
    }
    res.json({ scenario, state: buildFullState() });
  });

  // Generate a quick stress burst into the live book (up to 5,000 events)
  router.post('/book/burst', (req, res) => {
    const count = Math.min(5000, Math.max(10, Math.floor(Number(req.body.count) || 500)));
    const seed = Math.floor(Number(req.body.seed) || Date.now() & 0xffff);
    const stream = createEventStream({
      totalEvents: count,
      targetActiveOrders: Math.max(50, Math.floor(count * 0.2)),
      seed,
      basePrice: 10000,
    });

    const startNs = process.hrtime.bigint();
    let tradesAdded = 0;
    let cancels = 0;
    stream.forEach((evt) => {
      if (evt.type === EventType.ADD) {
        const out = engine.addOrder({
          id: `BST-${seed}-${evt.id}`,
          side: evt.side,
          price: evt.price,
          qty: evt.qty,
        });
        tradesAdded += out.fillsCount;
      } else {
        if (engine.cancelOrder(`BST-${seed}-${evt.id}`)) cancels += 1;
      }
    });
    const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;

    res.json({
      eventsProcessed: count,
      tradesAdded,
      cancellations: cancels,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      throughputOpsPerSec: Math.round(count / (elapsedMs / 1000)),
      state: buildFullState(),
    });
  });

  // Return pre-recorded multi-scale benchmark results (from server/bench/results.json)
  router.get('/benchmark/results', (_req, res) => {
    if (!fs.existsSync(BENCH_RESULTS_PATH)) {
      return res.status(404).json({
        error: 'Benchmark results not generated yet. Run `npm run bench` first.',
      });
    }
    const raw = fs.readFileSync(BENCH_RESULTS_PATH, 'utf8');
    res.json(JSON.parse(raw));
  });

  // Run an interactive live side-by-side comparison right in the browser (capped at 25,000 events)
  router.post('/benchmark/run', (req, res) => {
    const totalEvents = Math.min(25000, Math.max(1000, Math.floor(Number(req.body.totalEvents) || 10000)));
    const targetActiveOrders = Math.min(
      Math.floor(totalEvents * 0.5),
      Math.max(100, Math.floor(Number(req.body.targetActiveOrders) || Math.floor(totalEvents * 0.1)))
    );
    const seed = Math.floor(Number(req.body.seed) || 20261227);

    function runOnce(EngineClass) {
      const eng = new EngineClass({ recordTrades: false });
      const stream = createEventStream({ totalEvents, targetActiveOrders, seed });

      let insertNs = 0n;
      let matchNs = 0n;
      let cancelNs = 0n;
      let insertCount = 0;
      let matchCount = 0;
      let cancelCount = 0;

      const totalStart = process.hrtime.bigint();
      stream.forEach((evt) => {
        const t0 = process.hrtime.bigint();
        if (evt.type === EventType.CANCEL) {
          eng.cancelOrder(evt.id);
          cancelNs += process.hrtime.bigint() - t0;
          cancelCount += 1;
        } else {
          const out = eng.addOrder(evt, true);
          const dt = process.hrtime.bigint() - t0;
          if (out.fillsCount > 0) {
            matchNs += dt;
            matchCount += 1;
          } else {
            insertNs += dt;
            insertCount += 1;
          }
        }
      });
      const totalMs = Number(process.hrtime.bigint() - totalStart) / 1e6;

      return {
        totalTimeMs: Number(totalMs.toFixed(2)),
        throughputOpsPerSec: Math.round(totalEvents / (totalMs / 1000)),
        avgLatencyUs: Number(((totalMs * 1000) / totalEvents).toFixed(3)),
        avgInsertUs: insertCount ? Number((Number(insertNs) / 1000 / insertCount).toFixed(3)) : 0,
        avgMatchUs: matchCount ? Number((Number(matchNs) / 1000 / matchCount).toFixed(3)) : 0,
        avgCancelUs: cancelCount ? Number((Number(cancelNs) / 1000 / cancelCount).toFixed(3)) : 0,
        stats: eng.stats,
      };
    }

    const naive = runOnce(NaiveMatchingEngine);
    const optimized = runOnce(OptimizedMatchingEngine);
    const parityVerified =
      naive.stats.tradeChecksum === optimized.stats.tradeChecksum &&
      naive.stats.tradesExecuted === optimized.stats.tradesExecuted &&
      naive.stats.partialFills === optimized.stats.partialFills &&
      naive.stats.cancellations === optimized.stats.cancellations;

    res.json({
      totalEvents,
      targetActiveOrders,
      seed,
      speedupFactor: Number((naive.totalTimeMs / Math.max(0.01, optimized.totalTimeMs)).toFixed(2)),
      parityVerified,
      naive,
      optimized,
    });
  });

  return router;
}
