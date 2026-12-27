import { useState } from 'react';
import { Activity, ListOrdered, Trash2 } from 'lucide-react';

export default function TradeTape({ trades, resting, busy, onCancelOrder }) {
  const [view, setView] = useState('trades');

  const restingBids = resting?.bids || [];
  const restingAsks = resting?.asks || [];
  const restingAll = [
    ...restingAsks.slice(0, 25),
    ...restingBids.slice(0, 25),
  ];

  return (
    <section className="panel">
      <div className="panel-header">
        <div className="panel-title">
          {view === 'trades' ? (
            <>
              <Activity size={15} color="#f59e0b" /> Executed Trades
            </>
          ) : (
            <>
              <ListOrdered size={15} color="#3b82f6" /> Resting FIFO Queues
            </>
          )}
        </div>
        <div className="pill-tabs">
          <button
            className={`pill-tab ${view === 'trades' ? 'active' : ''}`}
            onClick={() => setView('trades')}
          >
            Trades ({trades.length})
          </button>
          <button
            className={`pill-tab ${view === 'resting' ? 'active' : ''}`}
            onClick={() => setView('resting')}
          >
            Resting ({restingBids.length + restingAsks.length})
          </button>
        </div>
      </div>

      {view === 'trades' ? (
        <div className="table-wrap">
          {trades.length === 0 ? (
            <div className="empty-state">
              No trades executed yet. Submit a crossing order (click <strong>Cross Book</strong>) or load Example 1 / 2.
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Match (Buy–Sell)</th>
                  <th className="num">Price</th>
                  <th className="num">Qty</th>
                  <th>Fill Type</th>
                </tr>
              </thead>
              <tbody>
                {trades.map((t) => (
                  <tr key={t.tradeId}>
                    <td className="mono" style={{ color: 'var(--text-dim)' }}>{t.tradeId}</td>
                    <td className="mono">
                      <span style={{ color: 'var(--bid)' }}>{t.buyOrderId}</span>
                      <span style={{ color: 'var(--text-dim)' }}>–</span>
                      <span style={{ color: 'var(--ask)' }}>{t.sellOrderId}</span>
                    </td>
                    <td className="num mono" style={{ fontWeight: 600 }}>
                      {t.price.toLocaleString()}
                    </td>
                    <td className="num mono">{t.qty.toLocaleString()}</td>
                    <td>
                      {t.restingPartialFill ? (
                        <span className="badge amber">Partial</span>
                      ) : (
                        <span className="badge bid">Full</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="table-wrap">
          {restingAll.length === 0 ? (
            <div className="empty-state">No resting orders in the book.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Side</th>
                  <th className="num">Price</th>
                  <th className="num">Qty</th>
                  <th className="num">Seq (t)</th>
                  <th className="num">Cancel</th>
                </tr>
              </thead>
              <tbody>
                {restingAll.map((o) => (
                  <tr key={o.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{o.id}</td>
                    <td>
                      <span className={`badge ${o.side === 'BUY' ? 'bid' : 'ask'}`}>
                        {o.side}
                      </span>
                    </td>
                    <td className="num mono">{o.price.toLocaleString()}</td>
                    <td className="num mono">
                      {o.qty.toLocaleString()}
                      {o.qty < o.origQty ? (
                        <span style={{ color: 'var(--amber)', fontSize: 10, marginLeft: 4 }}>
                          /{o.origQty}
                        </span>
                      ) : null}
                    </td>
                    <td className="num mono" style={{ color: 'var(--text-dim)' }}>{o.timestamp}</td>
                    <td className="num">
                      <button
                        className="btn sm"
                        disabled={busy}
                        title={`Cancel order ${o.id} in O(1)`}
                        onClick={() => onCancelOrder(o.id)}
                      >
                        <Trash2 size={11} color="#ef4444" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
