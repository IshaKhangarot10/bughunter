# BugHunter

**Did the AI actually build what you asked for?** You give BugHunter an app URL and the prompt the app was built from. It checks the app against that prompt and reports what's missing or broken.

## The problem

AI app builders turn a prompt into a working-looking app in minutes. "Working-looking" is the catch. The page loads and the buttons exist, but a counter doesn't update, a wrong password shows no error, or a link goes nowhere. To find these bugs, someone has to read the prompt, work out what it promised, and click through the app by hand. That is slow, and it gets skipped. Both the person who asked for the app and the builder want a quick, honest answer to one question: does this app do what I asked?

## My solution

BugHunter takes two inputs, the app URL and the original prompt, and does four things:

1. It turns the prompt into **4–6 testable requirements**.
2. An **AI agent drives a real browser** (Playwright) to test each requirement. It marks each one **PASS**, **FAIL** or **COULD_NOT_TEST**, with a screenshot and a one-line piece of evidence.
3. **Rule checks** that don't use AI look for common breakage: console errors, uncaught JavaScript errors, failed HTTP requests (status 400 or higher), broken images, "undefined", "NaN" or "[object Object]" on screen, and dead links.
4. Each failure becomes a **bug card** with a severity, steps to reproduce, and a ready-to-paste **fix prompt** for the AI builder.

You watch the agent work live, step by step, in the browser.

## How it works

```
 App URL + original prompt
            │
            ▼
 ┌──────────────────────┐
 │ 1. Extract           │  LLM → 4–6 requirements (JSON, validated with Zod)
 └──────────┬───────────┘
            ▼
 ┌──────────────────────┐
 │ 2. Rule checks       │  console / page errors, HTTP ≥400,
 │    (no AI)           │  broken images, undefined/NaN, dead links
 └──────────┬───────────┘
            ▼
 ┌──────────────────────┐   for each requirement, in a fresh browser:
 │ 3. Agent loop        │   observe page → LLM picks ONE action
 │    (Playwright)      │   (click / type / select / navigate / done)
 │                      │   → act → compare before/after → repeat
 └──────────┬───────────┘   → PASS / FAIL / COULD_NOT_TEST + screenshot
            ▼
 ┌──────────────────────┐
 │ 4. Report            │  bug cards: severity, steps, fix prompt
 └──────────┬───────────┘
            ▼
  Saved to MongoDB, streamed live to the React UI (Server-Sent Events)
```

On each step, the agent sees a numbered list of the page's interactive elements (at most 40) and a short excerpt of the visible text. It answers with a single action in JSON. Every LLM reply is checked against a Zod schema. If a reply is invalid, the agent asks again, and the retry goes to a different model.

## Tech stack and why

| Part | Choice | Why |
|---|---|---|
| Browser agent | **Playwright** (Chromium) | Reliable real-browser automation. It also captures console errors, page errors and network responses, which the rule checks need. |
| LLM | **Groq** (`openai/gpt-oss-120b`, falling back to `qwen/qwen3.8-27b`), then **Gemini 3.5 Flash** | See below. |
| Validation | **Zod** | LLM output is untrusted. Every reply is checked, and invalid replies are retried. |
| Backend | **Node + Express 5** | Same language end to end. One scan runs at a time from a simple queue. |
| Live updates | **Server-Sent Events** | Updates only flow from server to browser, so SSE is simpler than WebSockets. Past events are replayed if the page reconnects. |
| Database | **MongoDB Atlas + Mongoose** | A scan report is one nested document, which fits Mongo well. The free tier is enough. |
| Frontend | **React + Vite + Tailwind** | The stack I know best, so I could move fast. |
| Hosting | **Render** (Docker on the official Playwright image), **Vercel** | The Playwright image comes with the browser and its system libraries already installed, and the free tiers on both are enough. |

**Why Groq instead of Gemini.** I started on Gemini. Its free tier turned out to allow only **20 requests per day per model**, and one scan needs 15–30 LLM calls, so I used up the quota during development. I didn't want to enable billing, so I switched to Groq's free tier (about 1,000 requests per day and 8,000 tokens per minute) and made the LLM layer provider-agnostic. One `callJson(schema)` function works through a fallback chain: if a provider is rate-limited (HTTP 429), the call moves to the next one. Calls are paced to stay under 85% of the per-minute token limit. To fit that budget, each prompt is kept under about 1,500 tokens.

**Abuse limits on the live demo:**
- At most 5 scans per IP per hour and 25 scans per day in total.
- Only http/https URLs are accepted, and private or local addresses are blocked.
- The agent refuses to type real-looking card numbers.
- Only a hash of each IP address is stored.

## Results (eval v1, blind)

I built 10 small test apps, each with **exactly one planted bug**. Before the first run, I wrote down each bug and how a correct catch would be recognized, in `eval/answer-key.json`. I have not edited that file since.

| Metric | Value |
|---|---|
| Planted bugs caught | **8 / 10** |
| Missed | 2 (calculator, counter) |
| False alarms | 1 |
| Average time per app | 56.1 s |
| LLM calls / tokens (all 10 apps) | 158 / 115,896 |

| App | Planted bug | Result | Caught by |
|---|---|---|---|
| todo | Counter doesn't update when a task is completed | ✅ | agent |
| login | Wrong password shows no error | ✅ | agent |
| calculator | × adds instead of multiplying | ❌ | – |
| cart | Remove throws a TypeError | ✅ | rule: page error |
| signup | 8-character password minimum not enforced | ✅ | agent |
| gallery | One image file missing | ✅ | agent + rules |
| search | Search is case-sensitive | ✅ | agent |
| counter | Reset shows "Count: undefined" | ❌ | – |
| contact | Form posts to a missing endpoint (404) | ✅ | agent + rule |
| nav | Pricing link is dead | ✅ | agent + rules |

**Why the two misses happened.** Both were bugs in my agent code, not mistakes by the model.
- **Calculator:** my before/after text comparison used sets of lines. When a "7" appeared on the display, the comparison didn't see it, because a "7" button label already existed on the page. The agent thought nothing happened, and the same bug caused the one false alarm.
- **Counter:** my "stuck" detector stopped the agent after three identical "+" clicks, even though each click was changing the page. The agent never reached the Reset button.

I fixed both after v1: the comparison now counts repeated lines, and the stuck detector only fires when nothing changes. I then reran the eval as **v2, labelled "after fixes, same 10 apps, so optimistic"**. v1 stays the headline number.

| | v1 (blind) | v2 (after fixes) |
|---|---|---|
| Caught | 8 / 10 | 9 / 10 |
| False alarms | 1 | 2 |
| Average time per app | 56.1 s | 49.2 s |

In v2, the counter bug is caught. The calculator bug is still missed: the agent expected the display to change when "+" is pressed, so it gave up on the arithmetic requirement and never checked ×. The two new false alarms were both wrong agent judgements:
- On todo, the agent said the counter didn't update when a task was added, but it does.
- On nav, the agent expected a current-page highlight that the prompt didn't clearly ask for.

## What didn't work (honest limits)

- **Small test set.** 10 apps, each with one bug, all written by me. 8/10 is a signal, not a benchmark.
- **COULD_NOT_TEST is common.** It came up 7 times in v1 and 5 times in v2: some actions crashed the page, the agent got stuck, or the model returned invalid output after retries. In these cases BugHunter says so honestly instead of guessing, but it is still a gap.
- **Simple pages only.** The agent sees at most 40 elements and about 1,000 characters of text per step. Long pages, canvas apps, drag-and-drop, file uploads, multiple tabs and anything that needs a login it doesn't have are out of reach.
- **Some visual bugs are invisible to it.** It reads text and element names, not pixels. Layout or colour bugs are missed, except broken images.
- **Free-tier limits.** Throttling to stay under 8,000 tokens per minute makes scans take about a minute. The demo is also capped at 25 scans per day.
- **Free hosting.** The Render backend sleeps when idle, so the first scan can wait about 60 s while it wakes up.
- **The LLM is not deterministic,** even at temperature 0, so the same app can get slightly different verdicts on different runs.

## What I'd build next

1. A larger, independent test set: real apps generated by AI builders, with bugs labelled by someone other than me.
2. Use screenshots as model input (a vision model), to catch layout and visual bugs.
3. Logins and multi-page flows: let the user give test credentials and a start path.
4. Run requirements in parallel on paid limits, to cut scan time from about a minute to about 15 s.
5. A "re-check after fix" button: paste the fix prompt into the builder, then rerun only the failed requirements.
6. Track the false-alarm rate over many runs and show a confidence level with each verdict.

## Links

- Live demo: https://bughunter-seven.vercel.app
- GitHub: https://github.com/IshaKhangarot10/bughunter
- Build transcript: `<TRANSCRIPT_URL>`
