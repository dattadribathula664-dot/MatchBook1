import { useState, useEffect, useCallback } from 'react';
import { CandlestickChart, BarChart3, BookOpen, RefreshCw } from 'lucide-react';
import { api } from './api.js';
import OrderBookPanel from './components/OrderBookPanel.jsx';
import OrderForm from './components/OrderForm.jsx';
import TradeTape from './components/TradeTape.jsx';
import BenchmarkDashboard from './components/BenchmarkDashboard.jsx';
import GuideTab from './components/GuideTab.jsx';

export default function App() {
  const [tab, setTab] = useState('terminal');
  const [bookState, setBookState] = useState(null);
  const [scenarios, setScenarios] = useState([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);

  const notify = (type, message) => {
    setToast({ type, message });
  };

  const refreshBook = useCallback(async () => {
    try {
      const state = await api.getBook(15, 60);
      setBookState(state);
    } catch (err) {
      notify('error', `Failed to load order book: ${err.message}`);
    }
  }, []);

  useEffect(() => {
    refreshBook();
    api
      .getScenarios()
      .then((res) => setScenarios(res.scenarios || []))
      .catch(() => {});
  }, [refreshBook]);

  const handleSubmitOrder = async (payload) => {
    setBusy(true);
    try {
      const res = await api.submitOrder(payload);
      setBookState(res.state);
      const fills = res.result.fillsCount;
      const rested = res.result.rested ? `, ${res.result.remainingQty} rested` : '';
      notify(
        'success',
        `${payload.side} ${res.order.id} (${payload.qty} @ ${payload.price}): ${fills} trade(s) executed${rested} · ${res.latencyUs} µs`
      );
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCancelOrder = async (id) => {
    setBusy(true);
    try {
      const res = await api.cancelOrder(id);
      setBookState(res.state);
      notify('info', `Cancelled order ${id} via O(1) lookup + DLL unlink · ${res.latencyUs} µs`);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadScenario = async (id) => {
    setBusy(true);
    try {
      const res = await api.loadScenario(id);
      setBookState(res.state);
      setTab('terminal');
      notify('info', `Loaded scenario: ${res.scenario.name}`);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResetBook = async () => {
    setBusy(true);
    try {
      const res = await api.resetBook();
      setBookState(res.state);
      notify('info', 'Order book cleared.');
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRunBurst = async (count) => {
    setBusy(true);
    try {
      const res = await api.runBurst(count);
      setBookState(res.state);
      notify(
        'success',
        `Burst complete: ${res.eventsProcessed.toLocaleString()} events, ${res.tradesAdded.toLocaleString()} trades, ${res.cancellations} cancels in ${res.elapsedMs} ms (${res.throughputOpsPerSec.toLocaleString()} ops/s)`
      );
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const depth = bookState?.depth;
  const stats = bookState?.stats;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">MB</div>
          <div>
            <div className="brand-title">MatchBook</div>
            <div className="brand-sub">Price-Time Priority Matching Engine</div>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Primary navigation">
          <button
            className={`nav-tab ${tab === 'terminal' ? 'active' : ''}`}
            onClick={() => setTab('terminal')}
          >
            <CandlestickChart size={15} /> Order Book Terminal
          </button>
          <button
            className={`nav-tab ${tab === 'benchmark' ? 'active' : ''}`}
            onClick={() => setTab('benchmark')}
          >
            <BarChart3 size={15} /> Benchmark Dashboard
          </button>
          <button
            className={`nav-tab ${tab === 'guide' ? 'active' : ''}`}
            onClick={() => setTab('guide')}
          >
            <BookOpen size={15} /> Algorithm &amp; Interview
          </button>
        </nav>

        <div className="topbar-meta">
          <span className="status-pill">
            <span className="status-dot" /> AVL + FIFO + HashMap
          </span>
          <button className="btn sm" onClick={refreshBook} title="Refresh snapshot">
            <RefreshCw size={12} />
          </button>
        </div>
      </header>

      <main className="main-content">
        {toast && (
          <div className={`toast ${toast.type}`}>
            <span>{toast.message}</span>
            <button
              className="link-btn"
              style={{ color: 'inherit', opacity: 0.8 }}
              onClick={() => setToast(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {tab === 'terminal' && (
          <>
            <div className="kpi-strip">
              <div className="kpi-card">
                <div className="kpi-label">Best Bid</div>
                <div className="kpi-value bid">
                  {depth?.bestBid !== null && depth?.bestBid !== undefined
                    ? depth.bestBid.toLocaleString()
                    : '—'}
                </div>
                <div className="kpi-sub">O(1) cached max</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Best Ask</div>
                <div className="kpi-value ask">
                  {depth?.bestAsk !== null && depth?.bestAsk !== undefined
                    ? depth.bestAsk.toLocaleString()
                    : '—'}
                </div>
                <div className="kpi-sub">O(1) cached min</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Spread</div>
                <div className="kpi-value amber">
                  {depth?.spread !== null && depth?.spread !== undefined
                    ? `${depth.spread.toLocaleString()} ticks`
                    : '—'}
                </div>
                <div className="kpi-sub">integer tick delta</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Active Orders</div>
                <div className="kpi-value accent">
                  {(stats?.activeOrders ?? 0).toLocaleString()}
                </div>
                <div className="kpi-sub">
                  {stats?.bidLevels ?? 0}B / {stats?.askLevels ?? 0}A price levels
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Trades Executed</div>
                <div className="kpi-value">
                  {(stats?.tradesExecuted ?? 0).toLocaleString()}
                </div>
                <div className="kpi-sub">
                  {(stats?.partialFills ?? 0).toLocaleString()} partial fills
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Cancellations</div>
                <div className="kpi-value">
                  {(stats?.cancellations ?? 0).toLocaleString()}
                </div>
                <div className="kpi-sub">O(1) DLL unlink</div>
              </div>
            </div>

            <div className="terminal-grid">
              <OrderForm
                depth={depth}
                scenarios={scenarios}
                activeScenarioId={bookState?.activeScenarioId}
                busy={busy}
                onSubmitOrder={handleSubmitOrder}
                onCancelOrder={handleCancelOrder}
                onLoadScenario={handleLoadScenario}
                onResetBook={handleResetBook}
                onRunBurst={handleRunBurst}
              />
              <OrderBookPanel depth={depth} />
              <TradeTape
                trades={bookState?.recentTrades || []}
                resting={bookState?.resting}
                busy={busy}
                onCancelOrder={handleCancelOrder}
              />
            </div>
          </>
        )}

        {tab === 'benchmark' && <BenchmarkDashboard />}

        {tab === 'guide' && <GuideTab onLoadScenario={handleLoadScenario} />}
      </main>

      <footer className="footer">
        <span>MatchBook — Educational Price-Time Priority Limit Order Matching Engine (Integer Ticks)</span>
        <span>Self-Balancing AVL Trees · Doubly-Linked List FIFO Queues · Hash Map O(1) Lookup</span>
      </footer>
    </div>
  );
}
