import { useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Play, CheckCircle2, AlertTriangle, Gauge, Cpu, Clock, Database } from 'lucide-react';
import { api } from '../api.js';

const tooltipStyle = {
  backgroundColor: '#111821',
  border: '1px solid #2b384b',
  borderRadius: '8px',
  fontSize: '12px',
  fontFamily: 'JetBrains Mono, monospace',
};

function fmtNum(n) {
  if (n === null || n === undefined) return '—';
  return Number(n).toLocaleString();
}

export default function BenchmarkDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [logScale, setLogScale] = useState(true);

  // Live side-by-side runner state
  const [liveEvents, setLiveEvents] = useState(10000);
  const [liveActive, setLiveActive] = useState(2000);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveResult, setLiveResult] = useState(null);
  const [liveError, setLiveError] = useState('');

  useEffect(() => {
    api
      .getBenchmarkResults()
      .then((res) => setData(res))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleRunLive = async () => {
    setLiveBusy(true);
    setLiveError('');
    try {
      const res = await api.runLiveBenchmark({
        totalEvents: Number(liveEvents),
        targetActiveOrders: Number(liveActive),
      });
      setLiveResult(res);
    } catch (err) {
      setLiveError(err.message);
    } finally {
      setLiveBusy(false);
    }
  };

  if (loading) {
    return <div className="panel"><div className="empty-state">Loading benchmark results…</div></div>;
  }

  if (error || !data) {
    return (
      <div className="panel">
        <div className="empty-state" style={{ color: '#fecaca' }}>
          {error || 'No benchmark data found.'}
        </div>
      </div>
    );
  }

  const results = data.results || [];
  const peakThroughput = Math.max(...results.map((r) => r.optimized.throughputOpsPerSec));
  const bestSpeedupRow = results
    .filter((r) => r.speedupFactor !== null)
    .sort((a, b) => b.speedupFactor - a.speedupFactor)[0];
  const row100k = results.find((r) => r.totalEvents === 100000) || results[0];
  const allParityOk = results
    .filter((r) => r.parityVerified !== null)
    .every((r) => r.parityVerified === true);

  // Chart datasets
  const throughputData = results.map((r) => ({
    label: r.label,
    Optimized: r.optimized.throughputOpsPerSec,
    Naive: r.naive && !r.naive.timedOut ? r.naive.throughputOpsPerSec : null,
  }));

  const timeData = results.map((r) => ({
    label: r.label,
    Optimized: r.optimized.totalTimeMs,
    Naive: r.naive && !r.naive.timedOut ? r.naive.totalTimeMs : null,
  }));

  const splitLatencyOptData = results.map((r) => ({
    label: r.label,
    Insert: r.optimized.avgInsertUs,
    Match: r.optimized.avgMatchUs,
    Cancel: r.optimized.avgCancelUs,
  }));

  const splitLatencyCompareData = results
    .filter((r) => r.naive && !r.naive.timedOut)
    .flatMap((r) => [
      {
        op: `Insert (${r.label})`,
        Naive: r.naive.avgInsertUs,
        Optimized: r.optimized.avgInsertUs,
      },
      {
        op: `Match (${r.label})`,
        Naive: r.naive.avgMatchUs,
        Optimized: r.optimized.avgMatchUs,
      },
      {
        op: `Cancel (${r.label})`,
        Naive: r.naive.avgCancelUs,
        Optimized: r.optimized.avgCancelUs,
      },
    ]);

  const memoryData = results.map((r) => ({
    label: r.label,
    Optimized: r.optimized.peakMemoryMB,
    Naive: r.naive && !r.naive.timedOut ? r.naive.peakMemoryMB : null,
  }));

  return (
    <div>
      {/* KPI Strip */}
      <div className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">Peak Optimized Throughput</div>
          <div className="kpi-value bid">{fmtNum(peakThroughput)}</div>
          <div className="kpi-sub">orders / second (avg 5 runs)</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Max Verified Speedup</div>
          <div className="kpi-value accent">
            {bestSpeedupRow ? `${bestSpeedupRow.speedupFactor}×` : '—'}
          </div>
          <div className="kpi-sub">
            at {bestSpeedupRow?.label} ({fmtNum(bestSpeedupRow?.optimized?.maxActiveOrders)} max active)
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">100K Avg Match Latency</div>
          <div className="kpi-value amber">{row100k?.optimized?.avgMatchUs} µs</div>
          <div className="kpi-sub">
            vs {row100k?.naive?.avgMatchUs ?? '—'} µs naive
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">1M Events Total Time</div>
          <div className="kpi-value">
            {results.find((r) => r.totalEvents === 1000000)?.optimized?.totalTimeMs ?? '—'} ms
          </div>
          <div className="kpi-sub">AVL + FIFO DLL + HashMap</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Log & Book Parity</div>
          <div className="kpi-value bid" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={20} /> {allParityOk ? 'IDENTICAL' : 'CHECK'}
          </div>
          <div className="kpi-sub">FNV-1a trade + book checksum</div>
        </div>
      </div>

      {/* Charts 2x2 Grid */}
      <div className="charts-grid">
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <Gauge size={15} color="#10b981" /> Throughput (orders / sec)
            </div>
            <span className="badge bid">Higher is better</span>
          </div>
          <div className="panel-body">
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={throughputData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="label" stroke="#8b9bb0" fontSize={11} />
                  <YAxis stroke="#8b9bb0" fontSize={11} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${fmtNum(v)} ops/s`, '']} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Optimized" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Naive" fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <Clock size={15} color="#3b82f6" /> Total Processing Time (ms)
            </div>
            <button className="btn sm" onClick={() => setLogScale((s) => !s)}>
              Scale: {logScale ? 'Log' : 'Linear'}
            </button>
          </div>
          <div className="panel-body">
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={timeData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="label" stroke="#8b9bb0" fontSize={11} />
                  <YAxis
                    stroke="#8b9bb0"
                    fontSize={11}
                    scale={logScale ? 'log' : 'auto'}
                    domain={logScale ? [1, 'auto'] : [0, 'auto']}
                    allowDataOverflow={false}
                  />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${fmtNum(v)} ms`, '']} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="Optimized" stroke="#10b981" strokeWidth={2.5} dot={{ r: 4 }} />
                  <Line type="monotone" dataKey="Naive" stroke="#ef4444" strokeWidth={2.5} dot={{ r: 4 }} connectNulls={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <Cpu size={15} color="#f59e0b" /> Optimized Split Latency (µs / op)
            </div>
            <span className="badge muted">Insert · Match · Cancel</span>
          </div>
          <div className="panel-body">
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={splitLatencyOptData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="label" stroke="#8b9bb0" fontSize={11} />
                  <YAxis stroke="#8b9bb0" fontSize={11} unit="µs" />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v} µs`, '']} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Insert" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Match" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Cancel" fill="#a855f7" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <Database size={15} color="#a855f7" /> Peak Heap Delta (MB)
            </div>
            <span className="badge muted">Space vs Speed trade-off</span>
          </div>
          <div className="panel-body">
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={memoryData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="label" stroke="#8b9bb0" fontSize={11} />
                  <YAxis stroke="#8b9bb0" fontSize={11} unit="MB" />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v} MB`, '']} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Optimized" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Naive" fill="#64748b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      </div>

      {/* Operation-level Naive vs Optimized split latency comparison */}
      <section className="panel" style={{ marginBottom: 14 }}>
        <div className="panel-header">
          <div className="panel-title">
            Naive vs Optimized — Per-Operation Latency Breakdown (µs, Verified Scales)
          </div>
          <span className="badge amber">Insert · Match · Cancel measured separately</span>
        </div>
        <div className="panel-body">
          <div style={{ height: 240, width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={splitLatencyCompareData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="op" stroke="#8b9bb0" fontSize={11} />
                <YAxis stroke="#8b9bb0" fontSize={11} unit="µs" />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v} µs`, '']} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Naive" fill="#ef4444" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Optimized" fill="#10b981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Full Results Table */}
      <section className="panel" style={{ marginBottom: 14 }}>
        <div className="panel-header">
          <div className="panel-title">Recorded Multi-Scale Benchmark Measurements</div>
          <span className="code-chip">
            {data.environment.nodeVersion} · {data.environment.cpuModel}
          </span>
        </div>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <table>
            <thead>
              <tr>
                <th>Scale (Events / Target)</th>
                <th className="num">Naive Time</th>
                <th className="num">Opt Time (5x)</th>
                <th className="num">Speedup</th>
                <th className="num">Opt Ops/s</th>
                <th className="num">Ins / Match / Cxl (µs)</th>
                <th className="num">Opt / Naive MB</th>
                <th className="num">Trades</th>
                <th className="num">Partial Fills</th>
                <th className="num">Max Active</th>
                <th>Parity</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.label}>
                  <td className="mono" style={{ fontWeight: 600 }}>{r.label}</td>
                  <td className="num mono" style={{ color: 'var(--ask)' }}>
                    {r.naive && !r.naive.timedOut ? (
                      <>
                        {fmtNum(r.naive.totalTimeMs)} ms
                        {r.naive.runs < 5 ? (
                          <span style={{ color: 'var(--text-dim)', fontSize: 10 }}> ({r.naive.runs}x)</span>
                        ) : null}
                      </>
                    ) : (
                      <span className="badge muted" title={r.naive?.note || 'Exceeded 25s budget'}>
                        &gt;25s Budget
                      </span>
                    )}
                  </td>
                  <td className="num mono" style={{ color: 'var(--bid)', fontWeight: 600 }}>
                    {fmtNum(r.optimized.totalTimeMs)} ms
                  </td>
                  <td className="num mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                    {r.speedupFactor ? `${r.speedupFactor}×` : '—'}
                  </td>
                  <td className="num mono">{fmtNum(r.optimized.throughputOpsPerSec)}</td>
                  <td className="num mono" style={{ fontSize: 11.5 }}>
                    {r.optimized.avgInsertUs} / {r.optimized.avgMatchUs} / {r.optimized.avgCancelUs}
                  </td>
                  <td className="num mono">
                    {r.optimized.peakMemoryMB} /{' '}
                    {r.naive && !r.naive.timedOut ? r.naive.peakMemoryMB : '—'}
                  </td>
                  <td className="num mono">{fmtNum(r.optimized.tradesExecuted)}</td>
                  <td className="num mono">{fmtNum(r.optimized.partialFills)}</td>
                  <td className="num mono">{fmtNum(r.optimized.maxActiveOrders)}</td>
                  <td>
                    {r.parityVerified === true ? (
                      <span className="badge bid"><CheckCircle2 size={11} /> Verified</span>
                    ) : r.parityVerified === false ? (
                      <span className="badge ask"><AlertTriangle size={11} /> Mismatch</span>
                    ) : (
                      <span className="badge muted">Opt Only</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ padding: '10px 14px', borderTop: '1px solid var(--border)', fontSize: 11.5, color: 'var(--text-muted)' }}>
          Stream mix: {data.config.distribution.initialRestingLimit} initial resting limits,{' '}
          {data.config.distribution.marketableCrossing} marketable crossing orders,{' '}
          {data.config.distribution.cancellations} cancellations,{' '}
          {data.config.distribution.additionalLimit} additional limits (seed{' '}
          <span className="mono">{data.config.seed}</span>, {data.config.priceRepresentation}).
          Naive exceeded the 25s single-run budget at 500K / 100K (aborted after 100,000 events in 28,242.57 ms).
        </div>
      </section>

      {/* Interactive Live Mini-Benchmark Runner */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <Play size={15} color="#10b981" /> Run Live Side-by-Side Race (API)
          </div>
          <span className="badge accent">Real-time Parity Check</span>
        </div>
        <div className="panel-body">
          <div className="live-bench-bar">
            <div className="field" style={{ marginBottom: 0, width: 160 }}>
              <label>Total Events (max 25K)</label>
              <select value={liveEvents} onChange={(e) => setLiveEvents(Number(e.target.value))}>
                <option value={5000}>5,000</option>
                <option value={10000}>10,000</option>
                <option value={20000}>20,000</option>
                <option value={25000}>25,000</option>
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0, width: 160 }}>
              <label>Target Active Book</label>
              <select value={liveActive} onChange={(e) => setLiveActive(Number(e.target.value))}>
                <option value={500}>500 orders</option>
                <option value={2000}>2,000 orders</option>
                <option value={5000}>5,000 orders</option>
                <option value={10000}>10,000 orders</option>
              </select>
            </div>
            <button className="btn primary" onClick={handleRunLive} disabled={liveBusy}>
              <Play size={13} /> {liveBusy ? 'Running race…' : 'Run Naive vs Optimized'}
            </button>
          </div>

          {liveError && (
            <div className="toast error" style={{ marginTop: 12, marginBottom: 0 }}>{liveError}</div>
          )}

          {liveResult && (
            <div className="live-bench-result">
              <div>
                <div className="kpi-label">Speedup</div>
                <div className="kpi-value accent">{liveResult.speedupFactor}×</div>
              </div>
              <div>
                <div className="kpi-label">Optimized</div>
                <div className="kpi-value bid">{liveResult.optimized.totalTimeMs} ms</div>
                <div className="kpi-sub">{fmtNum(liveResult.optimized.throughputOpsPerSec)} ops/s</div>
              </div>
              <div>
                <div className="kpi-label">Naive</div>
                <div className="kpi-value ask">{liveResult.naive.totalTimeMs} ms</div>
                <div className="kpi-sub">{fmtNum(liveResult.naive.throughputOpsPerSec)} ops/s</div>
              </div>
              <div>
                <div className="kpi-label">Opt Split (I / M / C)</div>
                <div className="mono" style={{ fontSize: 13, marginTop: 4 }}>
                  {liveResult.optimized.avgInsertUs} / {liveResult.optimized.avgMatchUs} /{' '}
                  {liveResult.optimized.avgCancelUs} µs
                </div>
                <div className="kpi-sub">Trades: {fmtNum(liveResult.optimized.stats.tradesExecuted)}</div>
              </div>
              <div>
                <div className="kpi-label">Parity Check</div>
                <div className="kpi-value bid" style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <CheckCircle2 size={16} />
                  {liveResult.parityVerified ? 'EXACT MATCH' : 'MISMATCH'}
                </div>
                <div className="kpi-sub mono">chk: {liveResult.optimized.stats.tradeChecksum}</div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
