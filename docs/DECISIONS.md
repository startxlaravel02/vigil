# Decisions

Short records of choices that depart from, or interpret, the specification.

1. **Schema-driven monitor forms.** The API publishes a JSON schema per monitor type; the UI renders it. Adding a type is a backend-only change.
2. **Embedded PostgreSQL in development.** With `DATABASE_URL` empty, `npm run dev` starts one, so first run needs no setup. Production requires a real database.
3. **Pure alarm state machine.** `nextState` has no I/O and is table-tested; the service only persists its result.
4. **Keyset pagination for time series.** Checks and audit use cursors; offset would degrade with table size. Other lists use offset so tables can show page numbers.
5. **Access token in memory, refresh in httpOnly cookie.** Avoids token theft via XSS storage; the cost is a refresh call on page load.
6. **SSE over WebSocket for realtime.** One-directional, proxies cleanly, reconnects natively. The token travels as a query parameter because `EventSource` cannot set headers; it is short-lived.
7. **SSRF guard at the socket.** Hostnames are resolved once and the connection is pinned to the validated address, which defeats DNS rebinding. Private targets need an explicit per-probe opt-in.
8. **Mail HTML is sanitised on the server.** The UI renders it with `v-html`, blocks remote images until requested and loads inline images through authenticated blobs.
9. **ECharts behind one wrapper.** Modular imports keep the bundle smaller; palette and tooltips come from one theme module.
10. **Plain JavaScript.** Per the specification: Babel for backend decorators, `jsconfig.json` for editor hints on the frontend.
11. **Self-monitoring.** The seed creates an internal organisation (flagged `is_system`) that monitors Vigil's own API and web app.
12. **Rate limiting per route.** Public ingest endpoints carry their own limits; RUM beacons additionally cap distinct pages per monitor per minute to bound cardinality.
13. **Dynamic auth (login/OAuth2 refresh) is cached in memory, per-monitor, single-flight.** `website`/`file_upload`'s `auth` field supports a one-time login or an OAuth2 refresh-token trade, not just static Basic/Bearer/API-key. The resulting token is kept in a process-local `Map` (same trade-off as `prevMetrics` — a worker restart just costs one extra login, not a correctness issue), not a DB column, to avoid new persisted state for something this cheap to re-derive. Concurrent checks for the same monitor (e.g. two locations) share one in-flight login/refresh via `ctx.authCache.inFlight()` instead of racing independent logins that would invalidate each other's token — confirmed with a 10-concurrent-request test against an empty cache producing exactly one login call.
