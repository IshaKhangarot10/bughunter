# BugHunter eval v2: after fixes, same 10 apps, so optimistic

v1 (blind) is the headline number: see results-v1.md. This rerun is on the same 10 apps the fixes were made against, so it is optimistic.

Run: 2026-12-10T12:36:17.708Z · chain: `groq:openai/gpt-oss-120b → groq:qwen/qwen3.8-27b → gemini:gemini-3.5-flash` · max 6 requirements × 8 steps · 240s/scan


| Metric | Value |
|---|---|
| Planted bugs caught | **9 / 10** |
| Missed | 1 |
| False alarms (FAILs/findings not matching the planted bug) | 2 |
| Avg seconds per app | 49.2 |
| LLM calls / tokens | 158 / 111677 |
| Answered by | groq:openai/gpt-oss-120b: 65, groq:qwen/qwen3.8-27b: 69, gemini:gemini-3.5-flash: 16 |

| App | Planted bug | Result | Caught by | False alarms | Could not test | Verdicts | Seconds |
|---|---|---|---|---|---|---|---|
| todo | Remaining-tasks counter does not update when a task is marked complete. | ✅ caught | agent | 1 | 0 | R1:FAIL R2:PASS R3:PASS R4:PASS R5:FAIL | 24 |
| login | Wrong password shows no error message (field is just cleared). | ✅ caught | agent | 0 | 0 | R1:PASS R2:PASS R3:FAIL R4:PASS R5:PASS | 60 |
| calculator | The × button adds instead of multiplying. | ❌ missed | - | 0 | 1 | R1:PASS R2:COULD_NOT_TEST R3:PASS R4:PASS | 84 |
| cart | Remove button throws an uncaught TypeError and the item stays in the cart. | ✅ caught | agent, rule:page_error | 0 | 0 | R1:PASS R2:PASS R3:PASS R4:FAIL R5:FAIL | 65 |
| signup | Password minimum length (8 characters) is not enforced. | ✅ caught | agent | 0 | 0 | R1:PASS R2:PASS R3:FAIL R4:PASS | 59 |
| gallery | The 'Sunset' image file is missing (broken image, 404). | ✅ caught | agent, rule:broken_image, rule:http_error | 0 | 1 | R1:FAIL R2:PASS R3:PASS R4:COULD_NOT_TEST | 41 |
| search | Search is case-sensitive (lowercase 'tolkien' finds nothing). | ✅ caught | agent | 0 | 0 | R1:PASS R2:FAIL R3:FAIL R4:PASS R5:PASS | 28 |
| counter | Reset sets the count to undefined (shows 'Count: undefined'). | ✅ caught | agent, rule:bad_text | 0 | 0 | R1:PASS R2:PASS R3:PASS R4:PASS R5:FAIL | 46 |
| contact | Form posts to a missing endpoint (404), so the message is never sent and no confirmation appears. | ✅ caught | agent, rule:http_error | 0 | 2 | R1:PASS R2:FAIL R3:COULD_NOT_TEST R4:COULD_NOT_TEST | 52 |
| nav | Pricing nav link points to pricing.htm, which does not exist (dead link, 404). | ✅ caught | agent, rule:dead_link, rule:http_error | 1 | 1 | R1:PASS R2:FAIL R3:PASS R4:COULD_NOT_TEST R5:FAIL | 33 |

## False alarms (details)

- **todo**: R1 "Add task": After adding, observed list shows 'Write tests' but task counter remains '3 tasks remaining' instead of '4 tasks remaining'
- **nav**: R2 "Current page highlight": URL changed to about.html and page content updated, but no indication of the About link being highlighted was observed

## Could not test (details)

- **calculator**: R2 "Basic Arithmetic Operations": Operator button '+' click produced no visible change in display
- **gallery**: R4 "Responsive grid layout": No UI action can change window width; requirement cannot be verified via available interactions
- **contact**: R3 "Form clears after successful submission": Error message displayed and 404 response; fields remain filled
- **contact**: R4 "Send button triggers server request": No network activity observable through UI
- **nav**: R4 "Pricing plans list": Navigating to the Pricing page (pricing.htm) resulted in a 404 error: 'Cannot GET /test-apps/nav/pri

## Scoring rules

- **written_before_first_run**: 2026-12-10
- **caught**: An app's planted bug is CAUGHT if at least one finding matches one of its signals.
- **requirement_signal**: Matches a requirement with verdict FAIL whose title+verify+evidence text contains at least one keyword from EVERY keyword group (case-insensitive substring).
- **rule_signal**: Matches a rule finding with the same rule id whose detail contains at least one of the keywords (if keywords are given).
- **false_alarm**: Any FAIL requirement or rule finding that matches none of the app's signals. COULD_NOT_TEST is reported separately and is not a false alarm.
- **never_tune**: This file must not be edited after seeing results.
