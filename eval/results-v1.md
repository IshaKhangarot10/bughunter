# BugHunter eval results

Run: 2026-12-09T21:36:02.654Z · chain: `groq:openai/gpt-oss-120b → groq:qwen/qwen3.8-27b → gemini:gemini-3.5-flash` · max 6 requirements × 8 steps · 240s/scan


| Metric | Value |
|---|---|
| Planted bugs caught | **8 / 10** |
| Missed | 2 |
| False alarms (FAILs/findings not matching the planted bug) | 1 |
| Avg seconds per app | 56.1 |
| LLM calls / tokens | 158 / 115896 |
| Answered by | groq:openai/gpt-oss-120b: 77, groq:qwen/qwen3.8-27b: 79 |

| App | Planted bug | Result | Caught by | False alarms | Could not test | Verdicts | Seconds |
|---|---|---|---|---|---|---|---|
| todo | Remaining-tasks counter does not update when a task is marked complete. | ✅ caught | agent | 0 | 0 | R1:PASS R2:PASS R3:PASS R4:PASS R5:FAIL | 18 |
| login | Wrong password shows no error message (field is just cleared). | ✅ caught | agent | 0 | 0 | R1:PASS R2:PASS R3:FAIL R4:PASS R5:PASS | 60 |
| calculator | The × button adds instead of multiplying. | ❌ missed | - | 1 | 1 | R1:FAIL R2:PASS R3:COULD_NOT_TEST R4:PASS | 115 |
| cart | Remove button throws an uncaught TypeError and the item stays in the cart. | ✅ caught | rule:page_error | 0 | 2 | R1:PASS R2:PASS R3:COULD_NOT_TEST R4:PASS R5:COULD_NOT_TEST | 65 |
| signup | Password minimum length (8 characters) is not enforced. | ✅ caught | agent | 0 | 0 | R1:PASS R2:PASS R3:FAIL R4:PASS | 67 |
| gallery | The 'Sunset' image file is missing (broken image, 404). | ✅ caught | agent, rule:broken_image, rule:http_error | 0 | 0 | R1:FAIL R2:PASS R3:PASS R4:PASS R5:FAIL | 55 |
| search | Search is case-sensitive (lowercase 'tolkien' finds nothing). | ✅ caught | agent | 0 | 0 | R1:PASS R2:FAIL R3:FAIL R4:PASS R5:PASS | 18 |
| counter | Reset sets the count to undefined (shows 'Count: undefined'). | ❌ missed | - | 0 | 1 | R1:PASS R2:PASS R3:PASS R4:PASS R5:COULD_NOT_TEST | 54 |
| contact | Form posts to a missing endpoint (404), so the message is never sent and no confirmation appears. | ✅ caught | agent, rule:http_error | 0 | 1 | R1:PASS R2:FAIL R3:PASS R4:COULD_NOT_TEST | 61 |
| nav | Pricing nav link points to pricing.htm, which does not exist (dead link, 404). | ✅ caught | agent, rule:dead_link, rule:http_error | 0 | 2 | R1:PASS R2:COULD_NOT_TEST R3:COULD_NOT_TEST R4:FAIL R5:FAIL | 49 |

## False alarms (details)

- **calculator**: R1 "Digit and Decimal Input": Clicking button '7' produced no visible change in the display

## Could not test (details)

- **calculator**: R3 "Division by Zero Error": After clicking '1', '÷', '0', and '=', the display did not show '1 ÷ 0' or 'Error'; instead, the tex
- **cart**: R3 "Remove product from cart": pageerror: Cannot read properties of undefined (reading 'toLowerCase')
- **cart**: R5 "Cart updates after removal": pageerror: Cannot read properties of undefined (reading 'toLowerCase') on clicking Remove Notebook a
- **counter**: R5 "Reset Functionality": Agent repeated the same action 3 times (click/2/null) without progress.
- **contact**: R4 "Message field accepts multiline input": After clicking Send message, error text 'Sorry, your message could not be sent. Please try again lat
- **nav**: R2 "Current page highlighted": Visible text only shows 'Home About Pricing Contact' with no styling cues; interactive elements are 
- **nav**: R3 "Page heading displayed": Agent error: LLM returned invalid JSON after 2 retries: [
  {
    "code": "custom",
    "path": [],


## Scoring rules

- **written_before_first_run**: 2026-12-10
- **caught**: An app's planted bug is CAUGHT if at least one finding matches one of its signals.
- **requirement_signal**: Matches a requirement with verdict FAIL whose title+verify+evidence text contains at least one keyword from EVERY keyword group (case-insensitive substring).
- **rule_signal**: Matches a rule finding with the same rule id whose detail contains at least one of the keywords (if keywords are given).
- **false_alarm**: Any FAIL requirement or rule finding that matches none of the app's signals. COULD_NOT_TEST is reported separately and is not a false alarm.
- **never_tune**: This file must not be edited after seeing results.
