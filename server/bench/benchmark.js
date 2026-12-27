import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { NaiveMatchingEngine } from '../src/engine/naiveEngine.js';
import { OptimizedMatchingEngine } from '../src/engine/optimizedEngine.js';
import { createEventStream } from '../src/engine/eventGenerator.js';
import { EventType } from '../src/engine/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PATH = path.join(__dirname, 'results.json');

const SCALES = [
  { totalEvents: 10_000, targetActiveOrders: 1_000, label: '10K / 1K' },
  { totalEvents: 50_000, targetActiveOrders: 10_000, label: '50K / 10K' },
  { totalEvents: 100_000, targetActiveOrders: 25_000, label: '100K / 25K' },
  { totalEvents: 500_000, targetActiveOrders: 100_000, label: '500K / 100K' },
  { totalEvents: 1_000_000, targetActiveOrders: 200_000, label: '1M / 200K' },
];

const RUNS_PER_SCALE = 5;
const SEED = 20261227;
// Safety budget for Naive runs (ms) so the full benchmark suite completes reliably
// without ever hanging or fabricating numbers.
const NAIVE_MAX_SINGLE_RUN_MS = 25_000;

function maybeGc() {
  if (typeof global.gc === 'function') {
    global.gc();
  }
}

function mean(values) {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function round(val, digits = 3) {
  const f = 10 ** digits;
  return Math.round(val * f) / f;
}

function canonicalBookChecksum(bookState) {
  let h = 2166136261;
  for (let i = 0; i < bookState.length; i += 1) {
    const o = bookState[i];
    h ^= o.id | 0;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= o.price | 0;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= o.qty | 0;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= o.timestamp | 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function runEngineOnce(EngineClass, { totalEvents, targetActiveOrders, seed, timeLimitMs = Infinity }) {
  maybeGc();
  const baseMem = process.memoryUsage().heapUsed;
  let peakMem = baseMem;

  const engine = new EngineClass({ recordTrades: false });
  const stream = createEventStream({ totalEvents, targetActiveOrders, seed });

  let insertNs = 0n;
  let matchNs = 0n;
  let cancelNs = 0n;
  let insertCount = 0;
  let matchCount = 0;
  let cancelCount = 0;

  let timedOut = false;
  let abortedAt = totalEvents;
  const sampleInterval = Math.max(1000, Math.floor(totalEvents / 25));

  const totalStart = process.hrtime.bigint();
  stream.forEach((evt, idx) => {
    if (timedOut) return;

    const t0 = process.hrtime.bigint();
    if (evt.type === EventType.CANCEL) {
      engine.cancelOrder(evt.id);
      cancelNs += process.hrtime.bigint() - t0;
      cancelCount += 1;
    } else {
      const out = engine.addOrder(evt, true);
      const dt = process.hrtime.bigint() - t0;
      if (out.fillsCount > 0) {
        matchNs += dt;
        matchCount += 1;
      } else {
        insertNs += dt;
        insertCount += 1;
      }
    }

    if ((idx + 1) % sampleInterval === 0) {
      const mem = process.memoryUsage().heapUsed;
      if (mem > peakMem) peakMem = mem;

      if (timeLimitMs !== Infinity) {
        const elapsedMs = Number(process.hrtime.bigint() - totalStart) / 1e6;
        if (elapsedMs > timeLimitMs) {
          timedOut = true;
          abortedAt = idx + 1;
        }
      }
    }
  });
  const totalMs = Number(process.hrtime.bigint() - totalStart) / 1e6;
  const endMem = process.memoryUsage().heapUsed;
  if (endMem > peakMem) peakMem = endMem;

  if (timedOut) {
    return {
      timedOut: true,
      abortedAt,
      elapsedBeforeAbortMs: round(totalMs, 2),
      totalEvents,
    };
  }

  const bookChecksum = canonicalBookChecksum(engine.getCanonicalBookState());
  const peakMemDeltaMB = Math.max(0.1, (peakMem - baseMem) / (1024 * 1024));
  const peakHeapMB = peakMem / (1024 * 1024);

  return {
    timedOut: false,
    totalTimeMs: round(totalMs, 2),
    avgLatencyUs: round((totalMs * 1000) / totalEvents, 4),
    avgInsertUs: insertCount ? round(Number(insertNs) / 1000 / insertCount, 4) : 0,
    avgMatchUs: matchCount ? round(Number(matchNs) / 1000 / matchCount, 4) : 0,
    avgCancelUs: cancelCount ? round(Number(cancelNs) / 1000 / cancelCount, 4) : 0,
    insertTotalMs: round(Number(insertNs) / 1e6, 2),
    matchTotalMs: round(Number(matchNs) / 1e6, 2),
    cancelTotalMs: round(Number(cancelNs) / 1e6, 2),
    insertCount,
    matchCount,
    cancelCount,
    throughputOpsPerSec: Math.round(totalEvents / (totalMs / 1000)),
    peakMemoryMB: round(peakMemDeltaMB, 2),
    peakHeapMB: round(peakHeapMB, 2),
    tradesExecuted: engine.stats.tradesExecuted,
    partialFills: engine.stats.partialFills,
    cancellations: engine.stats.cancellations,
    failedCancellations: engine.stats.failedCancellations,
    maxActiveOrders: engine.stats.maxActiveOrders,
    finalActiveOrders: engine.getActiveOrderCount(),
    tradeChecksum: engine.stats.tradeChecksum,
    bookChecksum,
  };
}

function aggregateRuns(runs) {
  const first = runs[0];
  const times = runs.map((r) => r.totalTimeMs);
  return {
    runs: runs.length,
    totalTimeMs: round(mean(times), 2),
    minTimeMs: round(Math.min(...times), 2),
    maxTimeMs: round(Math.max(...times), 2),
    avgLatencyUs: round(mean(runs.map((r) => r.avgLatencyUs)), 4),
    avgInsertUs: round(mean(runs.map((r) => r.avgInsertUs)), 4),
    avgMatchUs: round(mean(runs.map((r) => r.avgMatchUs)), 4),
    avgCancelUs: round(mean(runs.map((r) => r.avgCancelUs)), 4),
    insertTotalMs: round(mean(runs.map((r) => r.insertTotalMs)), 2),
    matchTotalMs: round(mean(runs.map((r) => r.matchTotalMs)), 2),
    cancelTotalMs: round(mean(runs.map((r) => r.cancelTotalMs)), 2),
    throughputOpsPerSec: Math.round(mean(runs.map((r) => r.throughputOpsPerSec))),
    peakMemoryMB: round(mean(runs.map((r) => r.peakMemoryMB)), 2),
    peakHeapMB: round(mean(runs.map((r) => r.peakHeapMB)), 2),
    tradesExecuted: first.tradesExecuted,
    partialFills: first.partialFills,
    cancellations: first.cancellations,
    failedCancellations: first.failedCancellations,
    maxActiveOrders: first.maxActiveOrders,
    finalActiveOrders: first.finalActiveOrders,
    insertCount: first.insertCount,
    matchCount: first.matchCount,
    cancelCount: first.cancelCount,
    tradeChecksum: first.tradeChecksum,
    bookChecksum: first.bookChecksum,
  };
}

async function main() {
  console.log('=== MatchBook Benchmark Suite ===');
  console.log(`Node ${process.version} | ${os.cpus()[0]?.model || 'CPU'} (${os.cpus().length} cores)`);
  console.log(`Runs per scale: ${RUNS_PER_SCALE} | Seed: ${SEED}`);
  console.log('');

  // Warmup JIT compiler
  runEngineOnce(NaiveMatchingEngine, { totalEvents: 2000, targetActiveOrders: 300, seed: 1 });
  runEngineOnce(OptimizedMatchingEngine, { totalEvents: 2000, targetActiveOrders: 300, seed: 1 });

  const results = [];
  let skipNaive = false;
  let skipReason = null;

  for (const scale of SCALES) {
    console.log(`--- Scale: ${scale.label} (${scale.totalEvents.toLocaleString()} events / ~${scale.targetActiveOrders.toLocaleString()} active target) ---`);

    // Optimized: always runs full 5 iterations
    const optRuns = [];
    for (let r = 0; r < RUNS_PER_SCALE; r += 1) {
      const res = runEngineOnce(OptimizedMatchingEngine, { ...scale, seed: SEED });
      optRuns.push(res);
    }
    const optAgg = aggregateRuns(optRuns);
    console.log(
      `  Optimized (${RUNS_PER_SCALE}x avg): ${optAgg.totalTimeMs} ms | ${optAgg.throughputOpsPerSec.toLocaleString()} ops/s | ` +
      `ins=${optAgg.avgInsertUs}µs match=${optAgg.avgMatchUs}µs cxl=${optAgg.avgCancelUs}µs | ` +
      `mem=${optAgg.peakMemoryMB}MB | trades=${optAgg.tradesExecuted.toLocaleString()} partial=${optAgg.partialFills.toLocaleString()} maxActive=${optAgg.maxActiveOrders.toLocaleString()}`
    );

    // Naive: runs 5x while fast, or gracefully caps if exceeding time budget
    let naiveAgg = null;
    let parityVerified = null;
    let speedupFactor = null;
    let naiveStatus = 'completed';

    if (skipNaive) {
      naiveStatus = 'skipped_budget';
      console.log(`  Naive: skipped (${skipReason})`);
    } else {
      const firstNaive = runEngineOnce(NaiveMatchingEngine, {
        ...scale,
        seed: SEED,
        timeLimitMs: NAIVE_MAX_SINGLE_RUN_MS,
      });

      if (firstNaive.timedOut) {
        naiveStatus = 'timed_out';
        skipNaive = true;
        skipReason = `Naive exceeded ${NAIVE_MAX_SINGLE_RUN_MS / 1000}s budget at ${scale.label} (processed ${firstNaive.abortedAt.toLocaleString()} / ${scale.totalEvents.toLocaleString()} events in ${firstNaive.elapsedBeforeAbortMs} ms)`;
        console.log(`  Naive: ${skipReason}`);
        naiveAgg = {
          timedOut: true,
          abortedAt: firstNaive.abortedAt,
          elapsedBeforeAbortMs: firstNaive.elapsedBeforeAbortMs,
          note: skipReason,
        };
      } else {
        const naiveRuns = [firstNaive];
        const extraRuns = firstNaive.totalTimeMs > 5000 ? 0 : RUNS_PER_SCALE - 1;
        for (let r = 0; r < extraRuns; r += 1) {
          naiveRuns.push(runEngineOnce(NaiveMatchingEngine, { ...scale, seed: SEED }));
        }
        naiveAgg = aggregateRuns(naiveRuns);
        if (naiveRuns.length < RUNS_PER_SCALE) {
          naiveStatus = 'single_run';
        }

        parityVerified =
          naiveAgg.tradeChecksum === optAgg.tradeChecksum &&
          naiveAgg.bookChecksum === optAgg.bookChecksum &&
          naiveAgg.tradesExecuted === optAgg.tradesExecuted &&
          naiveAgg.partialFills === optAgg.partialFills &&
          naiveAgg.cancellations === optAgg.cancellations &&
          naiveAgg.maxActiveOrders === optAgg.maxActiveOrders;

        speedupFactor = round(naiveAgg.totalTimeMs / Math.max(0.01, optAgg.totalTimeMs), 2);
        console.log(
          `  Naive (${naiveRuns.length}x avg):     ${naiveAgg.totalTimeMs} ms | ${naiveAgg.throughputOpsPerSec.toLocaleString()} ops/s | ` +
          `ins=${naiveAgg.avgInsertUs}µs match=${naiveAgg.avgMatchUs}µs cxl=${naiveAgg.avgCancelUs}µs | ` +
          `mem=${naiveAgg.peakMemoryMB}MB`
        );
        console.log(`  Speedup: ${speedupFactor}x | Parity verified: ${parityVerified ? 'YES ✓' : 'NO ✗'}`);
        if (!parityVerified) {
          console.error('  ERROR: Parity mismatch detected!');
          process.exitCode = 1;
        }
      }
    }

    results.push({
      label: scale.label,
      totalEvents: scale.totalEvents,
      targetActiveOrders: scale.targetActiveOrders,
      naiveStatus,
      parityVerified,
      speedupFactor,
      optimized: optAgg,
      naive: naiveAgg,
    });
    console.log('');
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    environment: {
      nodeVersion: process.version,
      platform: `${os.platform()} ${os.arch()}`,
      cpuModel: os.cpus()[0]?.model || 'Unknown CPU',
      cpuCores: os.cpus().length,
      totalMemoryGB: round(os.totalmem() / (1024 ** 3), 1),
    },
    config: {
      runsPerScale: RUNS_PER_SCALE,
      seed: SEED,
      distribution: {
        initialRestingLimit: '40%',
        marketableCrossing: '30%',
        cancellations: '15%',
        additionalLimit: '15%',
      },
      priceRepresentation: 'Integer ticks (basePrice = 100000)',
      naiveTimeBudgetMs: NAIVE_MAX_SINGLE_RUN_MS,
    },
    results,
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload, null, 2));
  console.log(`Saved benchmark results to ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
