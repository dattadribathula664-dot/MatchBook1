# MatchBook — Electronic Exchange Price-Time Priority Matching Engine

<p align="center">
  <a href="https://matchbook-exchange-app.vercel.app"><strong>🌐 Live Demo</strong></a> •
  <a href="https://matchbook-exchange.onrender.com/api/health"><strong>⚙️ Backend API</strong></a> •
  <a href="https://github.com/dattadribathula664-dot/MatchBook1"><strong>💻 GitHub Repository</strong></a>
</p>

## 🚀 Live Deployment

| Component | Platform | URL |
|---|---|---|
| Frontend | Vercel | https://matchbook-exchange-app.vercel.app |
| Backend API | Render | https://matchbook-exchange.onrender.com |
| Backend Health | Render | https://matchbook-exchange.onrender.com/api/health |
| Source Code | GitHub | https://github.com/dattadribathula664-dot/MatchBook1 |

---

## 📌 1. Project Overview

**MatchBook** is a full-stack electronic stock exchange simulator that demonstrates how buyers and sellers are automatically matched in a financial marketplace using a Price-Time Priority algorithm.

The project simulates the core functionality of an electronic trading exchange by allowing users to place buy and sell limit orders. The matching engine automatically compares incoming orders with existing orders and executes trades whenever compatible buy and sell prices are found.

The main objective of this project is to understand how electronic exchanges process orders efficiently while maintaining fairness, accuracy, and performance.

MatchBook implements two different matching engines:

- **Naive Matching Engine:** Uses array-based scanning to find matching orders.
- **Optimized Matching Engine:** Uses AVL Trees, Doubly Linked Lists, and Hash Maps to improve matching and cancellation performance.

Both engines are designed to follow the same Price-Time Priority rules, allowing their outputs to be compared and tested for correctness.

The system also includes benchmarking functionality to evaluate performance at different order-event scales, including up to 1,000,000 events.

## 🎯 2. Problem Statement

In an electronic stock exchange, thousands of buy and sell orders may arrive continuously. The exchange must process these orders efficiently and fairly.

The matching engine must follow two important rules:

1. **Price Priority:** The best available price receives priority.
   - Highest buy price has priority.
   - Lowest sell price has priority.

2. **Time Priority:** When multiple orders have the same price, the order that arrived first gets priority.

For example:

- Buyer A places a buy order at ₹100.
- Buyer B places a buy order at ₹105.
- Buyer C places a buy order at ₹105.

Buyer B gets priority over Buyer A because ₹105 is the higher bid. Buyer B also gets priority over Buyer C because Buyer B placed the order earlier.

A trade occurs when the highest available buy price is greater than or equal to the lowest available sell price.

The challenge is to implement this process while maintaining correct order execution and improving performance as the number of orders increases.

## ⚙️ 3. How MatchBook Works

The application follows a simple order-processing workflow.

1. A user places a BUY or SELL limit order.
2. The backend receives the order through an API request.
3. The matching engine checks the best available opposite-side order.
4. It compares the incoming order price with the opposite order price.
5. If the prices are compatible, a trade is executed.
6. If the incoming order is only partially filled, the remaining quantity continues matching.
7. If any quantity remains after matching, it is added to the order book.
8. The updated order book and trade information are returned to the frontend.

### Example: Order Matching

Suppose the order book contains:

| Order | Side | Price | Quantity |
|---|---|---:|---:|
| Buyer A | BUY | ₹105 | 10 |
| Seller A | SELL | ₹100 | 5 |

Since the highest buy price (₹105) is greater than the lowest sell price (₹100), a trade can occur.

**Trade Execution:**

- Execution price: ₹100
- Executed quantity: 5
- Remaining BUY quantity: 5

The trade executes at the resting order's price (the maker price).

### Important Matching Rules

- Highest bid gets priority.
- Lowest ask gets priority.
- Earlier orders get priority at the same price.
- Partial order execution is supported.
- Remaining quantities stay in the order book.
- Orders can be cancelled.
- The matching engine maintains the correct order-book state.

## 🧠 4. Algorithm and Data Structures

MatchBook implements two different approaches to solve the same order-matching problem.

### A. Naive Matching Engine

The naive engine uses arrays to store buy and sell orders.

**How it works:**

- Stores orders in arrays.
- Scans the opposite-side orders to find a compatible order.
- Selects the best available price.
- Uses arrival order to resolve orders at the same price.
- Executes trades and updates remaining quantities.
- Uses linear searching to locate orders for cancellation.

**Advantages:**
- Simple to understand and implement.
- Useful as a baseline for performance comparison.
- Helps verify the correctness of the optimized engine.

**Disadvantages:**
- Requires scanning multiple orders.
- Performance decreases as the order book grows.
- Cancellation requires linear searching.

### B. Optimized Matching Engine

The optimized engine uses advanced data structures to improve order-processing performance.

It uses three main data structures:

**1. AVL Tree**

AVL Trees are self-balancing binary search trees used to organize price levels.

- Buy-side orders are organized by price.
- Sell-side orders are organized by price.
- The best bid and best ask can be accessed efficiently.
- AVL rotations maintain tree balance.

The implementation supports:
- Left Rotation
- Right Rotation
- Left-Right Rotation
- Right-Left Rotation

**2. Doubly Linked List**

A Doubly Linked List is used to maintain FIFO order queues at each price level.

- New orders are added at the end of the queue.
- The oldest order is processed first.
- Each order maintains previous and next pointers.
- Orders can be removed efficiently.

This maintains Time Priority for orders with identical prices.

**3. Hash Map**

A Hash Map stores the relationship between order IDs and their corresponding order nodes.

- Provides fast order lookup.
- Supports efficient order cancellation.
- Avoids scanning the complete order book to find an order.

**Additional Optimizations:**

- Cached best bid and best ask values.
- Integer price ticks to avoid floating-point precision issues.
- Efficient order insertion and removal.
- Deterministic benchmark event generation.

## 📊 5. Time and Space Complexity

Let:

- N = Total number of orders.
- P = Number of unique price levels.
- F = Number of fills.
- L = Number of price levels removed or updated during matching.

| Operation | Naive Engine | Optimized Engine |
|---|---|---|
| Add resting order | O(1) | O(log P), or O(1) at an existing price level |
| Find best opposite order | O(N) | O(1) cached / O(log P) |
| Matching | O(N × F) worst-case style scanning | O(log P + F + L) |
| Cancel order | O(N) | O(1) lookup and unlink, plus O(log P) if a price level becomes empty |
| Get best bid/ask | O(N) | O(1) cached |
| Space complexity | O(N) | O(N + P) |

The optimized engine reduces unnecessary scanning by organizing orders using suitable data structures.

## 🔄 6. Trade-Offs and Engineering Decisions

The project explores several important software engineering decisions.

### Why AVL Trees?

AVL Trees maintain a strict balance, ensuring predictable logarithmic operations for price-level insertion, deletion, and lookup.

### Why Doubly Linked Lists?

They maintain FIFO order at each price level and allow efficient removal of orders when their node references are available.

### Why Hash Maps?

They provide fast order-ID lookup and avoid searching through the entire order book during cancellation.

### Why Integer Price Ticks?

Floating-point calculations can introduce precision errors. Converting prices into integer ticks helps maintain accurate price comparisons.

The implementation uses safe-integer validation to avoid unsupported integer values.

### Why Two Matching Engines?

The naive engine provides a baseline implementation. The optimized engine demonstrates how appropriate data structures can improve performance while preserving the same matching behavior.

### Correctness Verification

The project uses parity testing to compare the naive and optimized implementations.

It also uses a rolling FNV-1a checksum to help validate generated results and a deterministic seeded event generator using Mulberry32.

## 🚀 7. Benchmark Results

The project includes a benchmarking system to compare the naive and optimized matching engines under different workloads.

The benchmark evaluates:
- Order-processing throughput.
- Execution time.
- Memory usage.
- Performance at different event counts.
- Correctness through parity checks.

### Actual Benchmark Highlights

| Metric | Naive Engine | Optimized Engine |
|---|---:|---:|
| Throughput at 100K events | 10,527 ops/sec | 1,122,413 ops/sec |
| Memory usage at 100K events | 34.07 MB | 24.65 MB |
| Performance improvement | — | 106.49× |

The benchmark also includes workloads of:

- 10,000 events
- 50,000 events
- 100,000 events
- 500,000 events
- 1,000,000 events

**Note:** Parity was verified at the tested lower scales, while larger workloads were used for optimized-engine performance testing. Refer to the benchmark output for the exact results at each scale.

### Benchmark Environment

- Runtime: Node.js v26.15.1
- Processor: Intel Core i7-13620H
- Seed: 20261227
- Runs: 5

Benchmark results may vary depending on the hardware and runtime environment.

## 🛠️ 8. Technology Stack

### Frontend
- React.js
- Vite
- JavaScript
- HTML5
- CSS3

### Backend
- Node.js
- Express.js
- JavaScript
- REST API

### Algorithms and Data Structures
- Price-Time Priority
- AVL Trees
- Doubly Linked Lists
- Hash Maps
- FIFO Queues
- FNV-1a Checksum
- Mulberry32 Random Number Generator

### Development and Deployment Tools
- Visual Studio Code
- Git
- GitHub
- npm
- Vercel
- Render

## 📁 9. Project Structure

```text
MatchBook/
│
├── client/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── vercel.json
│   ├── package.json
│   └── vite.config.js
│
├── server/
│   ├── src/
│   │   ├── engine/
│   │   │   ├── naiveEngine.js
│   │   │   └── optimizedEngine.js
│   │   └── ...
│   ├── package.json
│   └── ...
│
├── benchmarks/
│   ├── generate.js
│   └── ...
│
├── screenshots/
│   └── benchmark-dashboard.png
│
├── package.json
├── render.yaml
└── README.md
```

*Note: This is a high-level project structure. Refer to the repository for the complete list of files.*

## 💻 10. Installation and Local Setup

Follow these steps to run MatchBook on your local machine.

### Prerequisites

Install the following:

- Node.js
- npm
- Git
- Visual Studio Code

### Step 1: Clone the Repository

```bash
git clone https://github.com/dattadribathula664-dot/MatchBook1.git
```

### Step 2: Open the Project

```bash
cd MatchBook1
```

### Step 3: Install Dependencies

```bash
npm run install:all
```

### Step 4: Run Tests

```bash
npm test
```

### Step 5: Run Benchmarks

```bash
npm run bench
```

### Step 6: Build the Frontend

```bash
npm run build
```

### Step 7: Start the Application

```bash
npm start
```

For development, use the development scripts provided in the root and client/server package files.

Refer to the relevant `package.json` files for the exact available commands.

## 🔌 11. API Endpoints

The backend provides REST API endpoints for order management, order-book operations, scenarios, and benchmarking.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Check backend health |
| GET | `/api/book` | Retrieve the current order book |
| POST | `/api/orders` | Place a new order |
| GET | `/api/orders/:id` | Retrieve order details |
| POST | `/api/book/reset` | Reset the order book |
| GET | `/api/scenarios` | Retrieve available scenarios |
| POST | `/api/scenarios/:id/load` | Load a scenario |
| POST | `/api/book/burst` | Process a burst of orders |
| GET | `/api/benchmark/results` | Retrieve benchmark results |
| POST | `/api/benchmark/run` | Run a benchmark |

The API is designed to connect the React frontend with the Node.js matching engine.

## ☁️ 12. Deployment Architecture

MatchBook uses separate deployment platforms for the frontend and backend.

### Frontend — Vercel

The React application is deployed on Vercel.

- Framework: Vite
- Root Directory: `client`
- Build Command: `npm run build`
- Output Directory: `dist`

Live Frontend:

https://matchbook-exchange-app.vercel.app

### Backend — Render

The Node.js and Express.js backend is deployed on Render.

Backend URL:

https://matchbook-exchange.onrender.com

Health Endpoint:

https://matchbook-exchange.onrender.com/api/health

### API Communication

The frontend uses `client/vercel.json` to forward `/api/*` requests to the Render backend.

This allows the frontend and backend to communicate through the deployed API route.

**Deployment note:** Render free-tier services may take some time to wake up after inactivity.

## 📸 13. Screenshots

Add screenshots of your actual application and benchmark dashboard in the `screenshots/` folder.

Example:

```markdown
![MatchBook Application](screenshots/matchbook-dashboard.png)

![Benchmark Results](screenshots/benchmark-dashboard.png)
```

These screenshots help demonstrate the user interface, order book, trades, and performance comparison.

## 🧪 14. Testing and Validation

Testing is an important part of the MatchBook project.

The project includes:

- Matching-engine correctness tests.
- Price-Time Priority validation.
- Order insertion and cancellation tests.
- Partial-fill validation.
- Order-book state verification.
- Naive and optimized engine parity checks.
- Benchmark performance testing.

The goal is to ensure that optimization does not change the matching rules or expected trading behavior.

## ⚖️ 15. Project Scope and Limitations

MatchBook is an educational stock exchange simulator designed to demonstrate order matching and algorithm optimization.

The current implementation focuses on:

- Limit buy orders.
- Limit sell orders.
- Price-Time Priority.
- Partial order execution.
- Order cancellation.
- Order-book management.
- Performance benchmarking.

It does not currently aim to implement every feature of a production stock exchange, such as:

- Real-money trading.
- Live market data integration.
- Full exchange authentication and authorization.
- Reserve or iceberg orders.
- Self-trade prevention.
- All exchange-specific matching and market-protection rules.

## 🎓 16. What I Learned

While developing MatchBook, I gained practical experience in:

- Understanding how electronic stock exchanges match orders.
- Implementing algorithms using JavaScript.
- Working with AVL Trees and linked lists.
- Understanding Hash Maps and FIFO queues.
- Applying Price-Time Priority.
- Designing and connecting REST APIs.
- Building a frontend using React.
- Developing backend services using Node.js and Express.
- Comparing algorithm performance.
- Writing tests and validating correctness.
- Using Git and GitHub for version control.
- Deploying full-stack applications using Vercel and Render.

This project helped me understand how choosing the right data structures can significantly improve the performance of a software system.

## 💡 17. Future Enhancements

Possible future improvements include:

- User authentication and account management.
- Real-time order-book updates using WebSockets.
- Live stock-market data integration.
- Market orders and additional order types.
- Interactive trading charts.
- Trade history and portfolio management.
- Improved monitoring and performance dashboards.
- More extensive automated testing.

## 🎤 18. Interview Explanation

**What is MatchBook?**

MatchBook is a full-stack electronic stock exchange simulator that demonstrates how buy and sell orders are matched using the Price-Time Priority algorithm.

**What problem does it solve?**

It simulates how an electronic exchange efficiently processes buy and sell orders while ensuring that the best price and earliest order receive priority.

**What is the difference between the two engines?**

The naive engine uses arrays and linear scanning, while the optimized engine uses AVL Trees, Doubly Linked Lists, and Hash Maps to improve order processing and cancellation performance.

**Why did you use AVL Trees?**

AVL Trees maintain balanced price levels and provide efficient insertion, deletion, and lookup operations.

**Why did you use Doubly Linked Lists?**

They maintain FIFO order at each price level and allow efficient insertion and removal of order nodes.

**Why did you use Hash Maps?**

Hash Maps provide fast order-ID lookup, making cancellation more efficient.

**What is Price-Time Priority?**

It means the best price receives priority, and when prices are equal, the order placed first gets priority.

**What was the main learning outcome?**

The main learning outcome was understanding how algorithms and data structures affect the performance of real-world systems.

---

## 👨‍💻 19. Developer

**Developed as a team project by a team of 3 members.**

This project was developed as part of a practical software development project to explore algorithms, data structures, full-stack development, and performance optimization.

**GitHub Repository:**  
https://github.com/dattadribathula664-dot/MatchBook1

**Live Application:**  
https://matchbook-exchange-app.vercel.app

---

<p align="center">
  <strong>MatchBook — Understanding how electronic exchanges work, one order at a time.</strong>
</p>