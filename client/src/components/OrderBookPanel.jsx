import { Layers } from 'lucide-react';

export default function OrderBookPanel({ depth }) {
  if (!depth) {
    return (
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <Layers size={15} color="#3b82f6" /> Limit Order Book
          </div>
        </div>
        <div className="empty-state">Loading order book…</div>
      </section>
    );
  }

  // Show asks high-to-low so best ask sits right above the spread bar
  const asksDesc = [...(depth.asks || [])].reverse();
  const bidsDesc = depth.bids || [];

  const maxLevelQty = Math.max(
    1,
    ...asksDesc.map((l) => l.totalQty),
    ...bidsDesc.map((l) => l.totalQty)
  );

  let askCum = 0;
  const asksWithCum = [...(depth.asks || [])]
    .map((l) => {
      askCum += l.totalQty;
      return { ...l, cumQty: askCum };
    })
    .reverse();

  let bidCum = 0;
  const bidsWithCum = bidsDesc.map((l) => {
    bidCum += l.totalQty;
    return { ...l, cumQty: bidCum };
  });

  return (
    <section className="panel">
      <div className="panel-header">
        <div className="panel-title">
          <Layers size={15} color="#3b82f6" /> Limit Order Book
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span className="code-chip" title="AVL Tree Heights (Balanced O(log P))">
            H:{depth.bidTreeHeight ?? 0}/{depth.askTreeHeight ?? 0}
          </span>
          <span className="badge muted">Ticks (Int)</span>
        </div>
      </div>

      <div className="book-col-head">
        <span>Price</span>
        <span>Qty</span>
        <span>Ords</span>
        <span>Cum</span>
      </div>

      <div className="book-side">
        {asksWithCum.length === 0 ? (
          <div className="empty-state" style={{ padding: '16px' }}>No resting asks</div>
        ) : (
          asksWithCum.map((lvl) => (
            <div className="book-row ask" key={`a-${lvl.price}`}>
              <div
                className="depth-bar"
                style={{ width: `${Math.min(100, (lvl.totalQty / maxLevelQty) * 100)}%` }}
              />
              <span className="price">{lvl.price.toLocaleString()}</span>
              <span>{lvl.totalQty.toLocaleString()}</span>
              <span style={{ color: 'var(--text-muted)' }}>{lvl.orderCount}</span>
              <span style={{ color: 'var(--text-dim)' }}>{lvl.cumQty.toLocaleString()}</span>
            </div>
          ))
        )}
      </div>

      <div className="spread-bar">
        <span style={{ color: 'var(--text-muted)' }}>
          Spread:{' '}
          <strong>
            {depth.spread !== null ? `${depth.spread.toLocaleString()} ticks` : '—'}
          </strong>
        </span>
        <span className="mono" style={{ fontSize: 11, color: 'var(--text-dim)' }}>
          {depth.askLevels}A / {depth.bidLevels}B lvls
        </span>
      </div>

      <div className="book-side">
        {bidsWithCum.length === 0 ? (
          <div className="empty-state" style={{ padding: '16px' }}>No resting bids</div>
        ) : (
          bidsWithCum.map((lvl) => (
            <div className="book-row bid" key={`b-${lvl.price}`}>
              <div
                className="depth-bar"
                style={{ width: `${Math.min(100, (lvl.totalQty / maxLevelQty) * 100)}%` }}
              />
              <span className="price">{lvl.price.toLocaleString()}</span>
              <span>{lvl.totalQty.toLocaleString()}</span>
              <span style={{ color: 'var(--text-muted)' }}>{lvl.orderCount}</span>
              <span style={{ color: 'var(--text-dim)' }}>{lvl.cumQty.toLocaleString()}</span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
