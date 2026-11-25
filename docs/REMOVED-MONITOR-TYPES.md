# Removed monitor types

Vigil's focus narrowed to the **Website monitor** (2026-11). These 19 monitor types were removed
from the product — code deleted, not just hidden — to stop spreading effort across many half-built
checks and instead make the one that matters excellent. Each can be rebuilt later from this note
and git history (full pre-removal source is preserved on the `main` branch at commit `351531e` of
https://github.com/startxlaravel02/vigil).

`ssl`, `domain_expiry` and `blocklist` were **not** removed — they're no longer separately
selectable monitor types, but their check logic stays in the codebase (`backend/src/checks/{ssl,domain-expiry,blocklist}/`)
and runs automatically as side-checks on every Website monitor, surfaced on its "Security & Domain" tab.

| Type | What it did |
|---|---|
| `rest_api` | Calls an API endpoint and checks the status code and the content of the response (JSONPath/header/status assertions). |
| `rest_transaction` | Runs several API calls in sequence (e.g. log in, then call an endpoint), checking every step and chaining values between them. |
| `chatbot` | Sends a test message to a chatbot (REST or WebSocket) and checks that it answers sensibly. |
| `file_upload` | Uploads a small test file to an upload endpoint and checks it's stored and reachable. |
| `websocket` | Opens a WebSocket connection, optionally sends a message, and checks the reply. |
| `webpage_speed` | Runs a Lighthouse test on a page and tracks performance score and Core Web Vitals over time. |
| `dns` | Checks that DNS records resolve, and optionally that they match expected values. |
| `defacement` | Detects a changed or hacked page by comparing content against a baseline (required/forbidden text, change %). |
| `ping` | Sends ICMP pings to a host and measures packet loss and latency. |
| `port` | Checks that a TCP port accepts connections (optionally sending/expecting specific bytes) — SSH, databases, game servers, etc. |
| `mysql` | Logs in to MySQL/MariaDB and runs a health query, checking query time and connection pool usage. |
| `postgres` | Logs in to PostgreSQL, checking connection, query time and replication lag. |
| `mail_server` | Connects to a mail server (SMTP/IMAP/POP3) and optionally logs in. |
| `mail_delivery` | Sends a real test email end-to-end and confirms it arrives in a receiving mailbox. |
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
