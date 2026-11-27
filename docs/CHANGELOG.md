# Changelog

Running log of what's actually been built, in plain terms, newest first. For the list of monitor
types removed/restored in the focus-narrowing pass, see `docs/REMOVED-MONITOR-TYPES.md`. For durable
architectural reasoning, see `docs/DECISIONS.md`.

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
