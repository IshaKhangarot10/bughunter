# Interview Prep

### Q: Walk me through how your agent tests a requirement.
It's a loop in `loop.js`. I turn the page into a compact list of numbered interactive elements plus visible text, send that
with the requirement and the last few steps to Gemini, and get back one JSON action validated by Zod. Playwright runs it.
Then I diff the page before and after and feed "expected vs observed" into the next turn. It ends with PASS, FAIL or
COULD_NOT_TEST, plus evidence and a screenshot.

### Q: Why numbered elements instead of giving the LLM HTML or screenshots?
Tokens, speed and reliability. HTML is long and noisy, and screenshots cost more and make the model guess coordinates.
Numbers map to exactly one element (`data-bh-id`), so the model can't invent a selector that doesn't exist.

### Q: How do you stop the LLM from doing something dangerous or looping forever?
The LLM can only choose from 5 actions. Code enforces same-origin navigation, blocks real-looking card numbers, and caps
steps per requirement (20, or 8 in eval) and time per scan (120 s). If the same action repeats 3 times in a row, the run stops.

### Q: What happens when the model returns bad JSON?
Zod validation fails → I resend the prompt with the validation error → max 2 retries → then a clear error. I count the
retries (`llmStats`) so I can report how often it happens.

### Q: How does the agent know whether an action worked?
Each action includes an `expectation`. After acting, code computes an objective diff (URL/text/elements/errors) with no
extra LLM call, and the model compares it with its own expectation on the next turn.

### Q: Why gemini-3.5-flash and not the newest model?
I measured it. On my free-tier key, 3.7/3.8-flash took 40–66 s per tiny call and 3.5-flash took 1–3 s. In an agent loop,
latency is multiplied by the number of steps, so a faster model that's good enough wins. Same correct verdicts, 241 s → 3.7 s.

### Q: You started with Gemini. Why switch to Groq?
I measured the real limit instead of assuming it: the 429 said 20 requests/day per model on the Gemini free tier, and one
eval run needs ~150 calls. The user chose not to enable billing, so I made the LLM layer provider-agnostic (an adapter per provider, one
`callJson` interface). Groq (1000 req/day, 8K tokens/min) comes first and Gemini stays as the last fallback. The agent code didn't change,
which showed the abstraction was right. Trade-off: different models can give different verdicts, so I log which model answered every step.

### Q: How do you handle rate limits?
Two layers. Proactive: a 60-second sliding window of tokens per provider, so a call that would exceed 85% of the TPM goes to
the next provider, or waits. Reactive: on 429, cooldown using `retry-after` and fall back. If everything is exhausted I throw a
`QuotaError`, and the eval stops and says so instead of silently skipping apps.

### Q: Why both rule-based checks and an LLM agent?
Rules are free, instant and never hallucinate, but they don't know intent. They catch a 404 image, not "× adds instead of multiplies".
The agent knows intent from the prompt but costs tokens and can be wrong. In my eval, some bugs are caught only by rules
(dead link, broken image) and some only by the agent (calculator, search case-sensitivity).

### Q: How did you make sure the eval is honest?
Ground truth is written before running. The matching rules are written into the answer-key file before the first run and never tuned.
False alarms are counted, not just catches. Before any LLM run I confirmed with scripted Playwright that every planted bug
really happens and that the other apps load with zero rule findings. Results include COULD_NOT_TEST separately.

### Q: What were your eval results and what did you learn?
v1 baseline: 8/10 planted bugs caught, 1 false alarm, 56 s per app. Both misses came from bugs in *my agent*, not the model:
a set-based text diff hid a "7" appearing on a calculator display (the button "7" already existed), and my stuck-detector
stopped the agent after three "+" clicks that were actually making progress. I found them by reading step traces, fixed them in a
general way, and kept v1 as the reported baseline. The lesson: most agent failures are in the observation/control code around the model.

### Q: Why SSE and not WebSockets? Why 202 + background job?
Scans take 20–120 s. One long HTTP request would hit proxy timeouts, so POST returns a scanId and the work runs in a queue. Updates only go
server → client, so SSE is enough: plain HTTP, built-in reconnect, no library. I keep an event buffer so late subscribers get a replay.

### Q: How do you stop abuse of a public "open any URL" service?
SSRF guard (DNS-resolve and block private IP ranges, http/https only), 5 scans per IP per hour, a global 25 scans/day cap in Mongo,
one Chromium at a time, the agent only navigates within the app's origin, and fake data only. Gap I know about: redirects to internal IPs
during browsing. The fix would be checking every request with `context.route`.

### Q: What if the reviewer opens your demo and the free server is asleep?
I planned for it. The UI pings `/api/health` and says it's waking up. "View example report" loads a saved real scan
from a static file on Vercel, and the eval numbers are bundled into the build, so the page is useful with no backend at all.

### Q: How does the UI stay consistent if the SSE connection drops?
EventSource reconnects automatically. The server keeps an event log per scan and replays it, and the client resets its state on each `open`,
so nothing is duplicated. When the `done` event arrives, the final report is fetched from the API, because the database is the source of truth.

### Q: Limitations (be honest)
- Only the top-level page: iframes, canvas apps and shadow DOM aren't fully observed.
- Visual bugs (layout, colours) are mostly invisible to a text observation. Crossed-out text is the one special case.
- The final verdict is the LLM's judgement, so it can be wrong in either direction. That's why we measure it (eval in P2).
- Max 40 elements and 1000 chars of text are sent (token budget); very large pages get cut off.
- The eval is 10 small apps I wrote myself, a friendly sample. Keyword matching can over- or under-count.
- The free-tier token/day limits cap how many scans the demo can run (hence the 25 scans/day cap).

### Q: What would you do next?
- Use the Playwright accessibility snapshot (`ariaSnapshot`) for richer structure, including shadow DOM.
- Add a cheap vision check on the final screenshot for visual requirements.
- Run requirements in parallel browser contexts once rate limits allow.

## Q: Did your fixes work? (eval v2)
"Partly. On the same 10 apps, v2 caught 9/10 instead of 8, but false alarms went from 1 to 2. Counter is fixed. Calculator is still missed, now for a different reason: the model expected '+' to change the display. Both new false alarms were wrong judgements by the model, not code bugs. I report v1 as the headline because v2 is measured on the apps I fixed against, so it's optimistic. The real lesson is run-to-run variance: next I'd run each app several times and report a range."
