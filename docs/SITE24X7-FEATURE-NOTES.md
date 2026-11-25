# Site24x7 feature notes (competitor reference for future build)

Observed from Site24x7's live UI (Add Website Monitor, Add Automation Templates,
Add On-Call Schedule, Add Notification Profile). Field lists and purpose, plus
notes on what exists in Vigil today and what is new.

## 1. Website monitor — advanced fields

**Correction after reading the actual code (2026-11-25):** most of this
section described gaps that already existed. Vigil's `website` checker and
`MonitorFormPage.vue` are schema-driven (`DECISIONS.md` #1) — a monitor-type's
zod schema is the only thing that needs to change; the form renders new
fields automatically. Status as of today:

- **Already built, just collapsed under "Advanced options" in the form:**
  check frequency (`intervalSec`, "Check every (seconds)"), timeout, failure/
  recovery thresholds, alert policy selection, a second-location confirmation
  toggle (`confirm`), and threshold conditions.
- **Already built and fully wired end-to-end:** dependency suppression
  ("Depends on" → `parentId`). When a monitor's parent is in the `down` state,
  `IncidentsService.parentOpenIncident()` links the new incident to the
  parent's and marks it `suppressed: true`; `AlarmsService.transition()`
  skips `dispatcher.scheduleIncident()` for suppressed incidents. The incident
  still opens (visible in the dashboard/stats), only the notification is held
  back. No further work needed here.
- **Shipped today:** the `website` checker's content check was a single
  `keyword` field (one mode at a time: contains *or* not-contains). Replaced
  with two independent optional fields, `bodyContains` and `bodyNotContains`,
  so both can be set at once — matches what was shown to the user as "Should
  contain string(s)" / "Should not contain string(s)". Also added
  `ignoreTlsErrors` (bool, default false) wired to `http-client.js`'s existing
  `rejectUnauthorized` option, which the website checker never passed through
  before — so self-signed/expired-cert targets could not be monitored. No
  case-sensitivity toggle, regex, or per-field severity (trouble vs down) —
  deliberately dropped to keep the form minimal; Vigil's alarm engine is
  binary pass/fail per check, degraded/anomaly states come from thresholds
  and response-time baselines instead, not per-assertion severity.
- **User-Agent** needs no new field — it's just another entry in the existing
  generic `headers` key-value editor (`User-Agent: Vigil`), already documented
  in the guide panel.
- **Deliberately not built / out of scope for now:** client certificate
  (mTLS), DNS override (force domain/IP, authoritative nameserver), NTLM/
  Kerberos/OAuth/web-token auth (Basic/Bearer/API-key already cover the
  common cases), SSL protocol version picker, HTTP/2 + ALPN, IPv4/IPv6
  preference, store-raw-headers/body toggles, monitor groups (tags already
  cover grouping). These are long-tail Site24x7 options; add only if a real
  use case needs one.

## 2. Automation templates (remediation actions)

A reusable action triggered on a monitor's state change, independent of the
monitor itself — points at an *ops* endpoint (webhook, restart script), not
the monitored target.

Fields: type (Invoke URL/REST API, or local script), display name,
description, URL, HTTP method, headers, user agent, auth (basic/NTLM/OAuth),
`sendIncidentParameters` (auto-attach monitor name/status/timestamp to the
payload), `sendCustomParameters`, timeout, and whether to email the run
result.

Maps to a new entity, e.g. `AutomationTemplate` (org-scoped, reusable), linked
from a monitor's alert policy with a trigger condition (`on_down`,
`on_trouble`, `on_up`). Execution belongs in the worker/notifier path: after
`AlarmsService.apply()` commits a state transition, enqueue an automation run
the same way notifications are enqueued today (closure-after-commit pattern
already used in `PipelineService.handle()`).

## 3. On-call schedules

Fields: schedule name, timezone, shifts (name, user group, start time,
duration in hours — multiple rows cover 24h), rotation policy (e.g. rotate
the assigned group weekly/monthly), and exclude-alerts (suppress for named
days, e.g. holidays).

New entity needed: `OnCallSchedule` with child `Shift` rows, org-scoped.
`DispatcherService` would resolve "who is on-call right now" by schedule +
timezone + current time before routing an alert to a `UserAlertGroup`,
instead of (or in addition to) static group membership.

## 4. Notification profiles

Reusable routing/timing config, attached to a monitor (today Vigil has
`AlertPolicies` but not a separately named, reusable "profile" object).

Fields:
- `sendRcaReportByEmail` (bool)
- email/notification template refs (message formatting, reusable)
- `notifyAfterAutomation` (bool) — wait for the automation run's result before
  notifying, vs. firing both in parallel
- `suppressAutomationOnDependents` (bool) — pairs with monitor-dependency
  suppression above
- **Alert configuration rows**: `(status, alertingPeriod, notificationMedium)`
  — e.g. "Down, All Hours, Email+SMS+Push" as one row; multiple rows let
  different statuses/time-windows use different channels
- **Notification delay rows**: `(status, delay, alertingPeriod)` — delay is
  "immediately" or "after N consecutive failures," i.e. flapping-noise
  control at the notification layer (separate from the flapping suppression
  already in `flapping.js` at the state-machine layer)
- **Persistent alert**: `notifyEveryNMinutes` until acknowledged — repeat
  reminders for an unacknowledged Down/Trouble alarm
- **Escalation settings**: after N minutes unacknowledged, escalate to
  another user group

Vigil's `AlertPolicies`/`DispatcherService` already produce per-channel
`notifications` rows with delay/quiet-hours/repeat logic (per
`ARCHITECTURE.md`); the gap is making this a *named, reusable profile*
entity instead of inline-per-policy config, plus adding escalation chains
and an acknowledgement-gated repeat (persistent alert).

## Test reference

Used `https://siteffects.com/` (title "Home - Siteffect Solutions") as a
throwaway test target, and `webhook.site` as the automation-action endpoint
so testing a remediation webhook has no real side effects.
