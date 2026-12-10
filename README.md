# 🐞 BugHunter

**Did the AI actually build what you asked for?**

Give BugHunter an app URL and the prompt the app was built from. It will:

- turn the prompt into 4–6 testable requirements;
- let an AI agent drive a real browser (Playwright) to test each requirement, with a verdict of **PASS / FAIL / COULD_NOT_TEST** plus a screenshot and evidence;
- run rule checks that don't use AI: console and page errors, HTTP responses of 400 or higher, broken images, `undefined`/`NaN`/`[object Object]` on screen, and dead links;
- turn every failure into a bug card with severity, steps to reproduce, and a fix prompt you can paste back into your AI builder.

You can watch the agent's steps stream in live.

![BugHunter home page](assets/screenshots/1-home.png)

**A finished scan of the gallery test app.** The rule checks caught the missing image and its 404 response. Each finding comes with a severity, steps to reproduce and a fix prompt.

![Scan result with bugs found](assets/screenshots/2-scan-bugs-found.png)

<details>
<summary>More screenshots: eval card, requirements checklist, agent timeline</summary>

**Eval card (v1 blind numbers) and the requirements checklist with evidence**

![Eval card and checklist](assets/screenshots/3-eval-and-checklist.png)

**Per-app eval results and why v1 missed two bugs**

![Eval details](assets/screenshots/4-eval-details.png)

**Agent timeline.** Every step shows the action, what changed on the page, a screenshot, and which model answered.

![Agent timeline](assets/screenshots/5-agent-timeline.png)
![Timeline steps](assets/screenshots/6-timeline-steps.png)
![Timeline with model fallback](assets/screenshots/7-timeline-models.png)

</details>

**Live demo:** https://bughunter-seven.vercel.app · **Problem statement & write-up:** [Google Doc](https://docs.google.com/document/d/1b6HYzJn-CCuo_COcElZBP24obzy224yDlF3A3ab5p20/edit?usp=sharing) · **Build transcript:** [Google Doc](https://docs.google.com/document/d/1ZFP0Yh1ZY8glUoMbnQKrULdB4nOCpGARsc5Fb7uY8xs/edit?usp=sharing)

> If the backend is asleep (free hosting), give it up to 60 s to wake up. You can also click **View example report** to see a finished scan right away.

## Stack

Node + Express 5 · Playwright · Zod · MongoDB Atlas (Mongoose) · React + Vite + Tailwind · Server-Sent Events.

The LLM is Groq `openai/gpt-oss-120b`, which falls back to `qwen/qwen3.8-27b` and then to Gemini 3.5 Flash. It started on Gemini only, but Gemini's free tier allows just 20 requests per day per model, so it moved to Groq with a fallback chain.

The backend is a Docker image on Render (official Playwright image, v1.65.2). The frontend is on Vercel.

## Run it locally (Windows)

You need **Node 20+**, a **Groq API key** (free, console.groq.com) and a **MongoDB Atlas connection string** (free tier).

```bat
git clone https://github.com/IshaKhangarot10/bughunter.git
cd bughunter

:: 1. Backend (npm install also downloads Chromium for Playwright)
cd backend
npm install
copy .env.example .env
:: open backend\.env in an editor and fill in GROQ_API_KEY and MONGODB_URI
npm run dev
:: → "MongoDB connected" and "BugHunter API on http://localhost:4000"
```

Then open a **second** terminal for the frontend:

```bat
cd bughunter\frontend
npm install
copy .env.example .env
npm run dev
:: → open http://localhost:5173
```

On the page, pick one of the sample apps (for example **todo**) and click **Hunt for bugs**.

Other commands:

| Command (from the repo root) | What it does |
|---|---|
| `npm run agent -- todo "Completing a task lowers the remaining count"` | Tests one requirement against one app from the terminal, without the UI |
| `npm run eval` | Runs the 10-app eval and writes `eval/results.md` (needs your Groq key; takes about 10 minutes) |
| `npm run eval -- --only=todo,login` | Runs the eval on selected apps only |

If you see `Port 4000 is already in use`, close the other terminal running the server, or set `PORT=4001` in `backend\.env`. If you change the port, also change `VITE_API_URL` in `frontend\.env` to match.

## Results

The test set is 10 small apps in `backend/test-apps/`, each with **one planted bug**. The bugs and the scoring rules were written in `eval/answer-key.json` before the first run, and that file has not been edited since.

### v1: blind run (headline number)

| Metric | Value |
|---|---|
| Planted bugs caught | **8 / 10** |
| Missed | 2 (calculator, counter) |
| False alarms | 1 |
| Average time per app | 56.1 s |
| LLM calls / tokens (all 10 apps) | 158 / 115,896 |

Full table: [eval/results-v1.md](eval/results-v1.md).

Both misses were caused by bugs in the agent code, not by the model:

- **Calculator.** The before/after text comparison used sets of lines, so a "7" appearing on the display looked like no change, because a "7" button already existed on the page. This also caused the one false alarm.
- **Counter.** The stuck detector stopped the agent after three "+" clicks that were in fact making progress, so it never pressed Reset.

Both bugs are now fixed.

### v2: after fixes, same 10 apps, so optimistic

*These are the same 10 apps the fixes were made against, so this number is optimistic. v1 above stays the headline.*

| Metric | v1 (blind) | v2 (after fixes) |
|---|---|---|
| Planted bugs caught | 8 / 10 | 9 / 10 |
| Missed | 2 | 1 (calculator) |
| False alarms | 1 | 2 |
| Average time per app | 56.1 s | 49.2 s |
| LLM calls / tokens | 158 / 115,896 | 158 / 111,677 |

Full table: [eval/results-v2.md](eval/results-v2.md).

- **Counter is now caught**, both by the agent and by the `undefined` rule.
- **Calculator is still missed.** The agent expected the display to change when "+" is pressed. It saw no change and marked the arithmetic requirement COULD_NOT_TEST, so the × bug was never checked.
- **There are two new false alarms, and both are wrong agent judgements.**
  - **todo:** the agent claimed that adding a task does not update the counter, but the app code does update it.
  - **nav:** the agent expected the current-page link to be highlighted, but the prompt doesn't clearly ask for that.

The fixes worked for what they targeted, but the agent's judgement varies from run to run, and false alarms went up by one.

## Limits

- The eval is **10 apps that I wrote, each with one bug**, so treat the score as a signal, not a benchmark.
- **COULD_NOT_TEST** came up 7 times in v1 and 5 times in v2: pages crashed on an action, the agent got stuck, or a model returned invalid output after retries.
- The agent sees at most 40 elements and about 1,000 characters of text per step. That rules out long pages, canvas apps, drag-and-drop, file uploads, multi-tab flows and anything behind a login.
- It reads text, not pixels, so layout and colour bugs are missed (broken images are still caught).
- Scans are paced to stay inside Groq's free-tier limits, so a scan takes about a minute.
- The demo is capped at **5 scans per IP per hour** and **25 per day** in total. Only http/https URLs are allowed, and private or local addresses are blocked.
- The LLM can give slightly different verdicts on different runs, even at temperature 0.

## Links

- Live demo: https://bughunter-seven.vercel.app
- GitHub: https://github.com/IshaKhangarot10/bughunter
- Problem statement & write-up: https://docs.google.com/document/d/1b6HYzJn-CCuo_COcElZBP24obzy224yDlF3A3ab5p20/edit?usp=sharing
- Build transcript: https://docs.google.com/document/d/1ZFP0Yh1ZY8glUoMbnQKrULdB4nOCpGARsc5Fb7uY8xs/edit?usp=sharing
