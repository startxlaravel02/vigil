// Runs in its own plain `node` child process (spawned with no `-r`/`--require` flags) because
// @babel/register's require-hook breaks lighthouse's dependency chain under Node 22's
// require(esm) interop (confirmed: `proxy-agent` throws "debug_1.default is not a function"
// when loaded inside the hooked process, works fine stand-alone). Talks over stdin/stdout as one
// JSON line each way so the parent never has to require this file directly.
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { input += chunk; });
process.stdin.on('end', async () => {
  try {
    const config = JSON.parse(input);
    const [chromeLauncher, lh] = await Promise.all([import('chrome-launcher'), import('lighthouse')]);
    const lighthouse = lh.default;
    let chrome;
    try {
      chrome = await chromeLauncher.launch({ chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] });
    } catch (err) {
      throw new Error(`Chrome could not be started. Install Google Chrome or Chromium on this server. (${err.message})`);
    }
    try {
      const flags = { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: ['performance'] };
      const lhConfig = config.device === 'desktop' ? (await import('lighthouse/core/config/desktop-config.js')).default : undefined;
      const result = await lighthouse(config.url, flags, lhConfig);
      process.stdout.write(JSON.stringify({ lhr: result.lhr }));
    } finally {
      await chrome.kill();
    }
  } catch (err) {
    process.stdout.write(JSON.stringify({ error: err.message }));
  }
});
