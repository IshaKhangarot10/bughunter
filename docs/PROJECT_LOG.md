# Project Log: BugHunter

## Phase 0: Setup (2026-12-10)
**Built:** monorepo (`backend/`, `frontend/`, `eval/`, `docs/`), `.gitignore`, `backend/.env.example`,
`src/config.js` (all limits in one place), `npm run models` (lists the Gemini Flash models your key can use).

**Decisions**
- **Versions pinned to what npm reports today:** playwright 1.65.2, @google/genai 3.8, zod 4, express 5, dotenv 18.
  Playwright's version matters most: the Docker image in P5 must be exactly `v1.65.2`.
- **Model name comes from `GEMINI_MODEL`, discovered with `npm run models`**, not hard-coded, because Flash model names change
  often and free-tier availability varies by key.
- **ES modules (`"type": "module"`) + `path.join` + `fileURLToPath`:** works the same on Windows and in Linux Docker.
- **`eval/answer-key.json` lives outside `backend/`:** the agent code can't read it by accident, and it never ships in the Docker image.

**Bugs hit**
- `npm install` didn't download Chromium for 1.65.2 (the existing download was for an older build, 1248 vs 1255).
  Fix: `npx playwright install chromium`. The `postinstall` script runs the same command for fresh installs.

## Phase 1: Agent tests 1 requirement on 1 app (CLI)
**Built**
| File | Role |
|---|---|
| `src/llm/gemini.js` | `callJson()`: Gemini call + JSON parse + Zod validation + up to 2 corrective retries; 429/503 backoff; `QuotaError` |
| `src/llm/schemas.js` | `agentActionSchema`: the only action shape we accept |
| `src/llm/prompts.js` | system prompt + per-step user prompt |
| `src/agent/browser.js` | launch Chromium, new isolated page, record console/page errors, HTTP >= 400, failed requests, dialogs |
| `src/agent/observe.js` | `observe()` numbers interactive elements; `diffObservations()` before/after diff |
| `src/agent/act.js` | executes click/type/select/navigate with guards (same-origin navigation, no real card numbers) |
| `src/agent/loop.js` | `testRequirement()`: the agent loop |
| `src/testAppsServer.js` | serves `test-apps/` on a random local port (and later inside Express) |
| `src/cli/agent-cli.js` | `npm run agent -- todo "requirement"` |
| `test-apps/todo/` | first test app + its original prompt |

**Decisions + WHY**
- **The agent sees numbered elements, not raw HTML.** Raw HTML is large (more tokens, slower, costs more) and makes the model
  write CSS selectors that break easily. A number like `[4]` can't be wrong in that way. We tag elements with `data-bh-id`
  so the number maps back to exactly one element.
- **DOM + ARIA names instead of Playwright's accessibility API.** The old `page.accessibility.snapshot()` was removed
  from Playwright. Reading role/aria-label/label/placeholder in the DOM gives the same "what a screen reader would say"
  information, and we fully control it.
- **The before/after diff is computed in code, not by an extra LLM call.** After every action we diff URL, visible text and
  elements, then feed `expected: X | observed: Y` into the next prompt, and the model judges it. That costs 0 extra
  calls (important for the free tier).
- **Crossed-out text is added to the observation.** `innerText` doesn't show CSS styling, so a "mark complete" feature
  would look like it did nothing. We append `[crossed-out text: ...]`.
- **Stuck detection:** the same action+target+text 3 times in a row stops the run with COULD_NOT_TEST.
- **temperature 0 + minimal thinking:** more repeatable and faster. If the model rejects the thinking setting, we drop it
  automatically.
- **Three verdicts, not two:** COULD_NOT_TEST keeps "the agent got lost" separate from "the app is broken", so the eval
  doesn't count the agent's own failures as app bugs.

**Rejected alternatives**
- Vision-only agent (screenshots to the model): more tokens and less precise clicking. Screenshots are kept only as evidence for humans.
- LangChain or another agent framework: extra layers for a 100-line loop, and harder to explain in an interview.
- Gemini function calling: JSON mode + Zod is simpler, and Zod gives one validation path for every LLM reply.

**Bugs hit**
- Checkbox toggles produced "NO VISIBLE CHANGE" in the diff. Fix: crossed-out text detection (see above).

### P1 measurements & fixes (after the first real runs)
| Run | Model | Result | Time | LLM calls | Bad-JSON retries |
|---|---|---|---|---|---|
| delete a task | gemini-3.8-flash | PASS ✔ | 241.5 s | 4 | 1 |
| counter decreases on complete (planted bug) | gemini-3.8-flash | FAIL ✔ | 148.5 s | 5 | 1 |
| delete a task | gemini-3.5-flash + LOW thinking + schema fix | PASS ✔ | 3.7 s | 2 | 0 |
| counter bug | gemini-3.5-flash + LOW thinking | FAIL ✔ | 40.4 s (incl. one 22 s 429 wait) | 5 | 1 (before the schema fix) |

1. **Slow model.** A one-line test prompt took 12–66 s on gemini-3.7/3.8-flash and 1–3 s on **gemini-3.5-flash**
   (measured twice per model on the free tier). gemini-2.5-* now returns 404 (retired). **Decision: GEMINI_MODEL=gemini-3.5-flash.**
   Lesson: measure latency per model. The newest model isn't automatically the best choice for an agent loop with many calls.
2. **`thinkingLevel: MINIMAL` was rejected (400)** by 3.8-flash, so the code silently fell back to default thinking.
   Fix: `GEMINI_THINKING_LEVEL` env var, default `LOW` (accepted by 3.x), and a visible warning if it's rejected.
3. **One bad-JSON retry per run.** With `DEBUG_LLM=1` we saw the model send `"expectation": null` on `done`.
   That's a reasonable reply, so we fixed the schema (`nullish → ''`) instead of making the model retry. Every retry is a wasted request.
4. **429 on the free tier:** the backoff waited 22 s (Google's suggested delay) and continued. Expect this during eval.

## Provider switch: Gemini → Groq (with a fallback chain)
**Why:** while starting P2 we measured the real free-tier limit. The 429 error said
`GenerateRequestsPerDayPerProjectPerModel-FreeTier, quotaValue: 20`, so gemini-3.5-flash allows **20 requests per day**.
One eval run needs ~150 calls. Isha chose not to enable billing and to switch to Groq's free tier
(1000 requests/day, 8000 tokens/min per model, ~200K tokens/day; read from Groq's `x-ratelimit-*` headers).

**What changed**
- `src/llm/providers.js`: one adapter per provider, all with the same `complete({system,user}) → {text,tokens}`.
  Groq uses its OpenAI-compatible REST API with `response_format: json_object`, so no extra SDK is needed. Gemini still uses `@google/genai`.
- `src/llm/index.js`: `callJson(schema)` is now provider-agnostic. Chain (from `LLM_CHAIN`):
  `groq:openai/gpt-oss-120b → groq:qwen/qwen3.8-27b → gemini:gemini-3.5-flash`.
  - **Fallback:** on 429/quota or an error, that provider gets a cooldown (Groq's `retry-after`) and the next one answers.
  - **Pacing:** we track tokens used per provider in the last 60 s. If a call would exceed 85% of its TPM, we skip to the next
    provider. If all are busy, we wait for the soonest one. If that's more than 65 s away, we throw `QuotaError` (the eval stops; apps are never silently skipped).
  - **Which model answered** is recorded on every step (`step.model`) and summed in `llmStats.byProvider`.
- Token budget: each prompt ≤ ~1,500 tokens (`config.limits.maxPromptTokens`). Page text 1000 chars, max 40 elements, last 5 steps.
  `buildPrompt()` in `loop.js` shrinks the text and then the history until the prompt fits. A real call measured ~900 tokens.
- Scan limit raised from 120 s to 240 s (pacing can add waits). Daily cap of 25 scans total (enforced in the API, P3).
- Reasoning: gpt-oss uses `reasoning_effort: low`, qwen uses `none` (both accepted, checked against the API).

**Rejected alternatives:** enabling Gemini billing (Isha's decision: no). Rotating several free Gemini models (each has 20/day:
too small, and results would be inconsistent). LangChain/LiteLLM (a 100-line adapter is enough and easier to explain).

**Bug hit:** Groq's 429 message contains the organization id. It's stripped before logging.

## Phase 2: requirements + rule checks + 10 apps + eval
**Built**
| File | Role |
|---|---|
| `src/scan/extractRequirements.js` | prompt → 4–6 requirements `{id,title,verify}` (1 LLM call, Zod `requirementsSchema`) |
| `src/checks/ruleChecks.js` | `findingsFromEvents` (console/page/http errors), `domFindings` (broken images, visible undefined/NaN/[object Object]), `deadLinkFindings` (GET each link, max 20) |
| `src/scan/runScan.js` | full scan: extract → rule checks on load → each requirement in a fresh browser context → rule checks after each → report |
| `test-apps/*` | 10 static apps, each with `prompt.txt` and ONE planted bug |
| `eval/answer-key.json` | planted bug + matching signals per app, plus the scoring rules (written before the first run) |
| `eval/run-eval.js` | `npm run eval [-- --only=a,b]`: runs, scores, writes `results.md`, `results.json`, `runs/<app>.json` |

**Planted bugs** (mix of interaction bugs only the agent can find and technical bugs the rule checks find):
todo counter not updating · login no error on wrong password · calculator × adds · cart Remove throws TypeError ·
signup no 8-char password check · gallery missing image · search case-sensitive · counter Reset → "undefined" ·
contact form posts to a 404 endpoint · nav Pricing link dead.

**Decisions + WHY**
- **A fresh browser context per requirement:** state (localStorage, deleted items) from one test can't break the next.
- **Rule checks run on load AND after every requirement:** some technical bugs (Count: undefined, the cart TypeError) only appear after interaction.
- **Ignored on purpose (documented, not hidden):** `/favicon.ico` 404s (the browser requests it automatically), and the console's
  "Failed to load resource" lines, which duplicate the http_error finding for the same request.
- **Answer-key matching uses keyword groups (AND of ORs)** so that e.g. a FAIL about "delete" doesn't count as catching the
  "counter on complete" bug. Rules are stored inside `answer-key.json` and copied into `results.md`.
- **Before any LLM run, all 10 apps were checked with rule checks + scripted Playwright clicks.** 8 apps load clean
  (so they create no false alarms), and every planted bug was confirmed to really happen.
- **Eval settings:** max 6 requirements × 8 steps, 240 s/scan, apps run one after another.

**Trial run (todo + gallery):** 2/2 caught, 0 false alarms. The gallery "responsive grid" requirement was honestly
COULD_NOT_TEST (the agent has no "resize window" action).

### Eval v1: official baseline (2026-12-10), answer key unchanged
| Metric | Value |
|---|---|
| Caught | **8 / 10** (todo, login, cart, signup, gallery, search, contact, nav) |
| Missed | 2 (calculator, counter) |
| False alarms | 1 (calculator R1 "digit input: no visible change") |
| Avg time | 56.1 s/app · 162 LLM calls · ~115K tokens (gpt-oss-120b + qwen3.8-27b; Gemini was still at quota) |
Saved as `eval/results-v1.md` / `results-v1.json`.

**Root causes of the misses (both were agent bugs, found by reading `eval/runs/<app>.json` step traces):**
1. **Calculator: set-based diff bug.** `diffObservations` compared *sets* of text lines. When the display changed to "7", the
   line "7" already existed (the button label), so the diff said "NO VISIBLE CHANGE". That caused the false alarm on digit input,
   and the agent only tested `+` under a combined "basic arithmetic" requirement, so `×` was never pressed.
   **Fix:** a multiset diff (count each line).
2. **Counter: over-eager stuck detection.** Three identical clicks on "+" were treated as "stuck" even though every click
   changed the count. The agent was stopped before pressing Reset. **Fix:** stop only if the repeated action made *no visible change* (or failed).
Both fixes are general agent improvements, not tuned to the test apps. Eval v1 stays the official number until a full rerun.

## Phase 3: Express API + SSE + MongoDB
**Built**
| File | Role |
|---|---|
| `src/server.js` | Express app: CORS, JSON body limit, `trust proxy`, `/test-apps` static, `/api` routes |
| `src/api/routes.js` | `GET /api/health`, `GET /api/samples`, `POST /api/scan`, `GET /api/scan/:id/stream` (SSE), `GET /api/scan/:id` |
| `src/api/scanQueue.js` | one-at-a-time queue + in-memory event log per scan, replayed to late SSE subscribers |
| `src/api/urlGuard.js` | http/https only; in production blocks localhost/private/link-local/CGNAT IPs (after DNS lookup); own `/test-apps/` allowed |
| `src/api/rateLimit.js` | sliding window: 5 scans per IP per hour |
| `src/db/Scan.js`, `connect.js` | Mongoose model (requirements, results with steps + base64 thumbnails, rule findings, llm stats) |

**Decisions + WHY**
- **The POST returns `202 + scanId` immediately and the scan runs in the background.** A scan takes 20–120 s, which is too long for one HTTP request (proxies time out).
- **SSE instead of WebSockets:** data only flows server → browser. SSE is plain HTTP, the browser's `EventSource` reconnects
  by itself, and there's no extra library. A `: ping` comment every 15 s keeps proxies from closing idle connections.
- **Replay buffer:** events are stored per scan in memory, so a client that connects late (or reconnects) gets everything from the start.
- **One scan at a time:** the free server has ~512 MB RAM, and one Chromium is the safe maximum. Other scans wait in the queue.
- **Daily cap of 25 scans total:** counted in Mongo (`createdAt >= today 00:00 UTC`), so it survives restarts. It protects the free LLM token quota.
  Returns `429 {error:'daily_limit'}`, which the UI shows as "Daily demo limit reached, see the example report".
- **Privacy:** only a SHA-256 hash of the IP is stored, never the raw IP.
- **Screenshots:** JPEG q50 (~14 KB each) as base64 in the document. A counter scan document was 164 KB, and Mongo's limit is 16 MB.
- **Input validation with Zod** on the POST body (URL length, prompt 20–4000 chars).

**Bugs hit**
- **`querySrv ECONNREFUSED` connecting to Atlas.** `mongodb+srv://` needs a DNS SRV lookup, and Node on this Windows machine uses
  `127.0.0.1` as its DNS server (a local proxy) which refuses SRV queries. Fix in `connect.js`: on that error, retry with
  `dns.setServers(['8.8.8.8','1.1.1.1'])` for this process only.

**Checkpoint results:** health/samples/validation/404 all correct. SSRF guard: 7/7 internal URLs blocked, public and own sample allowed.
Rate limiter: 6th request from the same IP → 429. End-to-end counter scan: 18 s, live steps with thumbnails, R5 Reset FAIL + rule
`bad_text "Count: undefined"`, report read back from Mongo.

**Known limitation:** the SSRF check runs on the start URL and on links. A public site that *redirects* the browser to an internal
address isn't blocked yet. Next step: `context.route('**')` checking each request's resolved IP.

## Phase 4: React UI (Vite 8 + React 19 + Tailwind 4)
**Built** (`frontend/`)
| File | Role |
|---|---|
| `src/App.jsx` | page layout, server wake-up indicator (`useServerUp` pings `/api/health`), status/error banners |
| `src/lib/useScan.js` | `useReducer` state machine: idle → submitting → queued → running → done/error; SSE handling; `loadExample()`; `viewOf()` merges live and finished data into one view |
| `src/lib/api.js` | fetch wrappers; `VITE_API_URL` |
| `src/lib/bugs.js` | `buildBugs(report)`: FAIL requirements + rule findings → bug cards (severity, steps to reproduce, template fix prompt; P6 replaces these with server-side ones) |
| `components/ScanForm.jsx` | sample picker (from `/api/samples`), URL + prompt, "Hunt for bugs", **"View example report"** |
| `components/Checklist.jsx` / `Timeline.jsx` / `BugCards.jsx` / `EvalResults.jsx` | the result panels; screenshot lightbox; copy-to-clipboard fix prompts |
| `public/example-report.json` | a saved real scan (from `npm run export-example`) |
| `src/data/eval-results.json` | eval summary bundled into the UI (from `npm run eval:export`) |

**Decisions + WHY**
- **The example report is a static file in the frontend** (`/example-report.json`), not an API call. A reviewer sees a complete real
  result even if the free backend is asleep or Chromium crashes, which was the whole point of the fallback.
- **Eval numbers are bundled at build time** for the same reason. v1 is labelled "blind, headline". v2 (later) is labelled
  "after fixes, same 10 apps, so optimistic".
- **On SSE (re)connect the state is reset**, because the server replays every event from the start, so a reconnect can't duplicate steps.
- **The final report comes from `GET /api/scan/:id`**, not from the accumulated events: the database copy is the source of truth.
- **Error UX:** network failure → "server may be waking up (~60 s)". 429 daily/IP limit → a button to open the example report.
- **Mobile:** single column with the order form → results → eval; it auto-scrolls to results on phones.
  Desktop: two columns with `grid-rows-[auto_1fr]` (without it, the tall results column stretched row 1 and pushed the eval box down).

**Checked with Playwright** (desktop 1366 px + iPhone-size 390 px): example report loads, live cart scan (69 s: R3 Remove FAIL +
uncaught TypeError), no console errors, no horizontal overflow on mobile.

**Todo for P5:** the example report currently shows a `localhost` URL. Regenerate it from a scan on the deployed server.

## P4.5: Visual redesign ("cute, classy, soft"), visual only
No logic, API, state or behaviour changed. Same props/handlers. Only markup and classes changed, plus two display-only additions:
`Timeline` got a `busy` prop (to show "agent thinking…"), and `App` derives a `mood` for the mascot from the existing state.

- **Theme (`src/index.css`):** Tailwind 4 `@theme` tokens (lavender/peach/mint/coral colours; Fredoka display, Plus Jakarta Sans body,
  JetBrains Mono for agent steps, loaded from Google Fonts) and custom utilities: `glass` (frosted card), `lift` (hover raise),
  `shimmer` (light sweep on pill buttons), `gradient-text` (animated headline).
- **Mascot (`components/Mascot.jsx`):** an original SVG ladybug detective ("Dot") animated with framer-motion. Moods: idle (bounce + blink),
  searching (magnifier wiggle, eyes scanning), happy (^^ eyes, sparkles), surprised (O mouth, "!" marks).
- **Motion:** timeline steps fade/slide in, bug cards stagger in, the copy button pops "✓ Copied!", eval numbers count up.
- **Accessibility:** `MotionConfig reducedMotion="user"` + a CSS `prefers-reduced-motion` block, so all animations stop.
  Checked: the stat shows "8/10" immediately with reduced motion. Text colours are dark on pastel (e.g. mint-800 on mint-100).
- **Layout bugs found with Playwright screenshots and fixed:** pill buttons wrapped to two lines in the narrow column
  (→ 2-column grid + `whitespace-nowrap`); "for?" orphaned on its own headline line (→ `text-balance`, slightly smaller);
  the background ended after the first screen in long pages (→ gradient on `<html>` too, blobs stay `fixed`).
  Verified at 1440 / 1024 / 390 px: buttons one line (48 px), no horizontal overflow, no console errors.

**Backend issue noticed during screenshots (not fixed here; visual-only task):** one live scan failed with
"LLM returned invalid JSON after 2 retries: Unexpected end of JSON input". Groq occasionally rejects gpt-oss output
(`json_validate_failed`), and `callJson` retried the *same* provider 3 times. Proposed fix: on `bad_output`, fall through to the next provider.

## Pre-P5 fixes
1. **Model fallback on invalid JSON:** `callJson` now keeps an `avoid` set. A model that returns invalid JSON (or that Groq rejects with
   `json_validate_failed`) goes to the end of the chain for the retry, so the next attempt is answered by a *different* model.
   Tested with a fake chain: broken-model → good-model, 1 retry, correct result.
2. **"Failed running src/server.js" with `npm run dev`:** Express 5's `app.listen(port, cb)` calls `cb(err)` when listening fails
   (e.g. `EADDRINUSE`). Our callback ignored `err` and printed "BugHunter API on …" anyway, which was misleading. The port was busy because
   test servers from the UI checks were using 4000 (and my cleanup that stopped processes on port 4000 may have stopped Isha's dev server).
   Fix: check `err` and print a clear "Port 4000 is already in use" message with `netstat`/`taskkill` instructions, exit code 1.
   Lesson: read the framework's changelog. Express 5 changed listen-error behaviour.

## Phase 5: Deploy (Render + Vercel)
- `backend/Dockerfile` is based on `mcr.microsoft.com/playwright:v1.65.2-noble` (tag checked on MCR). `playwright` is pinned to exactly
  `1.65.2` in package.json, because a version mismatch means "Executable doesn't exist" at runtime (the same error we hit locally in P1).
- `npm ci --omit=dev --ignore-scripts`: the image already has Chromium, so we skip our postinstall download. Runs as the non-root `pwuser`.
- Only `src/` and `test-apps/` are copied into the image. `eval/` (with the answer key) is never deployed.

## P5: Deploy (done 2026-12-10)

- **Live:** frontend https://bughunter-seven.vercel.app · API https://bughunter-api-1nkd.onrender.com (Docker, Playwright 1.65.2 image). Both checked in an incognito window.
- **Example report** regenerated from a real production scan (todo: 4 PASS, 1 FAIL, the planted counter bug), so it no longer shows a localhost URL.
- **Eval v2** ("after fixes, same 10 apps, so optimistic"): 9/10 caught, 2 false alarms, 49.2 s/app, 158 calls / 111,677 tokens. Gemini answered 16 calls, so the fallback chain was used for real.
  - Counter is now caught.
  - Calculator is still missed: the agent expected "+" to change the display and gave up on that requirement.
  - The 2 false alarms were wrong agent judgements (todo counter "not updating" on add; nav "no highlight").
  - Takeaway: fixing a bug in the agent code doesn't remove run-to-run variation in the model's judgement. v1 stays the headline.
- **Files:** v1 per-app runs are in `eval/runs-v1/`, v2 runs in `eval/runs-v2/`, summaries in `results-v1.*` / `results-v2.*`.
- Wrote `README.md` and `docs/PROBLEM_DESCRIPTION.md`.
