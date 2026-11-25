# Architecture

```
Browser (Vue SPA) ──REST + SSE──▶ API (NestJS) ──▶ PostgreSQL ◀── pg-boss queue
                                      │                              ▲
                          scheduler ──┴── worker (check runners) ────┘
                                      │
                          notifier (channels, escalation)   mail (IMAP/SMTP sync)
                                      ▲
                          probe agents (remote locations, HTTPS)
```

One codebase, five roles chosen by `RUN_ROLES`. In development a single process runs all of them.

## Check pipeline

1. **Scheduler** claims due monitors (`next_run_at`, `FOR UPDATE SKIP LOCKED`) and enqueues one job per location.
2. **Worker** runs the type's runner from `checks/registry.js` (22 types, each in its own folder returning `pass`/`fail` results). Outbound targets pass the SSRF guard, which pins the validated IP on the socket.
3. **Alarm engine** (`alarms/`) applies the pure state machine (failure/recovery thresholds, confirmation from a second location), thresholds, anomaly detection and flapping control, then opens or resolves incidents inside one transaction.
4. Side effects (events, notifications) run after commit. **Notifier** walks the alert policy: steps, delays, repeat, acknowledgement stops escalation.
5. Push monitors (heartbeat, Node.js, server metrics, RUM) arrive through token-authenticated `/ingest/*` endpoints and are evaluated by the same engine.

## Multi-tenancy

Every row carries `org_id`. A global guard resolves JWT or `vgl_` API key, reads `X-Org-Id`, verifies membership and role, and exposes `auth.orgId`; services never take an org from request bodies. Public identifiers are UUIDs; integer ids stay internal. Plan limits are enforced by one `LimitsService`.

## Backend layout

`src/<feature>/` holds `*.module.js`, `*.controller.js` (routing and validation only), `*.service.js` (logic) and `*.schemas.js` (zod). `common/` has auth, errors, pagination, crypto and SQL helpers. Errors always look like `{statusCode, code, message, details}`; body validation failures are 422. Lists use offset pagination, or keyset pagination for high-volume data (checks, audit).

## Frontend layout

`src/features/<area>` pages and parts, `components/base` primitives, `components/charts` (a single `BaseChart` over modular ECharts), `composables` (`useAsync`, `useUrlState`, `useHotkeys`, `useForm`), `stores` (auth, org, ui, realtime, catalog).

- The access token lives in memory; the refresh token is an httpOnly cookie, refreshed single-flight on 401.
- Filters, sorting and paging live in the URL, so every list is linkable.
- Monitor forms are generated from each type's JSON schema (`SchemaField`), so a new backend type needs no frontend code.
- Realtime: one SSE stream per organisation triggers debounced reloads.
- Styling is plain CSS custom properties (`styles/tokens.css`) with light and dark themes; status colours are reserved for state.
