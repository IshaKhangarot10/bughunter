# Learning Notes

## 1. What is an "AI agent" here?
A program that loops: **observe → decide → act → check**, where an LLM does the "decide" step.
Our loop is `testRequirement()` in `backend/src/agent/loop.js`:
1. **Observe** (`observe.js`): turn the page into short text: title, visible text, numbered elements.
2. **Decide** (`gemini.js callJson`): the LLM gets the requirement + observation + recent steps and returns ONE action as JSON.
3. **Act** (`act.js`): Playwright clicks/types/selects/navigates.
4. **Check** (`diffObservations`): compare the page before and after. Was the `expectation` met?
5. Repeat until the LLM says `done` with a verdict, or a limit is hit.

The LLM never touches the browser directly. It can only pick from the menu of actions we allow. That is the safety model:
**the code holds the power, the LLM only suggests.**

## 2. Playwright
A library that drives a real browser (Chromium/Firefox/WebKit) from code. Key ideas:
- `browser` → `context` (an isolated profile: cookies/localStorage) → `page` (a tab). We use a fresh context per test so state doesn't leak between tests.
- **Locators** (`page.locator('[data-bh-id="4"]')`) wait automatically until the element is ready.
- **Events**: `page.on('console' | 'pageerror' | 'response' | 'requestfailed' | 'dialog')` let us record problems without the LLM (`browser.js`).
- **Headless** = no visible window. Set `HEADLESS=false` in `.env` to watch it work.

## 3. Accessibility tree / numbered elements
Browsers build an accessibility tree: for each element, a **role** (button, link, textbox) and a **name** (what a screen
reader says, e.g. from `aria-label`, `<label>`, or the text inside). We build a mini version of it in `observe.js`:
`[4] button "Delete Buy milk"`. Why: it's short (cheap for the LLM) and meaningful, and the number gives an exact target.

## 4. Structured output + Zod
LLMs return text. We need reliable JSON. Two layers:
- Ask for JSON (`responseMimeType: 'application/json'` + the shape described in the prompt).
- **Validate with Zod** (`schemas.js`). Zod checks types, allowed values (`action` must be one of 5), and rules
  (`done` needs a verdict). If validation fails, we send the error back to the model and ask again (max 2 retries).
Never trust LLM output without validating it. A bad reply should cause a clean retry, not a crash later.

## 5. Rate limits & retries (client side)
The free Gemini tier allows only a few requests per minute. On HTTP 429 (too many requests) we wait (using Google's
suggested delay if it gives one) and retry up to 3 times, then throw `QuotaError` so the caller can report it honestly
(`gemini.js rawCall`).

## 6. Before/after state comparison
`diffObservations()` compares two observations: URL change, text that appeared or disappeared, elements that appeared or
disappeared, new errors. The result, e.g. `text appeared: "3 tasks remaining"`, goes into the next prompt next to the
model's own `expectation`. That's how the agent notices "I clicked Delete but nothing changed" → FAIL.

## 7. Safety guards (`act.js`)
- Navigation only to http/https and only within the app's own origin.
- Typing a 13–19 digit number that isn't a known test card is blocked.
- The prompt says to use only fake data. Browser dialogs (alert/confirm) are auto-accepted and recorded.

## 8. Latency, "thinking" and choosing a model
Newer "thinking" models spend hidden tokens reasoning before answering (`usageMetadata.thoughtsTokenCount`).
An agent makes many small calls, so per-call latency multiplies: 60 s × 20 steps is unusable. We set
`thinkingConfig.thinkingLevel = LOW` and picked the model by **measuring** it, not by its version number (see PROJECT_LOG P1).
Debug trick: `DEBUG_LLM=1` prints every invalid LLM reply plus the Zod issue (`gemini.js callJson`).

## 9. Provider-agnostic LLM layer, fallback & pacing (`backend/src/llm/`)
- **Adapter pattern:** every provider exposes the same `complete({system,user})`. The rest of the app only calls
  `callJson(schema)`, so swapping Gemini for Groq didn't touch the agent at all.
- **Rate limits come in several kinds:** requests/minute (RPM), tokens/minute (TPM), requests/day (RPD), tokens/day (TPD).
  Gemini free = 20 RPD (too small). Groq free = 1000 RPD, 8000 TPM. Read them from response headers (`x-ratelimit-*`), not from memory.
- **Client-side pacing:** keep a 60 s sliding window of tokens used per provider. Before calling, check that
  used + estimated ≤ 85% of TPM (`waitNeeded()`). Cheaper than getting 429s.
- **Fallback chain:** on 429, put the provider in cooldown (`retry-after`) and try the next one. Log which model answered,
  because results from different models aren't identical.
- **Token estimate:** ~4 characters ≈ 1 token (`estimateTokens`). Good enough for budgeting.
- **JSON mode:** Groq `response_format: {type:'json_object'}`, Gemini `responseMimeType: 'application/json'`. Both still go through Zod.

## 10. Rule-based checks vs LLM checks (`backend/src/checks/ruleChecks.js`)
| | Rule checks | LLM agent |
|---|---|---|
| Finds | console/page errors, HTTP ≥ 400, broken images, "undefined"/"NaN", dead links | "does the feature do what the prompt asked?" |
| Cost | free, instant | tokens + seconds |
| Reliability | deterministic, no hallucination | can be wrong, so it's measured with the eval |
| Blind spot | doesn't know what the app *should* do | can miss technical errors it doesn't look at |
They complement each other. In the eval, gallery/nav are caught by rules alone, while todo/calculator/search can only be caught by the agent.
How the rules work: Playwright events (`page.on('pageerror')`, `'response'`), `img.complete && naturalWidth === 0`
(broken image), a TreeWalker over visible text nodes (bad text), and `context.request.get(href)` for every link (dead links).

## 11. Evaluation (`eval/`)
An agent that "seems to work" on demos proves little. An eval gives a number.
- **Test set with ground truth:** 10 apps, each with exactly ONE planted bug written in `answer-key.json`.
- **Metrics:** caught (recall on planted bugs), missed, **false alarms** (FAILs that aren't the planted bug, so precision
  matters too), COULD_NOT_TEST (agent limits), avg seconds, LLM calls/tokens.
- **Fairness rules:** matching rules written *before* the first run, never edit the key after seeing results, report real numbers.
- **Keyword-group matching:** a FAIL matches if its text has ≥1 word from *every* group. It's simple and transparent, though it
  can be fooled. An LLM judge would be the next step.
- **Limitation:** 10 small apps written by me is a small, friendly sample. It shows the pipeline works and gives a baseline, not production accuracy.

## 12. Background jobs + Server-Sent Events (`backend/src/api/`)
- `POST /api/scan` saves a Scan doc, puts it in a queue, and returns **202 Accepted + scanId** right away (`routes.js`).
- The queue (`scanQueue.js pump()`) runs one scan at a time and calls `emit(id, event)` for each progress event.
- **SSE** = a normal HTTP response that never ends. The server writes `data: {...}\n\n` blocks, and the browser's
  `new EventSource(url)` fires `onmessage` for each one. Headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache`.
- **Replay:** events are kept in memory per scan, and `subscribe()` first sends the old events, then new ones.
- **Keep-alive:** a line starting with `:` is a comment, so `: ping` every 15 s stops proxies from killing idle streams.
- SSE vs WebSocket: SSE is one-way (server → client), simple, auto-reconnects. WebSocket is two-way and needs more setup. We only need one-way.

## 13. Rate limiting & abuse protection
- **Per IP:** a sliding window (`rateLimit.js`) keeps a list of timestamps per IP, and >5 in the last hour → 429 + `Retry-After`.
  Behind Render's proxy, `app.set('trust proxy', 1)` makes `req.ip` the real client IP (from `X-Forwarded-For`).
- **Global daily cap:** counted in MongoDB, so it survives restarts and protects the LLM budget.
- In-memory limits only work with ONE server instance. With several you'd use Redis.

## 14. SSRF (`urlGuard.js`)
Server-Side Request Forgery: the user gives a URL and *our server* fetches it. An attacker could point it at
`http://169.254.169.254/` (cloud metadata with secrets) or `http://localhost:27017`. The defence: resolve the hostname with DNS and
reject private ranges (10/8, 172.16/12, 192.168/16, 127/8, 169.254/16, 100.64/10, ::1, fc00::/7, fe80::/10). Only http/https.

## 15. MongoDB + Mongoose
One `Scan` document holds everything (requirements, results, steps, thumbnails), because a scan is always read as a whole.
`mongodb+srv://` URLs need a DNS **SRV** lookup to find the cluster hosts. See PROJECT_LOG P3 for the Windows DNS bug.

## 16. Frontend: live updates with EventSource + useReducer (`frontend/src/lib/useScan.js`)
- `new EventSource(url)` opens the SSE stream. `onmessage` receives each `data:` block. On network errors it
  **reconnects automatically**, and because our server replays all events, we reset state in `onopen`.
- **`useReducer`** suits "state that changes through many event types": each SSE event is an action, and the reducer is
  a pure function (old state + event → new state). It's easy to test and reason about.
- **One view model** (`viewOf`) for live and finished scans, so the same components render both.
- **Vite env vars** must start with `VITE_` to reach the browser (`import.meta.env.VITE_API_URL`). They're baked in at build time,
  so changing them on Vercel needs a redeploy.
- **Tailwind 4:** `@import "tailwindcss";` in CSS + the `@tailwindcss/vite` plugin. No config file needed.

## 17. UI polish techniques (`frontend/src/index.css`, `components/Mascot.jsx`)
- **Glassmorphism:** semi-transparent white + `backdrop-filter: blur()` + a light border. It only looks good on a colourful background (our blobs).
- **Animated gradient text:** a wide gradient as `background-image`, `background-clip: text`, transparent text colour, then animate `background-position`.
- **SVG + framer-motion:** `<motion.g animate={{ y: [0,-5,0] }} transition={{ repeat: Infinity }}>` animates parts of an SVG.
  `transformBox: 'fill-box'` makes rotate/scale use the shape's own centre.
- **Reduced motion:** some people get dizzy from animation. The OS setting `prefers-reduced-motion` is honoured in CSS (`@media`) and in
  framer-motion (`MotionConfig reducedMotion="user"`, `useReducedMotion()` for the count-up).
- **Test UI with screenshots:** Playwright at 3 widths caught 3 layout bugs my eyes would have missed in a hurry.

## 18. Docker image for Playwright (`backend/Dockerfile`)
- A browser needs many Linux system libraries (fonts, graphics, audio). Microsoft publishes images with all of them plus the browsers:
  `mcr.microsoft.com/playwright:v<version>-noble` (noble = Ubuntu 24.04).
- **The versions must match:** the npm `playwright` package looks for a browser *build number*. If the image has a different build,
  you get "Executable doesn't exist". So pin both to `1.65.2`.
- Layer caching: copy `package*.json` and `npm ci` first, then the source, so code changes don't reinstall dependencies.
- `--disable-dev-shm-usage`: Docker gives `/dev/shm` only 64 MB, and Chromium can crash using it. This flag makes it use `/tmp` instead.
- Render free tier: 512 MB RAM, sleeps after ~15 min idle (cold start ~60 s), and sets `PORT` for you.

## 19. Express 5 gotcha
`app.listen(port, (err) => …)`: in Express 5 the callback also receives errors such as `EADDRINUSE`. Always check `err`.
