const { fail } = require('./common/result');

function normalize(result) {
  return {
    ok: !!result.ok, responseMs: result.responseMs ?? null, statusCode: result.statusCode ?? null, message: result.message || (result.ok ? 'OK' : 'Failed'),
    reason: result.reason || null, metrics: result.metrics || {}, details: result.details || {},
  };
}

// Runs one check. It never throws: configuration problems, crashes and hard timeouts all become failed results.
async function execute(def, rawConfig, ctx) {
  const parsed = def.schema.safeParse(rawConfig);
  if (!parsed.success) return fail(`Invalid monitor configuration: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`, { reason: 'other' });
  const hardLimit = ctx.timeoutMs + (def.type === 'webpage_speed' ? 130000 : 5000);
  let timer;
  try {
    const result = await Promise.race([
      def.run(parsed.data, ctx),
      new Promise((resolve) => { timer = setTimeout(() => resolve(fail(`Check timed out after ${ctx.timeoutMs} ms`, { reason: 'timeout' })), hardLimit); }),
    ]);
    return normalize(result);
  } catch (err) {
    return normalize(fail(`Check crashed: ${err.message}`));
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { execute, normalize };
