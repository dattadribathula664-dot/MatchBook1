import { BookOpen, ArrowRight, HelpCircle, Scale } from 'lucide-react';

const COMPLEXITY_ROWS = [
  { op: 'Add resting order', naive: 'O(1)', opt: 'O(log P) (O(1) if price level exists)' },
  { op: 'Find best opposite price', naive: 'O(N)', opt: 'O(log P) — O(1) with cached best level' },
  { op: 'Match one incoming order', naive: 'O(N × F) worst case', opt: 'O(log P + F + L)' },
  { op: 'Cancel by order ID', naive: 'O(N)', opt: 'O(1) lookup + O(1) DLL unlink + O(log P) if level empties' },
  { op: 'Retrieve best bid / ask', naive: 'O(N)', opt: 'O(1) cached (O(log P) tree min/max)' },
  { op: 'Auxiliary space', naive: 'O(N)', opt: 'O(N + P)' },
];

const INTERVIEW_QA = [
  {
    q: '1. Why is a self-balancing ordered tree more suitable than an ordinary array for maintaining price levels?',
    a: 'An unsorted array forces O(N) scans to find the best price on every match. A sorted array gives O(log P) binary search, but inserting or deleting a price level in the middle requires O(P) element shifts. A self-balancing AVL tree guarantees O(log P) height via LL, RR, LR, and RL rotations, so insert, delete, find, and top-K depth traversal all stay logarithmic even when thousands of distinct price levels appear sequentially.',
  },
  {
    q: '2. Why must orders at the same price be processed using FIFO rather than arbitrary ordering?',
    a: 'Price-time priority enforces fairness: when two participants quote the exact same price, the one who exposed their liquidity earlier took market risk longer and must be filled first. Replacing FIFO with a stack (LIFO) or hash-set iteration would reward latecomers, discourage resting limit orders, and widen spreads.',
  },
  {
    q: '3. How would you support cancellation of an order in the middle of a price-level queue without scanning the entire queue?',
    a: 'Combine a Hash Map (orderId → orderNode) with a Doubly-Linked List at each price level. Looking up the node takes O(1). Unlinking it updates only two pointers (node.prev.next and node.next.prev) in O(1) with zero scanning. We only touch the AVL tree (O(log P)) when that price level’s queue becomes completely empty.',
  },
  {
    q: 'Follow-up: Why use integer price ticks instead of floating-point numbers?',
    a: 'IEEE 754 floats cannot represent decimals like 0.1 or 100.05 exactly (e.g., 0.1 + 0.2 !== 0.3). Using floating-point keys in a tree or hash map causes silent price-level mismatches and wrong trade prices. Storing prices as positive safe integer ticks (e.g., 10005 for $100.05) guarantees exact comparisons and deterministic hashing.',
  },
  {
    q: 'Follow-up: What trade-off did you make by adding AVL trees, DLL nodes, and a Hash Map?',
    a: 'Slightly higher memory usage (O(N + P) with prev/next/level pointers) and extra complexity on mutations — at 100K events, Optimized used ~34 MB heap delta vs ~25 MB for Naive. In exchange, throughput jumped from 10.5K ops/sec to 1.12M ops/sec (106.49× faster) and average match latency dropped from 159.31 µs to 0.38 µs.',
  },
];

export default function GuideTab({ onLoadScenario }) {
  return (
    <div className="guide-grid">
      <div>
        <section className="panel" style={{ marginBottom: 14 }}>
          <div className="panel-header">
            <div className="panel-title">
              <Scale size={15} color="#3b82f6" /> Time &amp; Space Complexity
            </div>
            <span className="badge muted">N=orders · P=levels · F=fills · L=lvls</span>
          </div>
          <div className="table-wrap" style={{ maxHeight: 'none' }}>
            <table>
              <thead>
                <tr>
                  <th>Operation</th>
                  <th>Naive (Array Scan)</th>
                  <th>Optimized (AVL + FIFO + Map)</th>
                </tr>
              </thead>
              <tbody>
                {COMPLEXITY_ROWS.map((row) => (
                  <tr key={row.op}>
                    <td style={{ fontWeight: 500 }}>{row.op}</td>
                    <td className="mono" style={{ color: 'var(--ask)' }}>{row.naive}</td>
                    <td className="mono" style={{ color: 'var(--bid)' }}>{row.opt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <BookOpen size={15} color="#10b981" /> Specification Exercise Walkthrough
            </div>
            <button className="btn sm primary" onClick={() => onLoadScenario('exercise')}>
              Load in Terminal <ArrowRight size={12} />
            </button>
          </div>
          <div className="panel-body">
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 10 }}>
              Orders: <span className="code-chip">S1(105,5,t=1)</span>{' '}
              <span className="code-chip">S2(103,3,t=2)</span>{' '}
              <span className="code-chip">S3(103,4,t=3)</span>{' '}
              <span className="code-chip">B1(104,5,t=4)</span>{' '}
              <span className="code-chip">B2(106,4,t=5)</span>{' '}
              <span className="code-chip">S4(102,2,t=6)</span>
            </p>
            <ol style={{ paddingLeft: 18, fontSize: 12.5, color: 'var(--text)', lineHeight: 1.7 }}>
              <li><strong>S1, S2, S3</strong> rest on the ask book: <span className="mono">103 → [S2(3), S3(4)]</span>, <span className="mono">105 → [S1(5)]</span>.</li>
              <li><strong>B1(104, 5)</strong> crosses ask <span className="mono">103</span>: fills <strong>S2 (3 @ 103)</strong> first (FIFO), then partially fills <strong>S3 (2 @ 103)</strong>. S3 retains 2 units.</li>
              <li><strong>B2(106, 4)</strong> consumes remaining <strong>S3 (2 @ 103)</strong>, clears level 103, then partially fills <strong>S1 (2 @ 105)</strong>. S1 retains 3 units.</li>
              <li><strong>After B2:</strong> <span className="mono">bestBid = null</span>, <span className="mono">bestAsk = 105</span> (S1 untouched qty 3).</li>
              <li><strong>S4(102, 2)</strong> arrives with no bids to match, so it rests on the ask book and becomes the new <span className="mono">bestAsk = 102</span>.</li>
            </ol>
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <HelpCircle size={15} color="#f59e0b" /> Architecture &amp; Interview Readiness
          </div>
          <span className="badge amber">Core Q&amp;A</span>
        </div>
        <div className="panel-body">
          {INTERVIEW_QA.map((item) => (
            <div className="qa-card" key={item.q}>
              <div className="qa-q">{item.q}</div>
              <div className="qa-a">{item.a}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
