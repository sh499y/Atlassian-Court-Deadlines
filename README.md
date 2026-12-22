![Court Deadlines](docs/images/cover.png)

# Court Deadlines

**AI reads, rules decide, every deadline has a receipt.**

Court Deadlines is an [Atlassian Forge](https://developer.atlassian.com/platform/forge/) app for **Jira** with a **Rovo** agent, built for Codegeist 2026. It turns court letters into checked, assigned and escalated deadlines for law firms and legal teams.

Attach a court letter (PDF) to a Jira work item. The app reads it, computes the deadline with deterministic rules, and shows a **receipt**: the exact words from the letter, the rule with its legal basis, and every step of the calculation. A lawyer confirms with one click and the right person gets a task.

> **Supporting tool, not legal advice.** The app shows how each deadline was computed so a lawyer can check it. The lawyer always confirms the deadline and stays responsible for it.

## Install

**[Install Court Deadlines in your Jira site](https://developer.atlassian.com/console/install/59b36ed7-c746-47ac-a2ae-644c6da7e758?signature=AYABeGRGyW%2FE9MP3VO1NVYlaQFoAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBLGVfiKe%2BFPl5pYgD2An%2BnQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDAdp%2BNc0tlDPRHKV3QIBEIA76PBCNdaUFfTfahwcaifK4%2BY7ZtNBcjQvYxZfKvPHvRZuH%2FW799mv6lH5exzrjER37yDuOnZIa6adPHoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHTLf5IPpngHz64%2BCDsVVBiAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMe%2BArTHs4nXp7pW4AAgEQgDu94RUbD9MD%2FWm3rht%2Fq969eDa24rhp2MsatQ7%2F5Bh5zZ44pSWE%2F7JxmbTVaCfjcys4K1%2Fo3%2BZlIZWySgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAfxySNZQB7e0ouTspIQWZJ8AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy%2FaesQO6qAMyMx39ACARCAOyTRKCKJ5g858NwSd%2BuK60rxcYq0u%2BdQwqAfiXgDGe4FT8foFZkYhq3tyWFplEYULsrosc7yiieVG2XjAgAAAAAMAAAQAAAAAAAAAAAAAAAAAEOL6pSPG%2B5RXIeNTJEoj7T%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADI2sS1bZcbR9W%2FORKZQUTqsuZZNblnf6jVNHon57kGiMRaTvyHm5yPonDsbqn2ljBgDgGK9DEhHsTnGrNEx8osimjY%3D&product=jira)**

Choose your site and **Jira**, then accept the permissions (`read:jira-work`, `write:jira-work`, `read:jira-user`). The app makes no calls outside Atlassian. Rovo is optional and only needed for the agent.

## Try it in 5 minutes

1. **Create a space.** Spaces → Create space → Kanban, team-managed. Any name, e.g. *Law Firm*. Sub-tasks must be enabled (they are by default).
2. **Download a test letter** from [`samples/court/en/`](samples/court/en). Start with [`01_payment_order_summary.pdf`](samples/court/en/01_payment_order_summary.pdf). On GitHub, open the file and click **Download raw file**.
3. **Create a work item.** Create → Task, summary e.g. *Payment order I Nc 77/26*, and attach the PDF.
4. **Wait a few seconds and refresh.** The app adds the labels `court-letter` and `deadline-to-confirm` and a comment with the proposed deadline.
5. **Open the Court letter panel** (the app button under the work item title, or the **Apps** / **•••** menu). You will see the receipt:
   - **Source:** »SERVED 10.12.2026«, »PAYMENT ORDER IN SUMMARY…«, »within two weeks from the date of service«, with a link to the PDF;
   - **Rule:** statement of opposition, 2 weeks from service, art. 505 KPC;
   - **Calculation:** 10.12 + 2 weeks = 24.12 (Christmas Eve) → 25.12 → 26.12 → 27.12 (Sunday) → **Mon 28.12.2026**.
6. **Click Confirm.** A deadline sub-task is created with the due date, the assignee and the receipt.
7. **Open Firm deadlines** (Apps → Firm deadlines, or the tab in your space) to see every running deadline, the **Next 3 weeks** strip and escalation levels.

The full step-by-step guide for judges, including the Rovo agent, is in **[docs/TESTING.md](docs/TESTING.md)**.

## Test letters

All letters, people, courts and case numbers are **fictional**. Each PDF has a text layer (scans without text are not supported yet).

| File | Letter | Case | Served | Deadline |
|---|---|---|---|---|
| `01_payment_order_summary.pdf` | Payment order (summary proceedings) | I Nc 77/26 | 10.12.2026 | **28.12.2026** (moved past Christmas) |
| `02_payment_order_writ.pdf` | Payment order (writ proceedings) | V GNc 310/26 | 07.12.2026 | 21.12.2026 |
| `03_judgment_with_reasons.pdf` | Judgment with reasons | I C 123/26 | 08.12.2026 | 22.12.2026 |
| `04_decision_with_reasons.pdf` | Decision with reasons | II Ns 58/26 | 15.12.2026 | 22.12.2026 |
| `05_summons_remedy_defects.pdf` | Summons to remedy formal defects | I C 412/26 | 14.12.2026 | 21.12.2026 |
| `06_order_statement_of_defence.pdf` | Order to file a statement of defence | X GC 45/26 | 02.12.2026 | 23.12.2026 |
| `07_judgment_new_year.pdf` | Judgment with reasons | I C 98/26 | 18.12.2026 | **04.01.2027** (moved past New Year) |
| `08_fee_summons_no_service_date.pdf` | Summons to pay the court fee | I C 300/26 | *missing* | The app **asks** for the service date |
| `09_own_letter_I_C_555_27.pdf` | Payment order (summary proceedings) | I C 555/27 | 09.01.2027 | 25.01.2027 |

Polish versions of letters 01–08 are in [`samples/court/pl/`](samples/court/pl). Expected results for every letter are in [`samples/court/expected_answers.json`](samples/court/expected_answers.json).

**Note on dates:** the sample letters were served in December 2026. If you test later, those deadlines show as overdue, which is correct. Use letter 09, or letter 08 with a recent service date, to see a deadline in the future.

## What it does

### Filters
Every new work item is sorted into court letters, correspondence or spam, and the app says why. Try a Task without a PDF and a description like *"Our December newsletter – unsubscribe here"*.

### Reads
The app pulls the letter type, case number, court and service date out of the PDF, each with the exact quote from the letter. If the service date is missing, it asks instead of guessing.

### Computes
The deadline comes from deterministic rules in the Polish Code of Civil Procedure (art. 165 KPC, art. 110–115 of the Civil Code), including weekends and Polish public holidays, Christmas Eve included.

### Shows a receipt
Next to every deadline you see the quote from the letter, the rule with its legal basis, and every step of the calculation, marked *"Computed by rules, not by AI"*.

### Assigns
The task goes to the matter owner. If the owner is absent, it goes to their deputy, then to the least-loaded lawyer, then to the partner. The demo firm is fictional, so on your site tasks go to the lawyer who confirms, and the app says so.

### Escalates
A daily check (and a *Run escalation check now* button) counts working days and escalates first to the lawyer, then the deputy, then the partner. It sets the Jira priority by the same rules and keeps Jira Calendar and Timeline dates in sync.

### Rovo agent
The **Court Deadlines** agent has 9 actions. Ask it, for example:

- *What's due this week and who is on it?*
- *Where does the deadline in I Nc 77/26 come from?*
- *What if the payment order had been served on 15.12?*
- *Kasia is sick until Wednesday – hand over her deadlines* (preview first, then confirm)
- *I filed the statement of defence in X GC 45/26 today*

Actions that change Jira always show a preview and wait for your confirmation.

## How it is built

| Part | Where |
|---|---|
| Manifest (modules, triggers, Rovo agent, scopes) | [`app/manifest.yml`](app/manifest.yml) |
| Court letter panel, dashboards (UI Kit) | [`app/src/frontend/`](app/src/frontend) |
| Deadline calculator and Polish holidays | [`app/src/domain/calculator.js`](app/src/domain/calculator.js), [`holidays.js`](app/src/domain/holidays.js) |
| Letter recognition (quotes, case numbers, service stamps) | [`app/src/domain/recognize.js`](app/src/domain/recognize.js), [`analyze.js`](app/src/domain/analyze.js) |
| Rules per letter type with legal basis | [`app/src/domain/rules.js`](app/src/domain/rules.js) |
| Spam / correspondence filter | [`app/src/domain/filter.js`](app/src/domain/filter.js) |
| Assignment, hand-over, escalation | [`assign.js`](app/src/domain/assign.js), [`escalation.js`](app/src/domain/escalation.js) |
| Rovo actions | [`app/src/agent/index.js`](app/src/agent/index.js) |
| Jira calls, triggers | [`app/src/service.js`](app/src/service.js), [`app/src/triggers/`](app/src/triggers) |
| Demo firm (fictional people, matters, deputies) | [`app/src/config/team.js`](app/src/config/team.js) |

PDF text is read inside the Forge function with the serverless build of pdf.js ([unpdf](https://github.com/unjs/unpdf)). All data lives in Jira: issue properties, labels, comments and sub-tasks. No data leaves Atlassian.

## Run it yourself

Requirements: Node.js 22+, the [Forge CLI](https://developer.atlassian.com/platform/forge/set-up-forge/) and an Atlassian developer site.

```bash
cd app
npm install
npm test            # unit tests: calculator, all sample letters, filter, assignment, escalation

forge register      # gives the app your own app id
forge deploy
forge install       # choose your site and Jira
```

The sample letters were generated with [`samples/generate_court_letters.py`](samples/generate_court_letters.py) (Python + ReportLab), an independent implementation of the same rules, so the tests check two implementations against each other.

## Limitations

- PDFs need a text layer. Scanned letters without text are not read yet (the app asks for manual entry).
- Rules cover Polish civil procedure. Substitute service (postal notice, e-delivery) is not handled yet.
- The firm configuration (people, deputies, matters) is in code; a settings page is planned.

## License

[MIT](LICENSE)
