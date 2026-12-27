/**
 * MatchBook shared constants and validation helpers.
 * All prices are strictly positive safe integer ticks (never floating point).
 * Example: priceTick = 10050 with tickSize = 100 represents $100.50 / ₹100.50.
 */

export const Side = Object.freeze({
  BUY: 'BUY',
  SELL: 'SELL',
});

export const EventType = Object.freeze({
  ADD: 'ADD',
  CANCEL: 'CANCEL',
});

/**
 * Validates an incoming limit order payload.
 * Throws a descriptive Error if any invariant is violated.
 */
export function validateOrderInput({ id, side, price, qty, timestamp }) {
  if (id === undefined || id === null || String(id).trim() === '') {
    throw new Error('Order id is required');
  }
  if (side !== Side.BUY && side !== Side.SELL) {
    throw new Error(`Invalid order side "${side}". Must be "BUY" or "SELL".`);
  }
  if (!Number.isSafeInteger(price) || price <= 0) {
    throw new Error(`Order price must be a positive integer tick. Received: ${price}`);
  }
  if (!Number.isSafeInteger(qty) || qty <= 0) {
    throw new Error(`Order qty must be a positive integer. Received: ${qty}`);
  }
  if (timestamp !== undefined && (!Number.isSafeInteger(timestamp) || timestamp < 0)) {
    throw new Error(`Order timestamp must be a non-negative integer. Received: ${timestamp}`);
  }
}

/**
 * Canonical comparator for sorting trades or snapshots for parity verification.
 */
export function compareOrdersCanonical(a, b) {
  if (a.side !== b.side) return a.side === Side.BUY ? -1 : 1;
  if (a.price !== b.price) {
    return a.side === Side.BUY ? b.price - a.price : a.price - b.price;
  }
  if (a.timestamp !== b.timestamp) return a.timestamp - b.timestamp;
  return String(a.id).localeCompare(String(b.id));
}
