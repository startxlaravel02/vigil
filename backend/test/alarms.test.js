const { nextState } = require('../src/alarms/state-machine');
const { evaluateFlapping } = require('../src/alarms/flapping');
const { evaluateThreshold } = require('../src/alarms/thresholds');

const base = { ok: true, severity: null, anomaly: false, failureThreshold: 2, recoveryThreshold: 2, confirmedDown: false };
const up = { state: 'up', consecutiveFailures: 0, consecutiveSuccesses: 3 };

describe('state machine', () => {
  test('stays up until the failure threshold is reached', () => {
    const one = nextState(up, { ...base, ok: false });
    expect(one.state).toBe('up');
    expect(nextState(one, { ...base, ok: false }).state).toBe('down');
  });
  test('confirmed failures go down immediately', () => {
    expect(nextState(up, { ...base, ok: false, confirmedDown: true }).state).toBe('down');
  });
  test('needs consecutive successes to recover', () => {
    const down = { state: 'down', consecutiveFailures: 2, consecutiveSuccesses: 0 };
    const first = nextState(down, base);
    expect(first.state).toBe('down');
    expect(nextState(first, base).state).toBe('up');
  });
  test('degraded severity and anomalies mark the monitor degraded', () => {
    expect(nextState(up, { ...base, severity: 'degraded' }).state).toBe('degraded');
    expect(nextState(up, { ...base, anomaly: true }).state).toBe('degraded');
  });
});

describe('flapping', () => {
  const now = Date.parse('2026-01-01T12:00:00Z');
  const at = (minAgo) => new Date(now - minAgo * 60000).toISOString();
  test('more than five changes in ten minutes starts flapping', () => {
    const r = evaluateFlapping([at(9), at(8), at(7), at(6), at(5)], now, false, true);
    expect(r).toMatchObject({ flapping: true, started: true });
  });
  test('old changes fall out of the window and flapping ends', () => {
    const r = evaluateFlapping([at(30), at(25)], now, true, false);
    expect(r).toMatchObject({ flapping: false, ended: true });
  });
});

describe('thresholds', () => {
  const now = Date.parse('2026-01-01T12:00:00Z');
  const row = (minAgo, ms) => ({ checked_at: new Date(now - minAgo * 60000).toISOString(), response_ms: ms, status_code: 200, metrics: {} });
  test('for_minutes requires every sample in the window to breach', () => {
    const t = { mode: 'for_minutes', n: 5, metric: 'responseMs', op: '>', value: 500 };
    const rows = [row(0, 900), row(1, 800), row(3, 700), row(5, 650)];
    expect(evaluateThreshold(t, rows, now)).toBe(true);
    expect(evaluateThreshold(t, [row(0, 900), row(2, 100), row(5, 800)], now)).toBe(false);
  });
  test('avg_n averages the latest samples', () => {
    const t = { mode: 'avg_n', n: 3, metric: 'responseMs', op: '>', value: 500 };
    expect(evaluateThreshold(t, [row(0, 900), row(1, 600), row(2, 100)], now)).toBe(true);
    expect(evaluateThreshold(t, [row(0, 900), row(1, 600)], now)).toBe(false);
  });
});
