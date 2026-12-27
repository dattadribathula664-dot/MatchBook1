/**
 * Doubly-Linked List FIFO Queue for orders sharing the same price level.
 *
 * Operations:
 *   - enqueue(node): O(1) — appends to tail (newest order)
 *   - dequeue():     O(1) — removes from head (oldest order)
 *   - peek():        O(1) — inspects head without removing
 *   - remove(node):  O(1) — removes any arbitrary node via prev/next pointers
 *                           (enables O(1) mid-queue cancellation when combined
 *                            with the orderId -> node Hash Map!)
 */
export class FifoQueue {
  constructor() {
    this.head = null;
    this.tail = null;
    this.size = 0;
  }

  enqueue(node) {
    node.prev = this.tail;
    node.next = null;
    if (this.tail !== null) {
      this.tail.next = node;
    } else {
      this.head = node;
    }
    this.tail = node;
    this.size += 1;
    return node;
  }

  peek() {
    return this.head;
  }

  dequeue() {
    const node = this.head;
    if (node === null) return null;
    const next = node.next;
    this.head = next;
    if (next !== null) {
      next.prev = null;
    } else {
      this.tail = null;
    }
    node.prev = null;
    node.next = null;
    this.size -= 1;
    return node;
  }

  remove(node) {
    if (node === null) return false;
    const prev = node.prev;
    const next = node.next;

    if (prev !== null) {
      prev.next = next;
    } else {
      this.head = next;
    }

    if (next !== null) {
      next.prev = prev;
    } else {
      this.tail = prev;
    }

    node.prev = null;
    node.next = null;
    this.size -= 1;
    return true;
  }

  isEmpty() {
    return this.size === 0;
  }

  toArray() {
    const out = [];
    let cur = this.head;
    while (cur !== null) {
      out.push(cur);
      cur = cur.next;
    }
    return out;
  }
}
