# Scribe — Bug Audit & Self-Hosting Migration Spec

Date: 2026-07-06. Analysis of the working tree (including uncommitted changes to
`api/insights.py`, `api/pipeline.py`, `api/main.py`, `api/settings.py`,
`web/components/detail/summary/tldr-card.tsx`). No code changed as part of this audit.

## 1. Goal

Move Scribe from cloud services to a single self-hosted server, fixing known bugs and
simplifying along the way. After migration, **no runtime external services**:

| Today | External dependency | Replacement |
|---|---|---|
| ASR | NVIDIA Riva NIM (`grpc.nvcf.nvidia.com`) — Parakeet + Whisper | Local **faster-whisper** |
| Insights/translation LLM | `integrate.api.nvidia.com` (OpenAI-compatible) | Local **Ollama / llama.cpp** (OpenAI-compatible) |
| Audio storage | Cloudflare R2 (S3, presigned URLs) | Local filesystem volume |
| Database | Neon Postgres | Local Postgres container |
| Hosting | Vercel (web) + Railway (api) | Docker Compose on one host |
| Auth | Google OAuth (+ credentials) | Credentials-only (see A-1) |

Two feature-inherent external touchpoints remain and are out of scope: yt-dlp contacting
YouTube for the YouTube-ingest feature, and one-time model downloads at install time
(whisper weights, Ollama models, optional pyannote).

> **Scope revision (2026-07-12):** the NVIDIA cloud APIs stay. The target host has no
> dedicated NVIDIA GPU (resolves A-2), so local inference isn't worth the quality/speed
> hit — Phases 2 and 3 are **deferred indefinitely**. The goal narrows to: no runtime
> external services *except* the two NVIDIA inference APIs (ASR NIM + integrate LLM).
> Storage (Phase 1, shipped), database, and hosting still move local via Phase 4.

## 2. Current architecture (verified)

- **web/** Next.js 16 App Router, React 19, NextAuth v5 (JWT strategy), Prisma 6.
  Owns the schema and all user-facing auth. Route handlers proxy to FastAPI
  (`API_BASE_URL`, `lib/config.ts`) and do ownership-scoped `findFirst` checks.
  Uploads go browser → presigned R2 PUT; playback is a 302 to a 1-hour presigned GET.
- **api/** FastAPI with an in-process asyncio worker pool (`work_queue.py`),
  per-transcript SSE event bus (`events.py`), and a 30s sweeper that resets
  `processing` rows idle >300s back to `pending` and re-enqueues all pending rows.
  Pipeline: acquire source (yt-dlp or R2) → ffmpeg normalize to 16k mono WAV →
  transcribe (Parakeet→Whisper fallback, 60s chunks) → optional speaker regroup →
  upload WAV to R2 → insights (chapters → big_summary → long_summary → highlights) →
  optional background translation. State persists via narrow SQL in `api/db.py`
  against the Prisma-owned schema.
- The FastAPI service has **no authentication of its own** — the web app is the only
  intended caller (see S-2).

The code is already well-seamed for this migration:
- `asr/base.py:67` — `ASRBackend` Protocol + registry (`asr/__init__.py`); a local
  backend is a new module, no pipeline changes.
- `storage.py` — only 4 functions (`download_to`, `upload_file`, `audio_key`,
  `source_ext_from_key`); trivially replaceable with filesystem ops.
- `llm.py:17` — generic `OpenAI(base_url=…)` client; local endpoint is a config swap
  (one blocker: hardcoded JSON mode, see Phase 3).
- Web R2 usage is contained in `lib/r2.ts` and its 5 consumers.
- DB is plain Postgres — no Neon-specific code; `check=ConnectionPool.check_connection`
  in `api/db.py:40` exists *for* Neon and just becomes unnecessary.

## 3. Bugs

Verified directly unless marked (agent) — those were traced by audit subagents and are
consistent with the code I read, but re-confirm before fixing.

### P0 — Security

- **S-1: Account takeover via unverified signup + dangerous OAuth linking.**
  `web/auth.config.ts:11` sets `allowDangerousEmailAccountLinking: true` while
  `web/app/actions/auth.ts` creates credentials accounts with no email verification.
  Attacker signs up with victim's email + attacker's password; when the victim later
  uses Google sign-in, the accounts link and the attacker's password remains valid.
  *Fix:* drop Google OAuth in the self-hosted build (A-1), or remove the flag and add
  email verification.
- **S-2: FastAPI is fully unauthenticated.** `POST /transcribe/enqueue`,
  `/insights/{kind}`, `/translate/*`, `/audio/restore` (`api/main.py`) accept any
  caller. On Railway this is public: free LLM/ASR compute for anyone, plus
  cross-tenant job manipulation by ID. CORS does not protect server-to-server calls.
  *Fix:* shared-secret header (`API_TOKEN`) enforced by FastAPI middleware and sent by
  the web proxy routes; in Compose additionally keep the API on the internal network only.
- **S-3: Folder IDOR.** `web/app/api/transcriptions/route.ts:92` (POST) and
  `[id]/route.ts:46` (PATCH) write client-supplied `folderId` without verifying the
  folder belongs to the user. *Fix:* ownership check before write. (agent)
- **S-4: Unbounded uploads.** `web/app/api/upload/route.ts` presigns any size/type
  (`size` accepted but never validated); 15-min presign can also expire mid-upload on
  slow links. Superseded by the Phase 1 local upload route, which must enforce a size cap.
  **Fixed in Phase 1.**

### P1 — Correctness

- **C-1: Sweeper double-processing.** A silent stage longer than 300s (a single
  `long_summary` call can be minutes; local LLMs will be slower) writes nothing to the
  DB, so `reset_stuck` (`api/db.py:195`) flips the row back to `pending` mid-run and a
  second worker claims it — duplicate LLM/ASR cost, interleaved writes. `mark_done`
  has no status guard. *Fix:* heartbeat `updatedAt` during long blocking calls (or
  around each pipeline step), and guard terminal transitions
  (`WHERE status='processing'`).
- **C-2: SSE subscriber can hang forever.** In `api/main.py:216-242` the terminal-status
  check happens before `bus.subscribe`. If the job finishes in that window,
  `close_channel` (`api/events.py:48`) has already popped the channel; the new queue
  never receives the `None` sentinel and `await q.get()` blocks indefinitely.
  *Fix:* re-check job status after subscribing; emit periodic SSE keepalives.
- **C-3: Language region-code mismatch defeats the language guards.** Backends and the
  web catalog use region codes (`ru-RU`, `en-US` — `web/lib/asr-catalog.ts:43`), but
  `_resolve_lang` / `_looks_like_language` (`api/insights.py:303,460`) key on bare
  codes. Consequences: the long-summary "don't drift into English" guard never fires
  for real transcripts; the prompt pin degrades to "write in RU-RU". Related:
  `_resolve_lang` defaults Latin-script languages to English, so a German transcript
  regenerated via `/insights/big_summary` (which passes `language=None`,
  `api/main.py:306`) gets an explicit "write in English" instruction — silent
  translation the docstring forbids. Also, no normalization between Parakeet
  (region-coded) and Whisper (bare) language lists can force a needless fallback that
  loses word timestamps. *Fix:* one `normalize_lang()` helper (`code.split("-")[0].lower()`)
  applied at every boundary; pass `language` and stored chapters through the
  regenerate endpoint.
- **C-4: Diarization silently disabled for audio >60s.** Both chunked paths hardcode
  `diarize=False` (`api/pipeline_transcribe.py:71,97`), so any real recording never
  gets speaker tags even when requested. Phase 2 resolves this properly (diarize the
  whole file, no chunking). *Phase 2 deferral (2026-07-12) leaves this open — fixing it
  under NIM would need cross-chunk speaker consistency, which isn't worth it.*
- **C-5: Insight translation overflows a single LLM call.** `translate.translate_insights`
  bypasses `make_batches`; `_MAX_BATCH_CHARS` in `api/translators/llm.py:28` is dead
  code and `_chat` sets no `max_tokens`. The new 1500–2500-word `tldr_long` (~10–18k
  chars) goes out in one JSON-mode request → truncated → invalid JSON → the translated
  summary silently vanishes. *Fix:* translate `tldr_long` in paragraph batches; set
  explicit `max_tokens`. (agent; constant confirmed dead by grep)
- **C-6: `audioPath` is written even when the WAV upload failed.**
  `pipeline.run_job` treats upload failure as a warning but `main._job_handler:106`
  stamps `audio_path=storage.audio_key(id)` unconditionally — DB points at a missing
  object (this is why `/audio/restore` and the web HEAD-preflight exist). Local
  storage in Phase 1 makes failure far rarer; still, only stamp `audioPath` on success
  and the two workarounds can be deleted. **Fixed in Phase 1.**
- **C-7: `/health` does a live LLM round-trip per hit** with no timeout and no cache
  (the docstring in `api/llm.py:23` claims a 60s cache that doesn't exist). A wedged
  LLM endpoint hangs health checks. *Fix:* short timeout + real 60s cache.
- **C-8: Concurrent segment edits lose data; text desync.**
  `web/.../use-transcription-stream.ts:229` rebuilds `text` by `join(" ")` (doesn't
  match backend detokenization) from a stale `segments` closure — two quick edits and
  the second overwrites the first. (agent) **Fixed 2026-07-12:** edits compose via a
  ref mirror, PATCHes serialized, text join mirrors `pipeline.run_job`.
- **C-9: Non-atomic transcript creation.** `web/app/api/transcriptions/route.ts:89-115`
  does `create` then `update` for `audioPath`; a failure in between leaves
  `audioPath:""`. Pre-generate the ID (cuid) and write once. (agent)
  **Fixed in Phase 1** (single create; api stamps `audioPath` on success per C-6).
- **C-10: PDF export renders tofu for non-Latin scripts.** `web/lib/exporters/pdf.tsx:13`
  uses built-in Helvetica (Latin-1) while the catalog advertises Cyrillic/CJK/Arabic.
  Embed a Unicode font (e.g. Noto Sans subset). (agent) **Fixed 2026-07-12:** vendored
  Noto Sans (regular/bold/italic) in `web/public/pdf-fonts/` — Latin/Cyrillic/Greek
  covered; CJK/Arabic would need additional Noto families.

### P2 — Minor

*All items below fixed 2026-07-12, except the `api/health` note (informational,
left as-is) and the uncommitted-`tldr-card` item (fixed — `isClamped` now tracks
actual truncation).*

- Whole transcript list re-renders on every playback tick — `onTimeUpdate` from
  `waveform.tsx:102` propagates unmemoized through `TranscriptSegment`; add
  `React.memo`. Noticeable on hour-long transcripts. (agent)
- API routes return 307→`/login` HTML instead of 401 JSON when the session expires
  (`web/lib/auth.ts:18` uses `redirect()` inside route handlers). (agent)
- Folder move dialog ignores `res.ok` — failures silently revert (`move-to-folder.tsx`). (agent)
- Chapter `end` times are not clamped to audio duration (`api/insights.py:145`).
- `work_queue.py:62`: stop sentinel is the string `"__stop__"` compared with `is` —
  works today, fragile; use `object()`.
- Double `big_summary done` event → duplicate `summaryJson` write with a window where
  readers see it without `tldr_long` (`api/pipeline.py:245,271`).
- Uncommitted `tldr-card.tsx`: `isClamped` compares re-joined paragraphs against the
  raw string (`split(/\n\n+/)` collapses blank-line runs), so "Show more" can appear
  with nothing to reveal. (agent)
- Chunk-count progress overestimates by one (`pipeline_transcribe.py:57`). Cosmetic.
- `api/health` (web) is the only unauthenticated web route; exposes backend
  reachability only.

## 4. Simplification / refactoring backlog

*Cleared 2026-07-12.* Notes: the SSE parse loop had 3 live copies (not ~5) — now
`web/lib/sse.ts`; `_MAX_BATCH_CHARS`/double `MAX_BATCH_CHARS` had already gone with
the C-5 fix; ASR model IDs now flow from `asr-catalog.ts` into prefs and the create
route, only the Prisma column default remains hand-synced (schema can't import TS).

Independent of the migration (worth doing regardless):

- **api/** dead code: `translators/riva.py` is a `NotImplementedError` stub (plus its
  registry special-case); `probe_parakeet.py` is a one-shot diagnostic referencing a
  module that no longer exists; `CHUNK_OVERLAP_SECONDS` is always 0;
  `_MAX_BATCH_CHARS` unused (C-5); `STORAGE_DIR` is vestigial today (repurposed as the
  storage root in Phase 1).
- **api/** duplication: JSON code-fence stripping exists 3× (`insights._parse_json`,
  `insights._clean_markdown`, `translators/llm.py`); `detokenize`/`detokenize_text`
  are the same two regex passes; the two chunk loops in `pipeline_transcribe.py:56-105`
  differ only in how segments are collected; `MAX_BATCH_CHARS` defined twice.
- **web/** dead code: `lib/waveform.ts`, `lib/speakers.ts`, `components/segment-list.tsx`,
  `components/waveform-player.tsx` (only its `WaveformHandle` type is used — move it),
  unused `MoveToFolder` export.
- **web/** duplication: the SSE parse loop (`buffer += …; split("\n\n"); JSON.parse`)
  is copy-pasted ~5× — extract one `parseSseStream` helper; export setup duplicated
  between `export` and `export-bundle` routes.
- **web/** drift hazards: ASR model IDs are hand-synced across `lib/asr-catalog.ts`,
  `lib/prefs.ts`, and the Prisma default (Phase 2 shrinks this list anyway);
  `README.md` is still create-next-app boilerplate.

Removed *by* the migration: `boto3`, `@aws-sdk/client-s3` + presigner, the whole
presign upload flow, the `/audio/restore` endpoint pair, and the R2 HEAD-preflight
(all gone with Phase 1). The Phase 2 items — both Riva backends + `nvidia-riva-client` +
`grpcio`, chunking machinery (`audio.chunk_wav_to_bytes`, `CHUNK_MAX_SECONDS`), the
Parakeet→Whisper fallback state machine, and the NIM chunk-timestamp workaround
(60s chunk-aligned segments) — stay while Phase 2 is deferred.

## 5. Migration plan

Each phase is independently shippable, in dependency order. Phase 0 first — those bugs
get worse under self-hosting (slower local LLMs lengthen the silent windows).

### Phase 0 — Stabilize (pre-migration fixes)
Fix S-2 (API token), S-1 (auth linking), C-1 (heartbeat + guarded transitions),
C-2 (SSE race), C-3 (language normalization), C-5 (translation batching).
**Verify:** existing pytest suite passes; new tests: claim/heartbeat under a simulated
slow stage, late SSE subscribe on a finished job, `ru-RU` → guard fires, >10k-char
`tldr_long` translates in batches.

### Phase 1 — Local file storage (removes R2) — shipped 2026-07-12
- Rewrite `api/storage.py` as filesystem ops rooted at `STORAGE_DIR` (e.g. `/data/scribe`):
  same key layout (`source/<id>.<ext>`, `audio/<id>.wav`), `download_to` → copy,
  `upload_file` → atomic move. Keep the function signatures — callers don't change.
- Replace `web/lib/r2.ts` with `lib/storage-fs.ts`: upload route accepts multipart and
  streams to disk with a size cap (fixes S-4); `[id]/audio` streams the file with
  HTTP `Range` support instead of a 302 (fixes presign-expiry-during-playback by
  construction); `headObject`/`deleteObject` → `fs.stat`/`fs.rm`.
- Web and API **must share the volume** — same `STORAGE_DIR` on one host (formalized in Phase 4).
- Delete: presign flow, `/audio/restore` (api+web), HEAD-preflight, `boto3`, `@aws-sdk/*`. Fix C-6/C-9 here.
- **Verify:** full lifecycle on fixtures — upload → transcribe → seek/playback (Range
  requests) → export → delete removes files; bulk delete; YouTube path stores WAV locally.

### Phase 2 — Local ASR (removes Riva/NIM) — deferred 2026-07-12 (keeping NIM; no GPU, see §1)
- New `api/asr/local_whisper.py` implementing the existing `ASRBackend` Protocol with
  **faster-whisper**. Env: `WHISPER_MODEL` (default `large-v3-turbo`), `WHISPER_DEVICE`
  (auto: cuda→cpu), `WHISPER_COMPUTE` (float16/int8). `word_timestamps=True` → real
  `Word` lists; whole-file transcription with per-segment progress callbacks —
  **no chunking**, which also fixes C-4's root cause.
- Diarization (optional, flag-gated): pyannote via whisperX-style alignment. Requires a
  one-time gated HF model download — document it; ship with diarization off by default.
- Whisper `task=translate` covers the existing translate-to-English mode.
- Delete `asr/parakeet.py`, `asr/whisper.py`, fallback state machine in
  `pipeline_transcribe.py` (keep the module as a thin progress wrapper), riva/grpcio deps.
  Update `web/lib/asr-catalog.ts` + `lib/prefs.ts` + Prisma default to the local model
  IDs (single source of truth while touching it).
- CPU-only servers: `large-v3-turbo` int8 ≈ real-time on a modern 8-core; `medium`/
  `distil` as fallback. GPU strongly recommended for hour-long audio.
- **Verify:** English + Cyrillic fixtures — segments have word timestamps (click-to-seek
  lands mid-segment), detected language is bare ISO, duration parity with ffprobe;
  regression test transcript quality vs a saved NIM output.

### Phase 3 — Local LLM (removes NVIDIA integrate API) — deferred 2026-07-12 (keeping integrate API)
- Point `LLM_BASE_URL` at Ollama (`http://ollama:11434/v1`) or llama.cpp server;
  `LLM_MODEL` per deployment. `llm.get_client` already works unchanged.
- Make `response_format={"type":"json_object"}` conditional (`LLM_JSON_MODE`, default
  on — Ollama supports it; the `_parse_json` fence-strip already handles servers that
  don't). Add explicit `max_tokens` and client timeout everywhere (also C-5, C-7).
- Model guidance: insights prompts ship the whole segment outline — an hour of audio is
  ~15–30k tokens, so the model needs a ≥32k context window (e.g. `qwen3:14b/32b`,
  `llama3.1:8b` at reduced quality). Add outline truncation (drop `text` to ~120 chars
  per segment past a budget) as a guard; map-reduce summarization is a later enhancement.
- **Verify:** all four insight kinds on fixtures; long_summary on a Russian fixture stays
  Russian (proves C-3 fix); translation round-trip; graceful `None` degradation with the
  LLM container stopped.

### Phase 4 — Local Postgres + single-host deployment — shipped 2026-07-12
(Runbook: `docs/self-hosting-deploy.md`. Verified E2E in compose: signup/login →
upload → NIM transcription → insights + translation → Range playback → export →
delete; api unreachable from host and 401 without `API_TOKEN`. Neon data
migration is an operator action in the runbook, not code.)
- `docker-compose.yml`: `postgres:17` (+volume), `api` (existing Dockerfile), `web`
  (new Dockerfile; set `output: "standalone"` in the empty `next.config.ts`), shared
  `STORAGE_DIR` volume for api+web. No `ollama` container while Phase 3 is deferred.
  API and Postgres on the internal network only; only web (or a reverse proxy w/ TLS)
  is published. API keeps outbound access to the NVIDIA endpoints.
- Web changes: `AUTH_URL` + `AUTH_TRUST_HOST=true` (off Vercel), Google provider
  env-gated (A-1 revised — optional, off when creds unset), vendor fonts via
  `next/font/local` (build currently fetches Google Fonts),
  run `prisma migrate deploy` as a startup/init step instead of inside `build`
  (build currently requires a reachable DB).
- Data migration: `pg_dump` Neon → restore locally; `rclone` R2 bucket → `STORAGE_DIR`.
  Document backup story (nightly `pg_dump` + storage rsync).
- **Verify:** `docker compose up` on a clean machine → sign up → upload → full pipeline
  → playback/export, with the host's network egress blocked except YouTube and the
  NVIDIA API endpoints (proves no hidden external calls).

### Phase 5 — Post-migration enhancements (optional, unordered)
- ~~Word-level active-word highlight + precise click-to-seek in the transcript UI~~
  **Shipped 2026-07-12** (rows view; Parakeet word timestamps were already stored
  per segment — Whisper-path rows fall back to segment-level behavior).
- Speaker diarization UI (names, colors) once pyannote is enabled — *blocked on
  Phase 2 (deferred).*
- Map-reduce insights for multi-hour audio; per-chapter summaries on demand.
- ~~Store playback audio as Opus/FLAC~~ **Shipped 2026-07-12** (Ogg/Opus 24k VBR,
  ~20x smaller; pre-switch rows keep streaming their stored .wav key).
- ~~P2 fixes from §3 and the §4 cleanup backlog~~ **Done 2026-07-12** (see §3/§4).

## 6. Assumptions & open questions

- **A-1 Auth:** ~~assumed credentials-only for self-hosting (drop Google OAuth)~~
  **Revised 2026-07-12 (user decision): Google OAuth stays**, env-gated on
  `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET` (provider and button absent when unset, so a
  bare self-hosted deploy is credentials-only). S-1's takeover vector stays closed by
  the Phase 0 removal of `allowDangerousEmailAccountLinking` — a Google sign-in against
  an existing credentials email errors instead of linking. Email verification is only
  needed if auto-linking is ever reintroduced.
- **A-2 Hardware:** ~~unspecified~~ **Resolved 2026-07-12:** no dedicated NVIDIA GPU on
  the target host. Consequence: local inference (Phases 2/3) deferred; NVIDIA cloud APIs
  stay for ASR + LLM.
- **A-3 YouTube:** the ingest feature inherently contacts YouTube; kept.
- **A-4 Translation feature:** kept (it's pure LLM, migrates with Phase 3).
- **A-5 Multi-user:** the schema is multi-user; assumed the self-hosted instance keeps
  that (family/team use) rather than being stripped to single-user.
- **A-6 Windows dev:** dev machine is Windows; deployment target assumed Linux/Docker.
  `STORAGE_DIR` path handling must stay `pathlib`-clean.
