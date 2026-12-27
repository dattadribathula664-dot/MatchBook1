const API_BASE = import.meta.env.VITE_API_URL || '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getBook: (depth = 15, trades = 50) => request(`/book?depth=${depth}&trades=${trades}`),
  submitOrder: (payload) =>
    request('/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  cancelOrder: (id) =>
    request(`/orders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  resetBook: () => request('/book/reset', { method: 'POST' }),
  getScenarios: () => request('/scenarios'),
  loadScenario: (id) => request(`/scenarios/${encodeURIComponent(id)}/load`, { method: 'POST' }),
  runBurst: (count = 500) =>
    request('/book/burst', {
      method: 'POST',
      body: JSON.stringify({ count }),
    }),
  getBenchmarkResults: () => request('/benchmark/results'),
  runLiveBenchmark: (payload) =>
    request('/benchmark/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
