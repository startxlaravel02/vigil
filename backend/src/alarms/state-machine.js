// Pure transition function: no I/O, so it can be tested with table-driven cases.
// prev: { state, consecutiveFailures, consecutiveSuccesses }
// input: { ok, severity ('degraded' | 'down' | null), anomaly, failureThreshold, recoveryThreshold, confirmedDown }
function nextState(prev, input) {
  const failed = !input.ok || input.severity === 'down';
  if (failed) {
    const failures = prev.consecutiveFailures + 1;
    const goDown = input.confirmedDown || failures >= input.failureThreshold;
    return { state: goDown ? 'down' : prev.state, consecutiveFailures: failures, consecutiveSuccesses: 0 };
  }
  const successes = prev.consecutiveSuccesses + 1;
  const degraded = input.severity === 'degraded' || input.anomaly;
  if (prev.state === 'down' && successes < input.recoveryThreshold) {
    return { state: 'down', consecutiveFailures: 0, consecutiveSuccesses: successes };
  }
  return { state: degraded ? 'degraded' : 'up', consecutiveFailures: 0, consecutiveSuccesses: successes };
}

module.exports = { nextState };
