# MatchBook — Electronic Exchange Price-Time Priority Matching Engine

MatchBook is a full-stack limit order book matching engine that implements strict **Price-Time Priority** matching (modeled after how electronic equity and crypto exchanges like Nasdaq, NSE/BSE, and Coinbase execute orders). It implements both a **Naive array-scan baseline** and an **Optimized engine** backed by **self-balancing AVL trees, doubly-linked list FIFO queues, and a hash map**, verified for exact trade-log and order-book parity and benchmarked across scales up to **1,000,000 order events**.

---

## Table of Contents
1. [Problem Statement](#problem-statement)
2. [Algorithm & Data Structures](#algorithm--data-structures)
3. [Time & Space Complexity](#time--space-complexity)
4. [Trade-Offs & Key Engineering Decisions](#trade-offs--key-engineering-decisions)
5. [Benchmark Results (Actual Measurements)](#benchmark-results-actual-measurements)
6. [Screenshots](#screenshots)
7. [Project Structure](#project-structure)
8. [Local Setup & Scripts](#local-setup--scripts)
9. [API Endpoints](#api-endpoints)
10. [Deployment Guide (Free Tier)](#deployment-guide-free-tier)
11. [Interview Prep Notes](#interview-prep-notes)

---

## Problem Statement

An electronic limit order matching engine maintains two sides of an order book:
- **Buy Book (Bids):** Highest limit price gets priority.
- **Sell Book (Asks):** Lowest limit price gets priority.
- **FIFO Tie-Break (Time Priority):** At the same price level, the earliest arriving order executes first.

When a new order arrives:
1. Check if it can cross the best opposite-side price (`BUY price ≥ SELL price`).
2. Match against the oldest resting order at that best price, **executing at the resting (maker) order's price**.
3. Handle partial fills by decrementing remaining quantities until either the incoming order fills completely or no compatible resting order remains.
4. Add any remaining quantity to the book at its limit price.

> **Educational Scope:** MatchBook models core price-time priority matching with limit orders and cancellations. It intentionally omits authentication, reserve/iceberg orders, self-trade prevention, and exchange-specific parity rules.

---

## Algorithm & Data Structures

### 1. Naive Baseline (`server/src/engine/naiveEngine.js`)
- Stores resting BUY and SELL orders in plain arrays.
- Every incoming order repeatedly scans the entire opposite-side array to find the best compatible price and earliest timestamp.
- Cancellations scan both arrays linearly.

### 2. Optimized Engine (`server/src/engine/optimizedEngine.js`)
- **Two Self-Balancing AVL Trees** (`avlTree.js`) — `bids` and `asks` keyed by positive integer price ticks. Strictly enforces `|height(left) - height(right)| ≤ 1` via `LL`, `RR`, `LR`, and `RL` rotations.
- **Doubly-Linked List FIFO Queue per Price Level** (`fifoQueue.js`) — `enqueue` (O(1) tail), `dequeue` (O(1) head), `peek` (O(1) head), and `remove(node)` (O(1) arbitrary mid-queue unlink).
- **Hash Map (`Map<orderId, orderNode>`)** — instant O(1) lookup by order ID for cancellation without scanning the queue.
- **Cached Best Bid & Best Ask Levels** — updated only when a better price level is inserted or the current best level empties, enabling **O(1)** top-of-book access.
- **Integer Price Ticks Only** — eliminates IEEE 754 floating-point precision bugs (e.g., `0.1 + 0.2 !== 0.3`).

```mermaid
flowchart LR
  ID["orderId (Hash Map)"] -->|"O(1) lookup"| NODE["Order Node (prev / next / level)"]
  AVL["AVL Tree (Price Levels)"] -->|"O(log P)"| LVL["Price Level (totalQty)"]
  LVL --> Q["Doubly-Linked List FIFO Queue"]
  Q --> NODE
  BEST["Cached bestBid / bestAsk"] -->|"O(1)"| LVL
```

---

## Time & Space Complexity

Let **N** = total resting orders, **P** = distinct active price levels, **F** = individual resting orders filled by an incoming order, **L** = price levels consumed by that order.

| Operation | Naive (Array Scan) | Optimized (AVL + FIFO DLL + Hash Map) |
| --- | --- | --- |
| Add resting order | `O(1)` | `O(log P)` (`O(1)` if level exists) |
| Find best opposite price | `O(N)` | `O(log P)` (`O(1)` cached) |
| Match one incoming order | `O(N × F)` worst case | `O(log P + F + L)` |
| Cancel by order ID | `O(N)` | `O(1)` lookup + `O(1)` unlink + `O(log P)` if level empties |
| Retrieve best bid / ask | `O(N)` | `O(1)` cached (`O(log P)` tree min/max) |
| Auxiliary space | `O(N)` | `O(N + P)` |

---

## Trade-Offs & Key Engineering Decisions

1. **Speed vs. Memory Overhead:** Maintaining AVL tree nodes, `prev`/`next`/`level` pointers, and a hash map increases heap usage slightly compared to flat arrays (`34.07 MB` vs `24.65 MB` delta at 100K events), while delivering **106.49× higher throughput** (`1,122,413` vs `10,527` ops/sec).
2. **AVL Tree vs. Red-Black Tree:** AVL trees stay slightly tighter balanced (`1.44 log₂ P` max height vs `2 log₂ P`), favoring read/lookup-heavy best-price traversal at the cost of marginally more rotations during delete-heavy workloads.
3. **Integer Price Ticks vs. Floating Point:** Prices are strictly validated as positive safe integers (`Number.isSafeInteger`), preventing rounding errors during tree key comparison and trade execution.
4. **Rolling Trade Checksum for Large Parity Checks:** Both engines maintain an incremental FNV-1a rolling checksum over every `(makerId, takerId, price, qty)` trade, proving exact trade-log and final book-state parity at scale without retaining millions of trade objects in memory.
5. **Streaming Deterministic PRNG (Mulberry32):** Both engines process the exact same seeded event stream (`40%` initial resting limit orders, `30%` marketable crossing orders, `15%` cancellations, `15%` additional limit orders), mixing identical-price clusters, wide spreads, partial fills, and multi-level sweep orders.

---

## Benchmark Results (Actual Measurements)

Measured using `npm run bench` (`node --expose-gc server/bench/benchmark.js`) on **Node v26.15.1**, **13th Gen Intel Core i7-13620H (16 cores)**, **seed `20261227`**, **5 runs per scale**. Full raw JSON is saved in [`server/bench/results.json`](server/bench/results.json).

| Scale (Events / Target Active) | Naive Avg Time (ms) | Optimized Avg Time (ms) | Speedup | Naive Ops/sec | Optimized Ops/sec | Opt Ins / Match / Cxl (µs) | Opt / Naive Heap Delta (MB) | Trades | Partial Fills | Max Active | Parity |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| **10K / 1K** | 28.92 (5x) | **15.79** (5x) | **1.83×** | 346,786 | **657,141** | 1.16 / 1.08 / 0.47 | 3.35 / 3.83 | 4,657 | 2,489 | 2,630 | Verified |
| **50K / 10K** | 1,517.59 (5x) | **57.09** (5x) | **26.58×** | 33,007 | **910,842** | 0.84 / 0.64 / 0.65 | 14.71 / 13.20 | 23,100 | 12,579 | 13,569 | Verified |
| **100K / 25K** | 9,499.18 (1x) | **89.20** (5x) | **106.49×** | 10,527 | **1,122,413** | 0.77 / 0.38 / 0.58 | 34.07 / 24.65 | 46,063 | 24,924 | 27,208 | Verified |
| **500K / 100K** | >25s budget* | **573.80** (5x) | — | — | **873,810** | 1.04 / 0.42 / 0.81 | 65.23 / — | 230,964 | 125,195 | 135,603 | Opt Only |
| **1M / 200K** | skipped* | **1,345.93** (5x) | — | — | **747,748** | 1.20 / 0.52 / 0.97 | 114.43 / — | 462,901 | 250,385 | 271,067 | Opt Only |

> \* At `500K / 100K`, the Naive implementation hit the 25-second single-run safety budget after processing `100,000 / 500,000` events in `28,242.57 ms`, confirming its quadratic degradation as active book depth grows.

### Key Takeaway (Resume Bullet)
> Engineered a limit order matching engine using self-balancing AVL trees, doubly-linked list FIFO queues, and hash-based order lookup, implementing price-time priority and partial fills while processing **1,000,000 order events** at **~748K orders/second** (peaking at **1.12M orders/second** and **106.49× faster** than naive array scanning at 100K events).

---

## Screenshots

### Benchmark Dashboard (Throughput, Log-Scale Time, Split Latency & Memory)
![MatchBook Benchmark Dashboard](screenshots/benchmark-dashboard.png)

---

## Project Structure

```text
matchbook/
├── package.json              # Root scripts (install:all, test, bench, build, start)
├── render.yaml               # Free-tier single-service Render blueprint
├── server/
│   ├── src/
│   │   ├── engine/
│   │   │   ├── types.js          # Side/EventType constants & integer tick validation
│   │   │   ├── avlTree.js        # Self-balancing AVL tree (LL, RR, LR, RL rotations)
│   │   │   ├── fifoQueue.js      # Doubly-linked list FIFO queue (O(1) remove)
│   │   │   ├── naiveEngine.js    # Brute-force array-scan matching engine
│   │   │   ├── optimizedEngine.js # AVL + FIFO DLL + HashMap + cached best level
│   │   │   └── eventGenerator.js # Seeded deterministic 40/30/15/15 event stream
│   │   ├── api/
│   │   │   ├── routes.js         # REST API + live side-by-side benchmark runner
│   │   │   └── scenarios.js      # Example 1, Example 2, Exercise, Seeded Depth
│   │   └── server.js             # Express server (serves built client/dist in prod)
│   ├── tests/
│   │   └── engine.test.js        # 14 unit & differential parity tests
│   └── bench/
│       ├── benchmark.js          # Multi-scale 5-run benchmark CLI
│       └── results.json          # Recorded benchmark output
└── client/
    └── src/
        ├── App.jsx
        ├── api.js
        └── components/
            ├── OrderBookPanel.jsx      # Bids/Asks depth ladder + spread + AVL height
            ├── OrderForm.jsx           # Submit BUY/SELL, Cancel by ID, Scenarios, Burst
            ├── TradeTape.jsx           # Executed trades & Resting FIFO queue inspector
            ├── BenchmarkDashboard.jsx  # Recharts throughput, split latency, memory, live race
            └── GuideTab.jsx            # Complexity table, Exercise walkthrough, Interview Q&A
```

---

## Local Setup & Scripts

```bash
# 1. Install server and client dependencies
npm run install:all

# 2. Run unit tests & differential parity suite (Naive === Optimized)
npm test

# 3. Run the multi-scale benchmark suite (writes server/bench/results.json)
npm run bench

# 4. Build the React frontend into client/dist
npm run build

# 5. Start the full-stack server (serves API + built UI on http://localhost:5000)
npm start
```

For hot-reload development, run backend and frontend in separate terminals:
```bash
npm run dev:server   # http://localhost:5000
npm run dev:client   # http://localhost:5173 (proxies /api -> :5000)
```

---

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check and active order count |
| `GET` | `/api/book?depth=15&trades=50` | Full depth snapshot, resting FIFO queues, trades, stats |
| `POST` | `/api/orders` | Submit a limit order `{ side, price, qty, id? }` (integer ticks) |
| `DELETE` | `/api/orders/:id` | Cancel an active resting order in O(1) lookup + O(1) unlink |
| `POST` | `/api/book/reset` | Clear the active order book |
| `GET` | `/api/scenarios` | List built-in scenarios (Example 1, Example 2, Exercise, Live Book) |
| `POST` | `/api/scenarios/:id/load` | Reset book and replay a scenario |
| `POST` | `/api/book/burst` | Inject up to 5,000 deterministic events into the live book |
| `GET` | `/api/benchmark/results` | Return recorded benchmark measurements (`results.json`) |
| `POST` | `/api/benchmark/run` | Run a live Naive vs Optimized race (up to 25,000 events) with parity check |

---

## Deployment Guide (Free Tier)

MatchBook builds into a **single Node.js service** (Express serves both `/api` and `client/dist`), avoiding CORS setup and free-tier cold-start mismatches.

- **Render (recommended — 1-click via `render.yaml`):**
  1. Push this repo to GitHub.
  2. In Render, click **New → Blueprint** and select your repo (or **New → Web Service**).
  3. Build Command: `npm run install:all && npm run build`
  4. Start Command: `npm start`
  5. Instance Type: **Free** → Deploy!
- **Railway:** Connect GitHub repo, same build/start commands (`npm run install:all && npm run build` and `npm start`).

---

## Interview Prep Notes

1. **Why is a self-balancing ordered tree better than an array for price levels?**
   Unsorted arrays require `O(N)` scans to find the best price. Sorted arrays give `O(log P)` lookup but `O(P)` shifts on insert/delete. An AVL tree keeps height strictly `O(log P)`, enabling fast inserts, deletes, best-price access, and sorted top-K depth snapshots.
2. **Why FIFO at the same price level instead of arbitrary ordering?**
   Price-time priority ensures fairness: the earliest trader willing to display liquidity at a price gets filled first. Arbitrary or LIFO ordering penalizes early liquidity providers and discourages resting limit orders.
3. **How do you cancel an order in the middle of a queue without scanning it?**
   Store a Hash Map (`orderId → orderNode`) pointing directly to the node inside the price level's Doubly-Linked List. Cancel performs `O(1)` hash lookup, `O(1)` pointer relinking (`prev.next = next`, `next.prev = prev`), and only deletes the price level from the AVL tree (`O(log P)`) if the queue becomes empty.
