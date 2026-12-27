/**
 * Self-Balancing AVL Tree keyed by integer price ticks.
 *
 * Maintains height balance invariant |height(left) - height(right)| <= 1
 * across every node after insert/delete via LL, RR, LR, and RL rotations.
 *
 * Complexity (P = distinct active price levels):
 *   - find(key):       O(log P)
 *   - insert(key,val): O(log P)
 *   - delete(key):     O(log P)
 *   - findMin/Max():   O(log P)
 *   - top-K ordered:   O(log P + K) — no sorting required!
 *   - Space:           O(P)
 */

class AvlNode {
  constructor(key, value) {
    this.key = key;
    this.value = value;
    this.left = null;
    this.right = null;
    this.height = 1;
  }
}

function getHeight(node) {
  return node === null ? 0 : node.height;
}

function updateHeight(node) {
  const lh = node.left === null ? 0 : node.left.height;
  const rh = node.right === null ? 0 : node.right.height;
  node.height = (lh > rh ? lh : rh) + 1;
}

function getBalance(node) {
  if (node === null) return 0;
  return getHeight(node.left) - getHeight(node.right);
}

function rotateRight(y) {
  const x = y.left;
  const t2 = x.right;

  x.right = y;
  y.left = t2;

  updateHeight(y);
  updateHeight(x);

  return x;
}

function rotateLeft(x) {
  const y = x.right;
  const t2 = y.left;

  y.left = x;
  x.right = t2;

  updateHeight(x);
  updateHeight(y);

  return y;
}

function rebalance(node) {
  updateHeight(node);
  const balance = getBalance(node);

  // Left heavy
  if (balance > 1) {
    if (getBalance(node.left) < 0) {
      node.left = rotateLeft(node.left); // LR case
    }
    return rotateRight(node); // LL case
  }

  // Right heavy
  if (balance < -1) {
    if (getBalance(node.right) > 0) {
      node.right = rotateRight(node.right); // RL case
    }
    return rotateLeft(node); // RR case
  }

  return node;
}

export class AvlTree {
  constructor() {
    this.root = null;
    this.size = 0;
  }

  find(key) {
    let cur = this.root;
    while (cur !== null) {
      if (key < cur.key) {
        cur = cur.left;
      } else if (key > cur.key) {
        cur = cur.right;
      } else {
        return cur.value;
      }
    }
    return null;
  }

  insert(key, value) {
    let inserted = false;
    const _insert = (node) => {
      if (node === null) {
        inserted = true;
        return new AvlNode(key, value);
      }
      if (key < node.key) {
        node.left = _insert(node.left);
      } else if (key > node.key) {
        node.right = _insert(node.right);
      } else {
        node.value = value;
        return node;
      }
      return rebalance(node);
    };

    this.root = _insert(this.root);
    if (inserted) {
      this.size += 1;
    }
    return inserted;
  }

  delete(key) {
    let deleted = false;
    const _delete = (node, targetKey) => {
      if (node === null) return null;

      if (targetKey < node.key) {
        node.left = _delete(node.left, targetKey);
      } else if (targetKey > node.key) {
        node.right = _delete(node.right, targetKey);
      } else {
        deleted = true;
        // Zero or one child
        if (node.left === null) return node.right;
        if (node.right === null) return node.left;

        // Two children: replace with in-order successor (minimum of right subtree)
        let succ = node.right;
        while (succ.left !== null) {
          succ = succ.left;
        }
        node.key = succ.key;
        node.value = succ.value;
        node.right = _delete(node.right, succ.key);
      }

      return rebalance(node);
    };

    this.root = _delete(this.root, key);
    if (deleted) {
      this.size -= 1;
    }
    return deleted;
  }

  findMin() {
    if (this.root === null) return null;
    let cur = this.root;
    while (cur.left !== null) {
      cur = cur.left;
    }
    return cur.value;
  }

  findMax() {
    if (this.root === null) return null;
    let cur = this.root;
    while (cur.right !== null) {
      cur = cur.right;
    }
    return cur.value;
  }

  /**
   * Returns up to `limit` values in ascending key order (best asks first).
   */
  inOrder(limit = Infinity) {
    const result = [];
    const stack = [];
    let cur = this.root;
    while ((cur !== null || stack.length > 0) && result.length < limit) {
      while (cur !== null) {
        stack.push(cur);
        cur = cur.left;
      }
      cur = stack.pop();
      result.push(cur.value);
      cur = cur.right;
    }
    return result;
  }

  /**
   * Returns up to `limit` values in descending key order (best bids first).
   */
  reverseInOrder(limit = Infinity) {
    const result = [];
    const stack = [];
    let cur = this.root;
    while ((cur !== null || stack.length > 0) && result.length < limit) {
      while (cur !== null) {
        stack.push(cur);
        cur = cur.right;
      }
      cur = stack.pop();
      result.push(cur.value);
      cur = cur.left;
    }
    return result;
  }

  height() {
    return getHeight(this.root);
  }

  /**
   * Verifies BST ordering and AVL balance invariant across all nodes (for tests).
   */
  verifyInvariants() {
    const check = (node, min, max) => {
      if (node === null) return { ok: true, count: 0, height: 0 };
      if (node.key <= min || node.key >= max) {
        return { ok: false, reason: `BST order violated at key ${node.key}` };
      }
      const left = check(node.left, min, node.key);
      if (!left.ok) return left;
      const right = check(node.right, node.key, max);
      if (!right.ok) return right;

      const expectedHeight = Math.max(left.height, right.height) + 1;
      if (node.height !== expectedHeight) {
        return {
          ok: false,
          reason: `Height mismatch at key ${node.key}: stored=${node.height}, expected=${expectedHeight}`,
        };
      }
      if (Math.abs(left.height - right.height) > 1) {
        return {
          ok: false,
          reason: `Balance violated at key ${node.key}: left=${left.height}, right=${right.height}`,
        };
      }
      return {
        ok: true,
        count: left.count + right.count + 1,
        height: expectedHeight,
      };
    };

    const res = check(this.root, -Infinity, Infinity);
    if (!res.ok) return res;
    if (res.count !== this.size) {
      return { ok: false, reason: `Size mismatch: tracked=${this.size}, actual=${res.count}` };
    }
    return res;
  }
}
