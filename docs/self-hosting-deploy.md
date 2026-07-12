# Scribe — self-hosted deployment (Docker Compose)

Single-host deployment per `self-hosting-spec.md` Phase 4: Postgres, api, and
web run as containers; audio lives on a shared volume; only the web port is
published. The NVIDIA cloud APIs (Riva ASR + integrate LLM) remain the two
runtime external services (spec scope revision 2026-07-12), plus YouTube for
the ingest feature.

## Prerequisites

- Docker Engine with Compose v2 on a Linux host (or Docker Desktop).
- An NVIDIA API key (one key serves both Riva ASR and the integrate LLM).

## First boot

```sh
cp .env.example .env   # fill in the "Docker Compose" section only
docker compose up -d --build
```

Then open `http://<host>:3000`, sign up, upload an audio file, and watch the
pipeline run. Auth is credentials-based; Google sign-in appears only if
`AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET` are set in `.env` (spec A-1).

What happens on `up`:

1. `postgres` starts and reports healthy.
2. `storage-init` chowns the shared storage volume to uid 1000 (one-shot).
3. `web-migrate` runs `prisma migrate deploy` (one-shot). Migrations run here
   at startup — never during image build, which has no DB access. (The npm
   `build` script still runs `migrate deploy` for the legacy Vercel deploy;
   the Docker image build does not use it.)
4. `api` and `web` start.

## Migrating data from the cloud deployment (Neon)

Restore **before** the app's first real boot so `web-migrate` sees the dump's
`_prisma_migrations` table and no-ops:

```sh
docker compose up -d postgres          # postgres only
pg_dump "$NEON_DATABASE_URL" --no-owner --no-privileges \
  | docker compose exec -T postgres psql -U scribe -d scribe
docker compose up -d --build           # rest of the stack
```

Audio objects: R2 support was removed in Phase 1, so any WAVs still in the
old R2 bucket must be copied into the storage volume manually if you want
playback for old transcripts (they show "Audio unavailable" otherwise):

```sh
rclone copy r2:<bucket>/audio /tmp/scribe-audio
docker run --rm -v scribe_scribe-storage:/data -v /tmp/scribe-audio:/src:ro \
  alpine sh -c "cp -r /src/. /data/audio/ && chown -R 1000:1000 /data/audio"
```

## Backups

Nightly cron on the host (adjust paths):

```sh
# Postgres
docker compose exec -T postgres pg_dump -U scribe scribe \
  | gzip > /backups/scribe-db-$(date +%F).sql.gz
# Audio storage
docker run --rm -v scribe_scribe-storage:/data:ro -v /backups:/backup alpine \
  tar czf /backup/scribe-storage-$(date +%F).tar.gz -C /data .
```

Restore: `gunzip -c dump.sql.gz | docker compose exec -T postgres psql -U scribe -d scribe`
into an empty database; untar into the volume the same way as the rclone step.

## TLS / non-local access

Only `web` (port `${WEB_PORT}`) is published; api and Postgres are on an
internal network. For anything beyond localhost, put a TLS reverse proxy
(Caddy, nginx, Traefik) in front of it and set `AUTH_URL` in `.env` to the
public origin — NextAuth derives cookie/callback origins from it
(`AUTH_TRUST_HOST=true` is already set in compose).

## Updating

```sh
git pull
docker compose up -d --build   # web-migrate re-runs pending migrations
```
