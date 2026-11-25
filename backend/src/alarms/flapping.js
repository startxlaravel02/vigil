const WINDOW_MS = 10 * 60 * 1000;
const MAX_CHANGES = 5;

// recentChanges: ISO timestamps of state changes. Flapping starts above 5 changes in 10 minutes and ends once the monitor has been stable for 10 minutes.
function evaluateFlapping(recentChanges, now, wasFlapping, addChange) {
  const cutoff = now - WINDOW_MS;
  const changes = [...recentChanges, ...(addChange ? [new Date(now).toISOString()] : [])].filter((t) => new Date(t).getTime() >= cutoff);
  const flapping = changes.length > MAX_CHANGES || (wasFlapping && changes.length > 0);
  return { flapping, changes, started: flapping && !wasFlapping, ended: !flapping && wasFlapping };
}

module.exports = { evaluateFlapping, WINDOW_MS, MAX_CHANGES };
