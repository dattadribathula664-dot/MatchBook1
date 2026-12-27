import { Side } from '../engine/types.js';

/**
 * Built-in educational scenarios matching the MatchBook specification.
 * All prices are integer ticks.
 */
export const SCENARIOS = {
  example1: {
    id: 'example1',
    name: 'Sample Example 1 (BUY Cross)',
    description:
      'Resting SELL orders S1(100,5,t=1), S2(100,4,t=2), S3(101,6,t=3). Incoming BUY B1(101,7,t=4) fills S1 completely and partially fills S2 at resting price 100.',
    expectedSummary: 'Trades: B1–S1 (100×5), B1–S2 (100×2). S2 retains 2; S3 untouched. bestAsk=100, bestBid=null.',
    orders: [
      { id: 'S1', side: Side.SELL, price: 100, qty: 5, timestamp: 1 },
      { id: 'S2', side: Side.SELL, price: 100, qty: 4, timestamp: 2 },
      { id: 'S3', side: Side.SELL, price: 101, qty: 6, timestamp: 3 },
      { id: 'B1', side: Side.BUY, price: 101, qty: 7, timestamp: 4 },
    ],
  },
  example2: {
    id: 'example2',
    name: 'Sample Example 2 (SELL Cross)',
    description:
      'Resting BUY orders B1(100,3,t=1), B2(100,4,t=2), B3(99,5,t=3). Incoming SELL S1(99,4,t=4) fills B1 completely and partially fills B2 at resting price 100.',
    expectedSummary: 'Trades: B1–S1 (100×3), B2–S1 (100×1). B2 retains 3; B3 untouched. bestBid=100, bestAsk=null.',
    orders: [
      { id: 'B1', side: Side.BUY, price: 100, qty: 3, timestamp: 1 },
      { id: 'B2', side: Side.BUY, price: 100, qty: 4, timestamp: 2 },
      { id: 'B3', side: Side.BUY, price: 99, qty: 5, timestamp: 3 },
      { id: 'S1', side: Side.SELL, price: 99, qty: 4, timestamp: 4 },
    ],
  },
  exercise: {
    id: 'exercise',
    name: 'Spec Exercise (6-Step Walkthrough)',
    description:
      'S1(105,5), S2(103,3), S3(103,4), B1(104,5), B2(106,4), followed by aggressive SELL S4(102,2) resting as new bestAsk.',
    expectedSummary: 'Trades: B1–S2(103×3), B1–S3(103×2), B2–S3(103×2), B2–S1(105×2). Final: bestAsk=102 (S4:2, S1:3), bestBid=null.',
    orders: [
      { id: 'S1', side: Side.SELL, price: 105, qty: 5, timestamp: 1 },
      { id: 'S2', side: Side.SELL, price: 103, qty: 3, timestamp: 2 },
      { id: 'S3', side: Side.SELL, price: 103, qty: 4, timestamp: 3 },
      { id: 'B1', side: Side.BUY, price: 104, qty: 5, timestamp: 4 },
      { id: 'B2', side: Side.BUY, price: 106, qty: 4, timestamp: 5 },
      { id: 'S4', side: Side.SELL, price: 102, qty: 2, timestamp: 6 },
    ],
  },
  liveBook: {
    id: 'liveBook',
    name: 'Seeded Exchange Depth (NSE/Coinbase Style)',
    description:
      'Realistic multi-level limit order book centered around price tick 10000 with multiple FIFO orders at each price level.',
    expectedSummary: '10 bid levels and 10 ask levels ready for live limit/marketable orders and cancellations.',
    orders: [
      // Bids below 10000
      { id: 'B101', side: Side.BUY, price: 9998, qty: 120, timestamp: 1 },
      { id: 'B102', side: Side.BUY, price: 9998, qty: 80, timestamp: 2 },
      { id: 'B103', side: Side.BUY, price: 9997, qty: 150, timestamp: 3 },
      { id: 'B104', side: Side.BUY, price: 9996, qty: 200, timestamp: 4 },
      { id: 'B105', side: Side.BUY, price: 9996, qty: 90, timestamp: 5 },
      { id: 'B106', side: Side.BUY, price: 9995, qty: 310, timestamp: 6 },
      { id: 'B107', side: Side.BUY, price: 9994, qty: 175, timestamp: 7 },
      { id: 'B108', side: Side.BUY, price: 9993, qty: 260, timestamp: 8 },
      { id: 'B109', side: Side.BUY, price: 9992, qty: 400, timestamp: 9 },
      { id: 'B110', side: Side.BUY, price: 9991, qty: 220, timestamp: 10 },
      { id: 'B111', side: Side.BUY, price: 9990, qty: 500, timestamp: 11 },
      { id: 'B112', side: Side.BUY, price: 9989, qty: 190, timestamp: 12 },
      // Asks above 10000
      { id: 'S101', side: Side.SELL, price: 10002, qty: 100, timestamp: 13 },
      { id: 'S102', side: Side.SELL, price: 10002, qty: 140, timestamp: 14 },
      { id: 'S103', side: Side.SELL, price: 10003, qty: 160, timestamp: 15 },
      { id: 'S104', side: Side.SELL, price: 10004, qty: 210, timestamp: 16 },
      { id: 'S105', side: Side.SELL, price: 10004, qty: 110, timestamp: 17 },
      { id: 'S106', side: Side.SELL, price: 10005, qty: 280, timestamp: 18 },
      { id: 'S107', side: Side.SELL, price: 10006, qty: 195, timestamp: 19 },
      { id: 'S108', side: Side.SELL, price: 10007, qty: 240, timestamp: 20 },
      { id: 'S109', side: Side.SELL, price: 10008, qty: 350, timestamp: 21 },
      { id: 'S110', side: Side.SELL, price: 10009, qty: 270, timestamp: 22 },
      { id: 'S111', side: Side.SELL, price: 10010, qty: 460, timestamp: 23 },
      { id: 'S112', side: Side.SELL, price: 10011, qty: 300, timestamp: 24 },
    ],
  },
};

export function listScenarios() {
  return Object.values(SCENARIOS).map(({ id, name, description, expectedSummary, orders }) => ({
    id,
    name,
    description,
    expectedSummary,
    orderCount: orders.length,
  }));
}
