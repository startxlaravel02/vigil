# Vigil

Multi-tenant monitoring SaaS: 22 monitor types, alarm engine, escalation policies, status pages, reports, an in-app Guide and a full SaaS layer (plans, billing, audit, webhooks, API keys, 2FA, super-admin).

| Folder | What |
| --- | --- |
| `backend/` | NestJS 10 (plain JS + Babel), PostgreSQL, pg-boss, zod, OpenAPI at `/api/docs` |
| `frontend/` | Vue 3 `<script setup>`, Vite, Pinia, Router, ECharts, vue-i18n |
| `docs/` | Architecture decisions |

## Run it

Requires Node 20+. PostgreSQL is optional: with `DATABASE_URL` empty the backend starts an embedded one.

```bash
npm i        # installs root, backend and frontend
npm run dev  # API on :4000, web on :5173
```

Open http://localhost:5173 and sign in:

| Account | Email | Password |
| --- | --- | --- |
| Demo workspace (owner) | `demo@vigil.local` | `Demo@12345` |
| Platform super admin | `admin@vigil.local` | `Admin@12345` |

The first run migrates the database and seeds a demo workspace with 30 days of history, a demo mailbox, a status page and a self-monitoring internal org. All config is in `backend/.env` and `frontend/.env` (copies of the `.env.example` files, ready to use).

### Windows / Laragon

Laragon's PostgreSQL works out of the box: keep `DATABASE_URL=postgres://postgres:postgres@localhost:5432/vigil` (the database is created for you), or clear it to use the embedded server. Use Node 20 from Laragon's Node menu.

## Scripts

| Command | Does |
| --- | --- |
| `npm run dev` | API (watch) + web (HMR) |
| `npm run build` | production builds |
| `npm test` | backend (Jest) and frontend (Vitest) |
| `npm run lint` / `format` | ESLint / Prettier |
| `npm --prefix backend run migrate` / `seed` | database tasks |
| `npm --prefix backend run probe` | remote probe agent (see Settings → Probe locations) |

Backend processes are selected with `RUN_ROLES` (`api,scheduler,worker,notifier,mail`); split them across machines to scale. `API_URL=http://localhost:4000 npm test` also runs the tenant-isolation checks.

## Notes

- Email is printed to the console until `SMTP_HOST` is set.
- The shared-inbox mailbox lives in your separate mail product, so the web app has no mailbox screens (the backend module is still there, unused). Mail monitors (mail server, delivery, blocklist) remain.
- Fastest start: paste a website address in the Quick add bar on Overview or Monitors. Everything else is explained in the Guide page.
- Code rules enforced by ESLint: files under 250 lines, thin controllers, feature folders.

See [ARCHITECTURE.md](ARCHITECTURE.md) and [docs/DECISIONS.md](docs/DECISIONS.md).
