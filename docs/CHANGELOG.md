# Changelog

Running log of what's actually been built, in plain terms, newest first. For the list of monitor
types removed/restored in the focus-narrowing pass, see `docs/REMOVED-MONITOR-TYPES.md`. For durable
architectural reasoning, see `docs/DECISIONS.md`.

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
