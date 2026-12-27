import { useState, useEffect } from 'react';
import { Send, Trash2, RotateCcw, Zap } from 'lucide-react';

export default function OrderForm({
  depth,
  scenarios,
  activeScenarioId,
  busy,
  onSubmitOrder,
  onCancelOrder,
  onLoadScenario,
  onResetBook,
  onRunBurst,
}) {
  const [side, setSide] = useState('BUY');
  const [price, setPrice] = useState('10002');
  const [qty, setQty] = useState('150');
  const [customId, setCustomId] = useState('');
  const [cancelId, setCancelId] = useState('');

  // Keep default price sensible when loading small-tick scenarios (e.g. Example 1 @ 100)
  useEffect(() => {
    if (!depth) return;
    if (side === 'BUY' && depth.bestAsk !== null) {
      setPrice(String(depth.bestAsk));
    } else if (side === 'SELL' && depth.bestBid !== null) {
      setPrice(String(depth.bestBid));
    }
  }, [activeScenarioId]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const parsedPrice = Number(price);
    const parsedQty = Number(qty);
    onSubmitOrder({
      side,
      price: parsedPrice,
      qty: parsedQty,
      ...(customId.trim() ? { id: customId.trim() } : {}),
    });
    setCustomId('');
  };

  const handleCancel = (e) => {
    e.preventDefault();
    if (!cancelId.trim()) return;
    onCancelOrder(cancelId.trim());
    setCancelId('');
  };

  const fillJoinBest = () => {
    if (side === 'BUY' && depth?.bestBid !== null) setPrice(String(depth.bestBid));
    if (side === 'SELL' && depth?.bestAsk !== null) setPrice(String(depth.bestAsk));
  };

  const fillCrossBest = () => {
    if (side === 'BUY' && depth?.bestAsk !== null) setPrice(String(depth.bestAsk));
    if (side === 'SELL' && depth?.bestBid !== null) setPrice(String(depth.bestBid));
  };

  return (
    <section className="panel">
      <div className="panel-header">
        <div className="panel-title">
          <Send size={15} color="#10b981" /> Submit Limit Order
        </div>
        <button className="btn sm" onClick={onResetBook} disabled={busy} title="Clear order book">
          <RotateCcw size={12} /> Clear
        </button>
      </div>

      <div className="panel-body">
        <form onSubmit={handleSubmit}>
          <div className="side-toggle">
            <button
              type="button"
              className={`side-btn buy ${side === 'BUY' ? 'active' : ''}`}
              onClick={() => setSide('BUY')}
            >
              BUY
            </button>
            <button
              type="button"
              className={`side-btn sell ${side === 'SELL' ? 'active' : ''}`}
              onClick={() => setSide('SELL')}
            >
              SELL
            </button>
          </div>

          <div className="field">
            <label>
              <span>Limit Price (integer tick)</span>
              <span className="quick-links">
                <button type="button" className="link-btn" onClick={fillJoinBest}>
                  Join Best
                </button>
                <button type="button" className="link-btn" onClick={fillCrossBest}>
                  Cross Book
                </button>
              </span>
            </label>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>

          <div className="field">
            <label>Quantity (units)</label>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </div>

          <div className="field">
            <label>Order ID (optional)</label>
            <input
              type="text"
              placeholder="Auto-generated if blank"
              value={customId}
              onChange={(e) => setCustomId(e.target.value)}
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className={`btn full ${side === 'BUY' ? 'buy-submit' : 'sell-submit'}`}
          >
            Place {side} Limit Order
          </button>
        </form>

        <div className="divider" />

        <form onSubmit={handleCancel}>
          <div className="field">
            <label>Cancel Resting Order by ID — O(1) Lookup</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                placeholder="e.g. B102 or S101"
                value={cancelId}
                onChange={(e) => setCancelId(e.target.value)}
              />
              <button type="submit" className="btn" disabled={busy || !cancelId.trim()}>
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        </form>

        <div className="divider" />

        <div className="field" style={{ marginBottom: 8 }}>
          <label>Quick Scenarios</label>
          <div className="scenario-list">
            {scenarios.map((sc) => (
              <button
                key={sc.id}
                type="button"
                disabled={busy}
                className={`scenario-btn ${activeScenarioId === sc.id ? 'active' : ''}`}
                onClick={() => onLoadScenario(sc.id)}
              >
                <div className="scenario-btn-name">{sc.name}</div>
                <div className="scenario-btn-desc">{sc.expectedSummary}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="divider" />

        <div className="field" style={{ marginBottom: 0 }}>
          <label>Stress Burst (Live Book)</label>
          <div className="btn-row">
            <button
              type="button"
              className="btn sm"
              disabled={busy}
              onClick={() => onRunBurst(500)}
            >
              <Zap size={12} color="#f59e0b" /> +500 events
            </button>
            <button
              type="button"
              className="btn sm"
              disabled={busy}
              onClick={() => onRunBurst(2000)}
            >
              <Zap size={12} color="#f59e0b" /> +2,000 events
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
