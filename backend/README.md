# Vigil API

NestJS 10 in plain JavaScript (Babel handles decorators). `npm run dev` migrates, seeds and starts with `--watch`; `npm start` runs without migrations.

- OpenAPI: `/api/docs`
- Health: `/health`
- Config: `.env` (documented in `.env.example`)
- Roles: `RUN_ROLES=api,scheduler,worker,notifier,mail`
- Tests: `npm test` (unit); set `API_URL` to include tenant-isolation checks against a running API
