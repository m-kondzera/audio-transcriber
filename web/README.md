# Scribe — web

Next.js App Router frontend for Scribe: audio transcription with insights,
translation, and export. Owns the Prisma schema and all user-facing auth
(NextAuth, credentials + optional Google); proxies pipeline work to the
FastAPI service in `../api`.

## Development

```sh
npm install
npm run dev          # http://localhost:3000
```

Requires a Postgres `DATABASE_URL` (in `.env`) and the FastAPI backend
running (`uvicorn api.main:app` from the repo root — see `../.env.example`
for all variables). Uploads and playback audio live on a filesystem volume
shared with the api (`STORAGE_DIR`).

```sh
npm test             # unit tests (node:test via tsx)
npx tsc --noEmit     # typecheck
npm run build        # production build (also runs prisma migrate deploy)
```

## Deployment

- **Self-hosted (recommended):** `docker compose up -d --build` at the repo
  root — see `../docs/self-hosting-deploy.md`.
- **Vercel (legacy):** the `build` script runs `prisma generate && prisma
  migrate deploy && next build` and expects a reachable database.
