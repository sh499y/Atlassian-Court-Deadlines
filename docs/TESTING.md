# Court Deadlines – testing instructions for judges

**Goal:** from an empty Jira site to the first court deadline on the dashboard in **about 15 minutes**.

Court Deadlines is a Forge app for law firms. Attach a court letter (PDF) to a Jira work item and the app:

1. recognises it as a court letter;
2. reads the letter type, case number, court and service date;
3. computes the deadline with deterministic rules (Polish Code of Civil Procedure, weekends and public holidays);
4. shows a **receipt**: the quoted words from the letter, the rule with its legal basis, and every calculation step.

After a lawyer confirms with one click, the app creates a deadline sub-task with the due date and the person responsible. Overdue and at-risk deadlines are escalated. A Rovo agent answers questions about deadlines and can hand over the deadlines of an absent lawyer.

> **Supporting tool, not legal advice.** The app shows how each deadline was computed so a lawyer can check it. The lawyer always confirms the deadline and stays responsible for it.

---

## 0. What you need

| | |
|---|---|
| Atlassian site | Jira Cloud (any plan), with permission to install apps and create a space |
| Rovo | **Optional.** Needed only for step 7 (the Court Deadlines agent). Everything else works without it |
| Test letters | The PDFs in [`samples/court/en/`](../samples/court/en) (English) or [`samples/court/pl/`](../samples/court/pl) (Polish). On GitHub, open a PDF and use **Download raw file** |
| Time | ~15 min for steps 1–6, +5 min for the agent |

The sample letters, people and case numbers are **fictional**.

---

## 1. Install the app (1 min)

1. Open the installation link: **https://developer.atlassian.com/console/install/59b36ed7-c746-47ac-a2ae-644c6da7e758?signature=AYABeGRGyW%2FE9MP3VO1NVYlaQFoAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBLGVfiKe%2BFPl5pYgD2An%2BnQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDAdp%2BNc0tlDPRHKV3QIBEIA76PBCNdaUFfTfahwcaifK4%2BY7ZtNBcjQvYxZfKvPHvRZuH%2FW799mv6lH5exzrjER37yDuOnZIa6adPHoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHTLf5IPpngHz64%2BCDsVVBiAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMe%2BArTHs4nXp7pW4AAgEQgDu94RUbD9MD%2FWm3rht%2Fq969eDa24rhp2MsatQ7%2F5Bh5zZ44pSWE%2F7JxmbTVaCfjcys4K1%2Fo3%2BZlIZWySgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAfxySNZQB7e0ouTspIQWZJ8AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy%2FaesQO6qAMyMx39ACARCAOyTRKCKJ5g858NwSd%2BuK60rxcYq0u%2BdQwqAfiXgDGe4FT8foFZkYhq3tyWFplEYULsrosc7yiieVG2XjAgAAAAAMAAAQAAAAAAAAAAAAAAAAAEOL6pSPG%2B5RXIeNTJEoj7T%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADI2sS1bZcbR9W%2FORKZQUTqsuZZNblnf6jVNHon57kGiMRaTvyHm5yPonDsbqn2ljBgDgGK9DEhHsTnGrNEx8osimjY%3D&product=jira**
2. Choose your site and **Jira**, then accept the permissions:
   - `read:jira-work`
   - `write:jira-work`
   - `read:jira-user`

   The app makes no calls outside Atlassian. Its data stays in your Jira (issue properties, labels, comments, sub-tasks).

## 2. Create a space (1 min)

1. **Spaces → Create space → Kanban**, **team-managed**. Any name, e.g. *Law Firm* (key e.g. `LAW`).
2. Nothing else to configure. The app works on any work item with a PDF attachment.

## 3. Add the first court letter (2 min)

1. In the space, click **Create**. Work type **Task**, summary e.g. *Payment order I Nc 77/26*.
2. Attach **`01_payment_order_summary.pdf`**, either while creating or afterwards.
3. Wait a few seconds and refresh. The app's trigger adds:
   - the labels `court-letter` and `deadline-to-confirm`;
   - a comment *"Court letter recognised… Proposed deadline 28.12.2026 – … Proposed: Kasia Nowak (Kasia owns matter I Nc 77/26)"*.

## 4. Open the "Court letter" panel and check the receipt (3 min)

1. Open the work item. Below the summary, click the **Court letter** app button (the app icon in the row of buttons under the title). If you don't see it, look in the **Apps** / **•••** menu of the work item.
2. The panel shows the receipt:
   - **1. Source:** the sentence from the letter with the quoted words highlighted, e.g. »SERVED 10.12.2026«, the letter type »PAYMENT ORDER IN SUMMARY…«, the period »within two weeks from the date of service«, and a link that downloads the original PDF (with the page number).
   - **2. Rule:** statement of opposition (sprzeciw) · 2 weeks from service · **art. 505 KPC** · period fixed by the code.
   - **3. Calculation:**
     `2026-12-10 (Thu) + 2 weeks = 2026-12-24 (Thu)` → Christmas Eve → Christmas Day → Second Day of Christmas → Sunday → **deadline: 2026-12-28 (Mon)**.
   - **Task goes to Kasia Nowak.** Rule 1: Kasia owns matter I Nc 77/26.
3. A green lozenge says **"Computed by rules, not by AI"**.

## 5. Confirm (1 min)

1. Click **Confirm deadline 28.12.2026**.
2. The app creates a **sub-task** with due date **28.12.2026**, label `court-deadline`, and the full receipt in its description. It also adds a confirmation comment on the letter.
3. Open the sub-task. Its **Court letter** panel shows the **Deadline receipt**, with a link back to the letter. The Jira **priority** is set from the escalation level (rules, not AI).
4. **Assignee on your site:** the fictional lawyers (Kasia, Ania, Tomek…) have no accounts on your site, so the task is assigned to **you**, the person who confirmed. The panel and the comment say this openly: *"Kasia Nowak has no Jira account on this site – assigned to …, who confirmed the deadline."* The receipt still records the person the firm's rules chose and why.

## 6. Dashboard and escalation (3 min)

1. **Apps → Firm deadlines** opens the firm-wide dashboard (global page).
2. The same view exists **per space**: in the space's navigation, click **+** (add a view / app) and choose **Firm deadlines**. It shows only that space.
3. What you see:
   - **Tiles:** Open deadlines · Due soon, not started · Escalated to partner · Letters waiting for a lawyer.
   - **Next 3 weeks:** a strip with one row per deadline. It runs from service to deadline and is coloured by escalation level; weekends and public holidays are greyed out. Click a row to open its receipt.
   - **Upcoming deadlines:** columns for working days left and the escalation level. Click a **date** to open the same receipt in a dialog.
   - **Letters waiting for a lawyer:** recognised letters that are not confirmed yet, with the proposed deadline or the open question.
4. Click **Run escalation check now**. For every open deadline whose level went up, the app posts **one** comment on the task with @mentions. The same run sets each task's Jira **priority** from its level, and fills the dates used by Jira **Calendar / Timeline**:
   - the letter gets Due date = deadline;
   - the sub-task gets Start date = service date (when the field is on the screen). The same check runs daily from a scheduled trigger, and each level is notified only once. The levels (in working days):

   | Level | When | Who is told |
   |---|---|---|
   | Due soon | ≤ 5 working days left, not started | the person |
   | At risk | ≤ 2 working days left, not started | the person and the deputy |
   | Escalate to partner | ≤ 1 working day left, not started | the person and the partner |
   | Overdue | after the deadline, not done | the person and the partner |

   On your site the mentions go to the task's real Jira assignee, i.e. you. People without an account are skipped.

> **About dates during judging:** the sample letters were served in December 2026. If you test in January 2027, their deadlines are already in the past, so the dashboard shows them as **Overdue**. That is correct. To see a deadline in the future, use letter 08 with a recent service date (step 6b) or your own letter (step 8).

### 6b. More letters (optional, 1 min each)

Create one Task per PDF, as in step 3:

| File | Case | What happens | Expected result |
|---|---|---|---|
| `06_order_statement_of_defence.pdf` | X GC 45/26 | The court sets the period in the letter (21 days) | Deadline **23.12.2026** (02.12 + 21 days), art. 205(3) KPC. Goes to **Ania**: *"Tomek owns X GC 45/26 but is on leave until 4.01; deputy Ania"* |
| `07_judgment_new_year.pdf` | I C 98/26 | Appeal, 2 weeks, ends on New Year's Day | **04.01.2027**: 01.01 New Year's Day → Saturday → Sunday → Mon 04.01. Goes to **Ania** (Tomek on leave) |
| `08_fee_summons_no_service_date.pdf` | I C 300/26 | **No service stamp** in the letter | Label `agent-review`. The panel asks: *"The letter has no service date… When was it served?"* The app never guesses. Pick a date in the date picker and click **Compute deadline**: e.g. 11.01.2027 + 7 days = **18.01.2027**. The receipt then says the service date came from a person, not from the letter |

The other sample letters (02–05) work the same way. All expected answers are in `samples/court/expected_answers.json`.

**Spam filter (optional):** create a Task **without a PDF** with a newsletter-like description, e.g. *"Our December newsletter – unsubscribe here"*. The app labels it `spam` and comments with the reasons. If you attach a court letter PDF to it later, the app re-checks it, removes the spam comment and processes it as a letter.

## 7. Rovo agent "Court Deadlines" (5 min, needs Rovo)

Shortcut: on sites with Rovo, the app shows buttons that open Rovo Chat with the agent and a ready question:
- on the dashboard (*Ask the Court Deadlines agent*): **What's due this week?**, **What's at risk right now?**, **Someone is sick – hand over their deadlines**;
- in the Court letter panel: **Ask the agent about this deadline**.

Without Rovo these buttons are hidden. You can also open **Rovo Chat** yourself and pick the agent **Court Deadlines** (browse agents or type its name). Try the conversation starters:

The agent has **9 actions**: 6 read-only and 3 that change Jira, each only after you confirm.

| Question | What the agent does |
|---|---|
| *What's on my plate today?* | `my-deadlines`: **your** open deadlines (from your Jira account), most urgent first, with working days left. On your site the confirmed tasks are assigned to you, so you see all of them |
| *What's due this week and who is on it?* | `get-deadlines`: open deadline tasks with case, action, person, status, escalation level and task key |
| *Where does the deadline in I Nc 77/26 come from?* | `explain-deadline`: the saved receipt. Quote from the letter, rule and legal basis, calculation steps, who confirmed and when, link to the original PDF |
| *What if the payment order in I Nc 77/26 had been served on 15.12?* | `what-if-deadline`: **HYPOTHETICAL – nothing was changed.** Same rule (art. 505 KPC, 2 weeks): 15.12.2026 + 2 weeks = **29.12.2026**, with the steps. Works with a letter type too (*"what if a judgment with reasons was served on 30.12?"*) |
| *Who covers for Tomek?* | `who-covers`: absence, deputy (Ania) and the matters Tomek owns. Tomek's leave in the demo firm ends on 03.01.2027, so in January he shows as available |
| *What is at risk right now?* | `list-escalations`: at-risk, escalated and overdue deadlines, most urgent first |
| *Kasia is sick until Friday – hand over her deadlines* | `hand-over-deadlines` (UPDATE): preview → confirm (below) |
| *I filed the statement of defence in X GC 45/26 today* | `mark-filed` (UPDATE): closes the deadline task (moves it to Done), comments the filing date and how many working days before the deadline it was, records it in the receipt, and escalation stops. Filing after the deadline is flagged (*"… AFTER the deadline – please check"*), which is what you will see in January for the December sample letters. Future dates are refused |
| *Is anyone overloaded? Balance the workload* | `rebalance-workload` (UPDATE): open deadlines in the next 14 days per available lawyer and the team average. If someone has far more than the others, it previews moving their **latest** deadlines to a less busy lawyer in the same practice area. Only after you confirm does it reassign them, with a comment and the receipt updated. With little data it may answer *"Nobody is overloaded"*, which is correct |

**Hand-over with confirmation:**

1. The agent first shows a **preview, with nothing changed yet**:
   - the absence window, e.g. *"22.12–23.12 sick · 24.12–27.12 days off (…) · back 28.12 · 28.12–29.12 buffer (2 working days to prepare) → hand over deadlines due by 29.12"*;
   - the tasks that move and to whom (deputy → least loaded lawyer in the practice area → partner);
   - the tasks that stay with Kasia because they fall due after she is back.
2. Answer **yes**. The agent calls the action again with `confirm=true`. Each task gets the new assignee, a comment with the reason and an @mention, and the receipt records the new person. Deadlines never change.
3. On your site Ania has no Jira account either, so the tasks stay assigned to you, with a note saying so. Check the comment on the task and the **Person** column on the dashboard: it shows *"Ania Wiśniewska (your name)"*.

All three UPDATE actions work the same way: preview or one clear request → you confirm → the server recomputes and applies → comment on the task + receipt updated. The agent only reports dates returned by the actions. It never computes a deadline itself.

## 8. Your own letter (3 min): not a hard-coded demo path

Make a PDF **with a text layer**. Any word processor's "Export as PDF" works; a scan does not. Use your own case number and service date, for example:

```
District Court in Exampleton
1st Civil Division
Case no. I C 555/27
PAYMENT ORDER IN SUMMARY PROCEEDINGS
The defendant may file a statement of opposition within two weeks from the date of service.
SERVED 09.01.2027
```

Expected: payment order, case **I C 555/27**, served 09.01.2027 (Sat) + 2 weeks = 23.01.2027 (Sat) → Saturday → Sunday → **deadline 25.01.2027 (Mon)**, art. 505 KPC. The case is not in the firm's register, so the task goes to the least loaded civil lawyer, with the reason given.

Things to try:

- **Change the date** after `SERVED` and the deadline moves with it, including holiday shifts. Try a date whose deadline lands on a public holiday.
- **Other titles:**
  - JUDGMENT … WITH WRITTEN REASONS / DEFAULT JUDGMENT / DECISION WITH WRITTEN REASONS: statutory periods.
  - SUMMONS TO REMEDY FORMAL DEFECTS / ORDER TO FILE A STATEMENT OF DEFENCE: the period is read from the letter.
- **Polish works too:**
  - `Sąd Rejonowy w …`, `Sygn. akt …`, `NAKAZ ZAPŁATY W POSTĘPOWANIU UPOMINAWCZYM`;
  - `w terminie dwóch tygodni od dnia doręczenia`, `DORĘCZONO dd.mm.rrrr`.

---

## Expected results at a glance

| Step | Check |
|---|---|
| 3 | Labels `court-letter` + `deadline-to-confirm`, comment with the proposed deadline 28.12.2026 |
| 4 | Receipt: quote »SERVED 10.12.2026«, art. 505 KPC, shifts over 24–27.12 → 28.12.2026 |
| 5 | Sub-task due 28.12.2026, assigned to you, with the reason and the fallback note |
| 6 | Task on the dashboard with its escalation level; date click → receipt; escalation comment with @mention |
| 6b | 06 → 23.12.2026 (Ania), 07 → 04.01.2027 (Ania), 08 → question, then a deadline from the date you enter |
| 7 | Agent answers from receipts; what-if says *hypothetical* and changes nothing; hand-over and rebalance show a preview and change tasks only after you confirm; mark-filed closes the task with a dated comment |
| 8 | Your own letter gets its own correct deadline |

## Troubleshooting

- **No comment after attaching the PDF:** wait 10–20 s and refresh. The trigger runs on create and on a new attachment. The **Court letter** panel always reads the PDF on demand, even without the trigger.
- **Confirm fails with a sub-task error:** make sure the space has the **Subtask** work type (Space settings → Work types).
- **"No text layer":** the PDF is a scan. Use a PDF with selectable text (see Known limitations).
- **Agent not visible:** Rovo is not enabled on the site. Steps 1–6 and 8 do not need it.

## Known limitations

- **PDFs with a text layer only.** Scanned letters have no text and are not OCR'd. The panel says so and asks for the details instead of guessing.
- **The firm is configured in code.** People, deputies, absences, matters, practice areas and trusted senders live in `src/config/team.js`, a fictional demo firm. There is no settings page yet. To use real people, map them to Jira users in `jira_user`.
- **On any other site, tasks go to the confirming lawyer.** When the chosen person has no Jira account, the task is assigned to whoever confirmed, and the app says so. Escalation mentions reach the real Jira assignee.
- **Polish civil procedure only.** Counting follows art. 165 KPC and art. 110–115 of the Civil Code, with Polish public holidays (Christmas Eve is a day off since 2025). Eight letter types are supported:
  - statutory periods: payment orders (art. 505 and art. 493 KPC), default judgment (art. 344), judgment with reasons (art. 369), decision with reasons (art. 394);
  - court-set periods read from the letter: summons to remedy defects and summons to pay the fee (art. 130), order to file a statement of defence (art. 205(3)).

  Letters of other types are recognised as letters but get a question, not a deadline.
- **No substitute-service rules yet:** postal notice (awizo) and e-Delivery "deemed served after 14 days" are not computed. The lawyer enters the service date by hand.
- **"Today" is the firm's local day** (Europe/Warsaw). Escalation levels count working days from it.
- **One deadline per letter work item.**
- **Hand-over changes only who is responsible.** The ad-hoc absence is not saved, so new letters in the sick lawyer's matters still follow the regular rules. For the same reason, **rebalance-workload** right after a hand-over may propose moving work back to the person who is sick. Run rebalance before a hand-over, or check its preview.

---

*Supporting tool, not legal advice. Every deadline must be checked and confirmed by a lawyer; the receipt is there to make that check fast.*
