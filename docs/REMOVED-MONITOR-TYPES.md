# Removed monitor types

Vigil's focus narrowed to the **Website monitor** (2026-11). These monitor types were removed
from the product — code deleted, not just hidden — to stop spreading effort across many half-built
checks and instead make the one that matters excellent. Each can be rebuilt later from this note
and git history (full pre-removal source is preserved on the `main` branch at commit `351531e` of
https://github.com/startxlaravel02/vigil).

`file_upload` was removed in this pass but **restored** shortly after (2026-11-27) — it's genuinely
useful for a different reason than the other types here (it's the only one needing multipart/binary
upload, not just a GET/POST with a text body), and the user wanted it kept for future use even
without an upload endpoint to test against today. It's back as a normal selectable monitor type.

`webpage_speed` was removed in this pass but **restored** (2026-11-28) while working through
Site24x7's feature set one type at a time — see `docs/CHANGELOG.md` for what it does and does not
cover compared to Site24x7's own Webpage Speed monitor.

`mail_delivery` was removed in this pass but **restored** (2026-11-28) — same reason as
`webpage_speed`, found while comparing against Site24x7's Mail Delivery monitor. Unlike the other
mail-product types (`mail_server`, `mailbox_sync`), this one isn't part of the removed IMAP
mailbox-client feature — it's a standalone delivery check (send via SMTP, confirm arrival via
IMAP/POP3) with no dependency on anything else that was removed.

`mail_server` was removed in this pass but **restored** (2026-11-30) — compared against Site24x7's
"Add an SMTP Server" monitor and confirmed it's a genuinely different, faster check than
`mail_delivery`: connects and does a protocol handshake (SMTP/POP3/IMAP, optional login) with no
email sent, versus `mail_delivery`'s full send-and-confirm-arrival test. Like `mail_delivery`,
standalone — no dependency on the removed mailbox-client feature.

`ssl`, `domain_expiry` and `blocklist` were **not** removed — they're no longer separately
selectable monitor types, but their check logic stays in the codebase (`backend/src/checks/{ssl,domain-expiry,blocklist}/`)
and runs automatically as side-checks on every Website monitor, surfaced on its "Security & Domain" tab.

| Type | What it did |
|---|---|
| `rest_api` | Calls an API endpoint and checks the status code and the content of the response (JSONPath/header/status assertions). |
| `rest_transaction` | Runs several API calls in sequence (e.g. log in, then call an endpoint), checking every step and chaining values between them. |
| `chatbot` | Sends a test message to a chatbot (REST or WebSocket) and checks that it answers sensibly. |
| `websocket` | Opens a WebSocket connection, optionally sends a message, and checks the reply. |
| `dns` | Checks that DNS records resolve, and optionally that they match expected values. |
| `defacement` | Detects a changed or hacked page by comparing content against a baseline (required/forbidden text, change %). |
| `ping` | Sends ICMP pings to a host and measures packet loss and latency. |
| `port` | Checks that a TCP port accepts connections (optionally sending/expecting specific bytes) — SSH, databases, game servers, etc. |
| `mysql` | Logs in to MySQL/MariaDB and runs a health query, checking query time and connection pool usage. |
| `postgres` | Logs in to PostgreSQL, checking connection, query time and replication lag. |
| `mailbox_sync` | Monitored the health of an IMAP mailbox sync (part of the removed mailbox/mail-client feature). |
| `heartbeat` | Push monitor for cron jobs/backups — the job calls Vigil's ingest URL; Vigil alerts when the call stops arriving. |
| `node_metrics` | Received pushed metrics from a Node.js app (event loop lag, heap, request/error rate). |
| `server_metrics` | Received pushed CPU/memory/disk figures from a server (via the probe agent or a cron job). |
| `rum` | Real user monitoring — measured what visitors actually experienced (Core Web Vitals) via a tracking snippet. |

## Other features removed alongside them
- **Mail/mailbox product**: a full IMAP mailbox client (accounts, threads, messages, compose, rules, canned replies) — unrelated to website monitoring.
- **Outgoing webhooks** and the **Slack/Discord/Teams/Telegram** alert channels — only Email and in-app notifications are kept.
- **Billing/Stripe UI** and the **staff Admin console** — the underlying `plans`/limits data model stays (so plan limits still apply), just the payment integration and admin screens are gone.
- **Scheduled Reports** — periodic PDF/email usage reports.
- **Push ingest endpoints** (`/api/v1/ingest/*`) — only served the now-removed push types (heartbeat, node_metrics, server_metrics, rum).
