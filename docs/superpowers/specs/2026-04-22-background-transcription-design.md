# Background Transcription — Design

**Date:** 2026-04-22
**Status:** approved for implementation

## Problem

Transcription today is gated by the detail view: creating a transcript inserts a `pending` row, but the pipeline only starts when the user opens `/t/[id]`, which opens an SSE that both triggers the FastAPI pipeline and streams progress back. Consequence: adding five YouTube URLs in a row leaves five `pending` rows untouched until each one is individually opened.

The same pain applies to LLM translation — it only runs when the detail view calls `/api/translate/segments` after the user toggles "show translated".

## Goal

Decouple transcription + translation from the client. After creation, work proceeds to `done` whether or not anyone has the detail view open. The library and detail view both reflect live progress without manual refresh.

## Non-goals

- Distributed multi-process workers.
- Priority queues, per-user fairness.
- Mid-job cancellation (retry is fine).
- Redis / BullMQ / Celery / RQ. Deliberately local-first.
- Changing Riva's inline `translate` flag semantics.

## Decisions (from brainstorming)

| Decision | Choice |
|---|---|
| UI liveness | Library polls while any row is active; detail view streams via SSE. |
| Worker placement | In-process on FastAPI: `asyncio.Queue` + small consumer pool. |
| DB access from FastAPI | Direct Postgres via `psycopg`. Prisma still owns schema/migrations. |
| Detail view transport | Existing SSE stays, inverted to pure subscriber over FastAPI pub/sub. |
| Concurrency | `WORKER_CONCURRENCY=2` (env-configurable). |
| Recovery | Startup + periodic (~30s) sweep; atomic row claim makes dedup safe. |
| Translation target | Driven by `User.preferences.defaultTranslationTarget` (default `"en"`). |

## Architecture

### Data flow (happy path)

1. Client → `POST /api/transcriptions`. Next.js creates the row (`status=pending`) and fires `POST /transcribe/enqueue {id}` to FastAPI with a ~2s timeout. The response to the client returns as soon as the row is created — enqueue is best-effort.
2. FastAPI receives enqueue, adds id to an in-process `asyncio.Queue`, returns `202`.
3. A free worker pulls the id, atomically claims the row (`UPDATE Transcript SET status='processing', stage='starting', progress=0 WHERE id=$1 AND status='pending' RETURNING id`). Zero rows → another worker got it → drop.
4. Worker runs the existing pipeline (download → normalize → transcribe → diarize → upload → insights → translate_segments → translate_insights). Events flow to two places:
   - **DB** — throttled UPDATEs for status, stage, progress, segments, text, insight JSON, translation rows.
   - **Pub/sub** — unthrottled, per-transcript in-memory channel for live subscribers.
5. Library client polls `GET /api/transcriptions` every ~1.5s while any row is active. Detail view opens SSE to `/api/transcriptions/[id]/stream`, which proxies FastAPI's `/transcribe/watch/{id}`.
6. Worker emits terminal `done` or `error`, updates DB accordingly, closes the channel.

### Backend modules (`api/`)

| Module | New / Changed | Responsibility |
|---|---|---|
| `db.py` | new | `psycopg[binary]` pool + narrow UPDATE-by-id helpers: `claim_pending`, `mark_stage`, `write_progress`, `write_result`, `mark_done`, `mark_failed`, `upsert_translation`, `list_stuck`, `list_pending`, `fetch_job(id)` (transcript + user preferences). All by PK. |
| `queue.py` | new | `asyncio.Queue[str]`; `enqueue(id)`; `start_workers(n)` spawns consumer tasks via `asyncio.create_task`. Idempotency is handled by `claim_pending`'s atomic UPDATE. |
| `events.py` | new | Per-id pub/sub: `dict[str, set[asyncio.Queue[dict]]]`. `publish(id, event)` fans out non-blocking (bounded queues, drop-oldest on overflow). `subscribe(id) -> AsyncIterator[event]` yields until `done`/`error` or caller disconnects. `close_channel(id)` drops all subscribers cleanly. |
| `sweeper.py` | new | `asyncio.create_task` loop. On startup AND every 30s: (a) reset `processing` rows with `updatedAt < now - 5min` to `pending`; (b) enqueue all `pending` ids. Race-safe with HTTP enqueue via atomic claim. |
| `pipeline.py` | extracted | The existing `_pipeline_stream` body becomes `async def run_job(id: str)` as an async generator. No logic change to download/normalize/transcribe/diarize/insights; translation appended as new stages. |
| `main.py` | changed | FastAPI `startup` wires pool + sweeper + workers. **New endpoints:** `POST /transcribe/enqueue` (returns 202), `GET /transcribe/watch/{id}` (SSE subscriber — replays DB snapshot as first event, then streams from pub/sub). **Removed endpoints:** `POST /transcribe/run`, `POST /transcribe/youtube`. |

### Progress-write throttling

Worker keeps `last_written_pct`, `last_written_at`, `last_written_stage` in local memory. DB UPDATE only on:
- Status transitions (`pending → processing`, `* → done`, `* → failed`).
- Stage transitions.
- Progress delta ≥ 5% **or** ≥ 2s since last write.
- Final result (segments, text, audioPath, asrModel).
- Insight completions.
- Translation row upsert.

Pub/sub is unthrottled so the progress bar is smooth.

### Worker job lifecycle (pseudo-code)

```python
async def run_job(id: str) -> None:
    claimed = await db.claim_pending(id)
    if not claimed: return
    try:
        job = await db.fetch_job(id)  # transcript + user.preferences
        async for event in pipeline(job):
            await events.publish(id, event)
            maybe_persist(id, event)
        await db.mark_done(id)
        await events.publish(id, {"type": "done"})
    except Exception as exc:
        logger.exception(...)
        await db.mark_failed(id, str(exc))
        await events.publish(id, {"type": "error", "message": str(exc)})
    finally:
        events.close_channel(id)
```

### Pipeline stages

```
download (youtube only) → normalize → transcribe → diarize (conditional)
  → upload (WAV to R2) → insights (big_summary, chapters, highlights)
  → translate_segments → translate_insights → done
```

Translation stages only run when:
- `user.preferences.defaultTranslationTarget` is set (default `"en"`).
- `transcript.language` differs from target (or is null/unknown — translate anyway).
- Main transcription succeeded (translation failure emits a warning but `status` still goes to `done`).

**Translation progress in the main SSE:** the worker updates `stage` to `translate_segments` / `translate_insights` and bumps `progress` proportionally; these are visible in the main pub/sub channel and the library progress bar. The worker does **not** stream per-batch translated segments over the main SSE — to keep the event shape the main client already understands. On worker completion of translation, the Translation row is upserted and the main `done` event fires; the detail view's `useTranscriptionStream` then calls `router.refresh()` (existing behavior), which re-runs SSR and loads the new `Translation` row into the `useTranslation` hook's initial state. Net effect: if the user was watching, the translated text appears as part of the "job finished" snap-in, not streamed batch-by-batch.

**Race with on-demand translation:** the existing `/api/translate/segments` route checks the Translation row first and returns immediately if cached (existing behavior). If a user hits the on-demand path while background translation is in flight, both paths will translate and both will upsert to the same `(transcriptId, targetLang, provider)` row — wasted LLM calls but not incorrect. Acceptable for v1.

### Pub/sub watch endpoint behavior

`GET /transcribe/watch/{id}`:
1. Read current DB state.
2. If `status == done`: emit `{type:"done"}` and close. (Segments/insights are already served via SSR props; no need to re-send.)
3. If `status == failed`: emit `{type:"error", message: row.error}` + close.
4. Otherwise: emit one snapshot event `{type:"progress", stage: row.stage, pct: row.progress}`, subscribe to the channel, stream until the channel closes or the client disconnects. Segments and insights are part of the SSR'd initial state of the detail view — the subscriber only needs to drive progress UI forward from where SSR left off.

## Next.js API changes

### `POST /api/transcriptions` (creation)

Same row creation. After create, fire-and-forget:

```ts
fetch(`${API_BASE_URL}/transcribe/enqueue`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ id: t.id }),
  signal: AbortSignal.timeout(2000),
}).catch((e) => console.warn("enqueue failed, sweep will recover", e));
```

Don't await; sweep is authoritative.

### `GET /api/transcriptions/[id]/stream` (shrink)

New responsibilities (roughly 30 lines vs today's ~200):
- Auth + ownership check.
- If DB says `done`: reply `data: {"type":"done"}\n\n` and close.
- Otherwise: proxy SSE from `${API_BASE_URL}/transcribe/watch/{id}` to the browser.

**Deletions in this file:**
- Lines ~46–107 (the "kick off processing" block).
- The entire `persist()` function (lines ~208–270) — FastAPI owns writes.

### `POST /api/transcriptions/[id]/retry` (new)

- Ownership check.
- `UPDATE Transcript SET status='pending', error=null, progress=0, stage=null, asrModel=requestedAsrModel, asrFallback=false WHERE id=$1 AND status='failed'` (retry is only meaningful on a failed job, matching today's UI which shows the retry button only when `status==='failed'`). Return 409 if the row isn't in failed state.
- Fire enqueue best-effort.
- Return 200.

Detail view's `retry()` callback calls this endpoint, then bumps `streamNonce` to reopen the subscriber.

### `PATCH /api/transcriptions/[id]` — tighten

Today this route accepts `body.status` and writes it to Prisma unconditionally (`[id]/route.ts:50`). With the worker owning lifecycle transitions, allowing clients to set `status` is a foot-gun (e.g., client could set `status='done'` mid-processing and mask a running job). Drop `status` from the accepted PATCH keys. Remaining editable fields (`title`, `folderId`, `segments`, `text`, `actionsState`) are unaffected.

### Unchanged routes

`bulk`, `export-bundle`, `audio`, `audio/restore`, `insights`, `[id]` GET/DELETE, `translate/segments`, `translate/insights`, `translate/cache`. On-demand translation to non-default targets stays functional for users who want it.

## Frontend changes

### Detail view — `useTranscriptionStream`

Minimal:
- Same SSE URL, same event shapes, same `handleLine`.
- **Remove** the React 19 Strict-Mode abort-marker dance (`TR_ABORT_MARKER` sentinel, `unhandledrejection` handler, abort reason tagging — lines ~9–34 + ~137–141). It existed because opening the SSE started yt-dlp; double-mount caused yt-dlp races. With subscribe-only SSE, double-mount gets two harmless subscribers on the same channel. Plain AbortController for cleanup only.
- `retry()` now calls `POST /api/transcriptions/[id]/retry`; on 200, resets local state + bumps `streamNonce`.

### Library — `useLibraryAutoRefresh` (new)

```ts
function useLibraryAutoRefresh(initial: LibraryTranscript[]): LibraryTranscript[] {
  const [rows, setRows] = useState(initial);
  const anyActive = rows.some(
    (r) => r.status === "pending" || r.status === "processing",
  );
  useEffect(() => {
    if (!anyActive) return;
    let timer = 0;
    let failures = 0;
    const tick = async () => {
      try {
        const res = await fetch("/api/transcriptions", { cache: "no-store" });
        if (res.ok) {
          const { transcripts } = await res.json();
          setRows(transcripts);
          failures = 0;
        } else {
          failures++;
        }
      } catch {
        failures++;
      }
      const delay = Math.min(1500 * 2 ** failures, 10_000);
      timer = window.setTimeout(tick, delay);
    };
    timer = window.setTimeout(tick, 1500);
    return () => window.clearTimeout(timer);
  }, [anyActive]);
  return rows;
}
```

- 1.5s base, exponential backoff on failure, capped at 10s.
- Stops when no rows are active.
- `GET /api/transcriptions` already returns `status`, `progress`, `stage`.
- `TranscriptCard` + `TableView` gain a thin progress bar under the `StatusBadge` when `status === "processing"`.

### Settings — default translation target

- `web/app/(app)/settings` gains a select for default translation target.
- Persists to `User.preferences.defaultTranslationTarget`.
- Default `"en"`.

## Edge cases

| Case | Behavior |
|---|---|
| Transcript deleted mid-job | Worker UPDATE returns 0 rows → catch → abort gracefully. Orphan R2 object (`audio/<id>.wav`) may remain if upload happened post-delete; add best-effort cleanup in delete handler for the audio key. |
| User signs out mid-job | Job unaffected; tied to id, not session. |
| Two tabs on same transcript | Each subscriber gets its own bounded queue. Fanout handles both. |
| Late subscriber joins mid-flight | Watch endpoint emits DB snapshot as first event, then switches to live. |
| Slow client (pub/sub backpressure) | Subscriber queue bounded at 200; drop oldest, log warning. DB is authoritative on reconnect. |
| Double-enqueue (HTTP + sweep) | Atomic claim: loser gets `None`, drops silently. |
| Worker crash (SIGKILL/OOM) | Sweep at next tick resets stale `processing` back to `pending`, re-enqueues. |
| DB blip during worker write | psycopg pool reconnect; retry once with 200ms backoff. Persistent failure → fail job. |
| Translation fails | Main status still `done`. Warning event published. User can retry on demand from detail view. |
| Retry on a `failed` job | `/retry` endpoint resets fields + enqueues. SSE subscriber (if still open) sees new events after Next.js reconnects. |

## Testing

### Python (`api/tests/`)

- `test_db.py` — real Postgres via test URL. Claim atomicity (two concurrent `claim_pending` → only one wins). Stale sweep helpers return expected rows.
- `test_queue.py` — enqueue N ids, start M workers with a stub `run_job` that sleeps; assert all complete, concurrency ≤ M.
- `test_events.py` — pub/sub fanout to two subscribers; bounded queue drop-oldest; close_channel sentinel.
- `test_sweeper.py` — stub time + DB; stale `processing` reset to `pending`; pending ids get enqueued.
- `test_main_background.py` — mocked Riva + mocked yt-dlp. POST `/transcribe/enqueue`; GET `/transcribe/watch` asserts event sequence; DB fields updated correctly; translation row populated.

### TypeScript

- `useLibraryAutoRefresh` hook test: fake timers; status flips `processing → done`; assert polling stops.
- `useTranscriptionStream` reconnect test: mock SSE emits snapshot-first; assert UI renders correct starting state before live events.

### Removed

Any existing tests that hit `POST /transcribe/run` or `/transcribe/youtube` get ported to `/transcribe/enqueue` + `/transcribe/watch`.

## Dependencies & config

- `api/requirements.txt`: add `psycopg[binary]>=3.2`.
- New env var: `WORKER_CONCURRENCY` (default `2`).
- `DATABASE_URL` already in use on the web side — reuse from FastAPI.
- No Prisma schema changes. No migrations.

## Deployment

- Railway: single service, unchanged. Set `WORKER_CONCURRENCY`, ensure `DATABASE_URL` is in FastAPI's env.
- Vercel: no changes needed beyond deploying the updated `web/`.
- Local dev: `npm run dev` unchanged.

## Rollout

Single PR, no feature flag. The old `/transcribe/run` + stream-triggered pipeline is structurally replaced; the two codepaths can't cleanly coexist.
