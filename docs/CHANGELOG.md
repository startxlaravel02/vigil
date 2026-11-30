# Changelog

Running log of what's actually been built, in plain terms, newest first. For the list of monitor
types removed/restored in the focus-narrowing pass, see `docs/REMOVED-MONITOR-TYPES.md`. For durable
architectural reasoning, see `docs/DECISIONS.md`.

## 2026-11-30 — Mail Server monitor restored

Reached Site24x7's "Add an SMTP Server" monitor and compared it against the already-restored
`mail_delivery`. They're genuinely different: `mail_server` just connects and does a protocol
handshake (SMTP/POP3/IMAP greeting, optional STARTTLS/TLS upgrade, optional login) — no email is
sent, so it's fast (under 2s typical) and cheap enough to run every few minutes, unlike
`mail_delivery`'s full send-then-poll-for-arrival test (5-10+ seconds). Restored verbatim from git
history (commit `351531e`) — same pattern as the other restorations, no code changes needed since
the shared `LineClient` helper it depends on was untouched.

Verified against real targets: config validation (missing host, invalid protocol), the SSRF guard
blocking a loopback target, a clean failure message against an unreachable host, and a real
connect-and-greeting check against siteffects.com's own mail server for both SMTP (port 465/TLS)
and IMAP (port 993/TLS) — both returned the server's real greeting banner.

Hit a real, confirmed-not-a-bug snag during testing: TLS to the server's IP intermittently timed
out while TLS to its hostname worked instantly — isolated down to raw TCP connect vs. TLS-to-IP vs.
TLS-to-hostname, confirming it was the server/firewall rejecting direct-IP TLS connections
(something Vigil's SSRF guard always does, by design, to prevent DNS-rebinding — it resolves the
host once and connects to that exact IP). The user adjusted something server-side (likely an IP
allowlist) and it started working consistently afterward — no code change needed, but worth noting
as a real-world interaction between the IP-pinning SSRF defense and servers that gate TLS by
expected hostname/IP-reputation at the firewall layer.

Not yet pushed — kept local per request until the user has tested it themselves.

## 2026-11-28 — Mail Delivery monitor restored

Reached Site24x7's "Mail Delivery" monitor while going through their feature set. Unlike
`mail_server` (just a connection/login check), this sends a real test email through an SMTP server
and confirms it actually shows up in a receiving mailbox over IMAP or POP3 — a true end-to-end
delivery test. Restored verbatim from git history (commit `351531e`,
`backend/src/checks/mail-delivery/index.js`) — the code didn't depend on anything else that was
removed (`nodemailer`, `imapflow` and the shared `LineClient` POP3 helper were all still present
and unchanged), so this was a clean re-registration, not a rebuild.

Give it an SMTP account to send through, a receiving mailbox (IMAP or POP3) to confirm delivery in,
and a recipient address — each check sends a uniquely-subjected test email, polls the receiving
mailbox until it shows up or the timeout passes, then deletes it. SSRF-guarded on both the SMTP and
receiving hosts, same as every other checker.

Verified: config validation rejects missing required fields with clear messages, the SSRF guard
blocks a loopback SMTP/IMAP target, and an unreachable host fails cleanly ("Sending failed: DNS
lookup failed...") rather than crashing. A full send-then-receive round trip needs a real SMTP
account and mailbox to test against, which wasn't available in this environment — the send and
receive code paths are unmodified from the original, proven implementation.

## 2026-11-28 — Webpage Summary / Domain Summary tab for Webpage Speed monitors

Added a new "Webpage Summary" tab to the `webpage_speed` monitor's detail page, matching the
Webpage Summary / Domain Summary tabs on Site24x7's Page Speed monitor (explicitly requested from
screenshots of those two tabs — their "Page Summary" per-resource waterfall tab, Apdex Score, RUM
sections and multi-browser comparison were explicitly excluded from this pass).

Shows: request/object counts, image/script/CSS counts and sizes, total page size, four pie charts
(content breakdown by requests, by size, by response time, and by domain), a domain table
(First-Party/CDN/Third-Party, request count, size), and two 24-hour trend charts (requests and
duration per domain).

All of this comes from data Lighthouse was already computing on every check
(`lhr.audits['network-requests']`) but Vigil wasn't extracting. `webpage-speed/index.js` now
aggregates it into a small per-type/per-domain rollup (`resourceSummary`) stored in the check's
existing `details` JSONB field — **not** the raw per-resource list, which could run to 20-70+ items
on a busy page and risk the existing 30KB truncation on that column; the aggregated version
measured ~300 bytes on a real page. The same summary is mirrored into `monitor_state.enrichment`
(the existing pattern `website` monitors already use for their Security & Domain tab) for the
"current" view, and the 24-hour trend charts read it straight back out of check history — no new
table, no new write path beyond what every check already does.

One thing worth knowing: this only populates after a **saved** monitor actually runs a check (its
schedule, or "Check now" on the saved monitor) — the unsaved-form "Test now" button doesn't go
through the pipeline that writes this data, so it won't show anything there. The tab says this
plainly when there's no data yet rather than looking broken.

New frontend component: `PieChart.vue` (`frontend/src/components/charts/`) — no pie chart wrapper
existed yet even though ECharts' pie type was already registered.

## 2026-11-28 — Webpage Speed (Lighthouse) monitor restored

Reached Site24x7's "Webpage Speed (Browser)" monitor while going through their feature set one type
at a time. Comparing it to Vigil's Website monitor confirmed it needs a different engine — a real
browser rendering the page, not a raw HTTP request — so this is a new monitor type, `webpage_speed`,
not an addition to Website.

It had already been built once and removed in the focus-narrowing cleanup; recovered the schema and
pass/fail logic from git history (commit `351531e`) rather than rewriting from scratch. Give it a
URL, a device (desktop/mobile), and optionally a minimum performance score and/or a max Largest
Contentful Paint — it launches headless Chrome, runs Lighthouse's performance audit, and tracks
Score, LCP, Cumulative Layout Shift, Total Blocking Time, First Contentful Paint and Speed Index as
separate charts (Vigil's per-metric chart UI already handles any new numeric metric name
automatically, so this needed no frontend code). SSRF-guarded like every other checker. Runs at most
once an hour (`minIntervalSec: 3600`) — Lighthouse is heavy, unlike a normal HTTP check.

**Scope deliberately narrower than Site24x7's version**: no per-resource waterfall, no
side-by-side Chrome/Firefox/Edge comparison. Those would need a `details` JSONB blob that risks the
existing 30KB truncation on heavy pages and bespoke waterfall UI that doesn't exist yet — a
reasonable later addition, not part of this pass.

**Real bug found and fixed while restoring it**: the old code imported `lighthouse`/`chrome-launcher`
directly in the worker process, but that process always runs under `@babel/register` (both `npm run
dev` and `npm start` load it) — and `@babel/register`'s require-hook breaks a lighthouse transitive
dependency's ESM interop under Node 22 (`proxy-agent` throws `(0, debug_1.default) is not a
function`). Confirmed this wasn't a Babel-transform issue (`node_modules` is already excluded from
transform) — it's `pirates` (the require-hook library `@babel/register` uses) interfering process-wide,
with no newer version available that fixes it. The actual Lighthouse run now happens in a plain
`node` child process with no `-r`/`--require` flags (`backend/src/checks/webpage-speed/runner.js`,
talking over stdin/stdout as JSON), which sidesteps the incompatibility and also gives the
heavy Chrome+Lighthouse run its own memory/CPU footprint away from whatever else the worker is
concurrently checking — a real gap, since up to 20 checks can run concurrently in one worker
process with no per-type isolation otherwise.

Also fixed: the shared `check` pg-boss queue's `expireInSeconds` was `120`, but webpage_speed's own
timeout ceiling (`execute.js`'s per-type grace period) can reach up to 250s — a slow run would have
been killed by queue expiry before the check's own timeout logic produced a clean failure message.
Raised to `300`.

Verified against `siteffects.com`: a real run scored 99/100 with LCP 949ms, CLS 0 — consistent with
Site24x7's own test of the same site showing it as a fast, healthy page (different tool and
methodology, so not an exact match, but the same order of magnitude). Also verified: a `maxLcpMs`
threshold set deliberately too low produces a clean "LCP ... is above ..." failure (not a crash or
timeout), and the SSRF guard still blocks a localhost target.

## 2026-11-28 — Adversarial testing on Webpage Speed found and fixed 3 real issues

Asked to test the newly-restored Webpage Speed monitor the way a normal user could misuse or break
it, not just the happy path. Found three real problems:

1. **SSRF gap specific to this checker (the serious one)**. The SSRF guard only validated the entry
   URL's hostname once, before Chrome was even launched — Chrome's own navigation (redirects,
   meta-refresh, JS `location` changes, every sub-resource fetch during the Lighthouse run) was
   completely unguarded, unlike the HTTP-based checkers which pin every single request's resolved IP.
   Reproduced directly: calling the audit script with a private address succeeded with a full
   Lighthouse score and zero guard applied. A monitor added against a page an attacker controls (or
   controls content on) could use this to make the monitoring host's browser reach internal network
   addresses and infer things about them from the check's timing/pass-fail results. Fixed by
   connecting to the launched Chrome via `puppeteer-core` (already a lighthouse dependency) and
   intercepting every request on every page/target for the whole session, re-checking each one's
   resolved hostname against the same private/reserved-IP blocklist every other checker uses
   (`common/ssrf-guard.js`'s `isBlockedIp`) and aborting anything that doesn't pass — not just the
   one URL the monitor was configured with. Re-verified the original bypass now gets blocked
   (`CHROME_INTERSTITIAL_ERROR`, the target never reached) while a normal public site still audits
   with no behavior change.

2. **A page that fails to load reported a misleading result.** When the main document can't be
   loaded properly (bad status code, DNS failure, server not responding), Lighthouse's own audits
   come back with every metric as `undefined` and `score: null` — but it does hand back a clear
   `errorMessage` explaining why. The checker was discarding that and would have shown something
   like "Score 0, LCP null ms" instead of the actual reason. Fixed: that case is now detected and the
   check fails with Lighthouse's own explanation (e.g. the real status code it hit) instead of an
   unhelpful null-metrics result. (Note: an earlier read of this as "a 404 page scores 100" was
   re-checked and was a false alarm — the test URL used actually returns a real HTTP 200, a common
   soft-404 pattern; a page that genuinely errors is handled correctly after this fix.)

3. **Concurrent runs measurably corrupt each other's scores.** 5 concurrent Lighthouse runs against
   the same healthy, consistently-99-100-scoring site produced scores of 100/82/100/100/90, purely
   from CPU contention between the headless Chrome instances — nothing about the site changed. A user
   running this from multiple locations, or whose scheduler tick happens to overlap with other
   checks, would see noisy scores and could wrongly read that as the monitored site degrading. Fixed
   with a small in-process semaphore (`WEBPAGE_SPEED_CONCURRENCY`, default 2) specific to this check
   type — extra runs simply queue instead of competing for CPU. Re-verified: the same 5-concurrent
   test now scores a clean 100 across the board, at the cost of the batch taking longer overall
   (a deliberate trade-off — a trustworthy score matters more than a fast one for a monitoring tool).

One thing checked and ruled out as a non-issue: whether the monitor form's visible "Timeout (ms)"
field misleads users since the actual Lighthouse run always takes at least 120 seconds regardless of
what's configured. Confirmed this already works correctly — `MonitorFormPage.vue` copies a selected
type's own `defaults` (including `timeoutMs: 120000`) onto the form the moment the type is chosen,
so a user adding this monitor type already sees the right expectation pre-filled, not the generic
10-second default.

## 2026-11-27 — Dynamic auth for Website & File upload monitors

The `auth` field on these two monitor types now supports two new modes besides the existing
None/Basic/Bearer/API-key:

- **Login** — give it a login URL + username/password, it logs in once, pulls a token (or a
  session cookie) out of the response, and reuses it until a check gets a 401.
- **OAuth2 Refresh Token** — give it a refresh token (obtained once, outside Vigil), it trades it
  for a short-lived access token and automatically re-trades when that expires (`expires_in`-aware,
  refreshes ~15s early so a check right at the boundary doesn't get caught mid-expiry).

No new monitor type and no frontend code — both ride the existing schema-driven form. New shared
module: `backend/src/checks/common/auth-flow.js` (`resolveAuth`/`reauth`), wired into
`website/index.js` and `file-upload/index.js`'s `run()`.

**Adversarial testing done** (not just the happy path): wrong token-path in the login response,
wrong credentials, missing required fields (caught at config-validation, before any network call),
`injectAs: cookie` against a server that doesn't set one, a target that 401s no matter what (confirms
exactly one retry, not a loop), a login URL blocked by the SSRF guard, and — the one that actually
found a bug — **10 concurrent checks for the same monitor starting from an empty cache**. That
produced 10 independent logins racing each other and one spurious "Down" from a token another
request's login had just overwritten. Fixed with a single-flight cache (`ctx.authCache.inFlight()`
in `runner.service.js`): concurrent callers now await the same in-flight login instead of each
starting their own. Re-tested at 5 trials × 5 concurrent and 1 trial × 10 concurrent — exactly one
login call each time, zero spurious failures.

Also fixed in the same pass: File upload's clean-up (delete) step could flip an otherwise-successful
upload+fetch into a failed check if the delete call itself failed — it's now non-fatal.

## 2026-11-27 — File upload monitor restored

Removed in the focus-narrowing pass, then explicitly brought back (the user wants it even without a
real upload endpoint to test against yet). Verified end-to-end against a throwaway local test server
(`backend/scripts/test-upload-server.js`, kept in the repo for future testing) covering both the
pass and fail paths.

## 2026-11-25 — Narrowed focus to the Website monitor

Removed 19 other monitor types, the mail/mailbox product, outgoing webhooks + non-email/in-app alert
channels, the billing/Stripe UI, the staff admin console, and scheduled reports — see
`docs/REMOVED-MONITOR-TYPES.md` for the full list and why each one went. `ssl`, `domain_expiry` and
`blocklist` stayed as internal checks that run automatically on every Website monitor, surfaced on
its new **Security & Domain** tab (domain registration/expiry, SSL certificate, DNS blocklist
reputation, and Google Safe Browsing malware/phishing if `GOOGLE_SAFE_BROWSING_API_KEY` is set).

Also shipped in this pass: a GeoMap component for the "By location" card (bordered two-tone circles,
a "View by" switch between Response Time/Current Status/Availability, a horizontal piecewise color
legend, working zoom that doesn't reset on re-render); a per-check detail view in the Checks tab; a
fix for the `enforce2fa` column name that silently broke every organization-settings save; and a fix
for a WHOIS date-parsing bug that corrupted ISO timestamps with fractional seconds.
