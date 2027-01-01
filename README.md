# PrepJK

Use Node 22.13+ and npm ci. Run npm run mvp locally. Production uses npm start with injected release variables. Render production defaults to 0.0.0.0 when RENDER_EXTERNAL_URL is present. Set HOST=0.0.0.0 explicitly for other external deployments. Inspect startup events for revision, target schema, elapsed milliseconds and last stage.

## Legacy prototype
Independent JKSSB preparation demonstration. No dependencies required; Node.js 20+.

## Run
```bash
npm test
npm run prototype
```
Open http://localhost:3000. Set PORT if needed.

## Features
One 24-question mixed mock plus four six-question sectional tests (same sample question bank); local attempt storage, countdown across reloads, navigation, clear/review, submission, scoring, topic summaries and explanations.

## Limitations
This is an unverified demonstration, not official exam content or a production app. Sample rules and questions are illustrative; questions have not received independent expert review. The browser holds the sample answer keys and deadline, so the prototype is not secure or suitable for real competitive rankings. Only the latest attempt is stored locally; new attempts replace it. No database, accounts, payments, or AI. Browser UI testing and actual user validation remain pending.
See JKSSB_PLATFORM_PLAN.md for phases and exit gates.

## Phase 1 reliability update
Attempts now include their own question and marking snapshot. A legacy save can upgrade when the matching catalogue revision is available. Keep revision 1 available during migration. Storage errors appear in the interface. Starting a new test still replaces the single saved attempt.

Run npm test for domain, recovery and simulated UI checks. The journey test uses a minimal DOM stub and cannot verify rendering or real keyboard behavior.

Before moving to Phase 2, check mobile and desktop layouts, keyboard focus and Escape in the confirmation dialog, reload midway through a flagged question, manual submission, timeout and result filters. Collect feedback from at least 10 aspirants and record issues before expanding the question bank.

## Phase 2 student preview

Run from the project directory with Node 22.13+ and npm run mvp. Open http://127.0.0.1:3100. The default database is prepjk.sqlite in the working directory. Node may warn that SQLite is experimental. Keep this preview on localhost and use test credentials. The original npm run prototype demo remains independent. Its local attempts are not imported.

Register with a test email and a unique 12–256 character password. Start a sample test, answer and flag a question, then return to My tests. Resume from history, submit and review the score. Use a separate browser profile for a second account. The server stores password hashes, expires sessions after 24 hours and records the deadline as submission time on the next access after expiry. Every edit checks the saved attempt version. Retry a failed save before leaving the page. Reloading the server copy discards unconfirmed edits.

For an isolated PostgreSQL development database, run npm install, copy .env.example to .env and set DATABASE_URL to the pooled connection string. Run npm run db:check before npm run mvp. The check only reads connection and table metadata. The server initializes missing tables on startup. Use a dedicated development branch. Startup creates missing tables and an index. It does not copy SQLite data. Never point this preview at a production database. Remove DATABASE_URL from both .env and your shell to switch back to the local SQLite file.

Verification uses npm test on Node 22.13+. The service tests use SQLite and the HTTP handler tests use simulated requests. PostgreSQL and live browser verification are outstanding. The public Phase 1 sample bank is reused, so keep these tests for practice only.

Remaining gates include mobile and desktop validation, feedback from 10 aspirants, durable offline recovery, password recovery, author/reviewer/admin permissions, content workflows, saved questions, analytics, live PostgreSQL restore drills, and production session configuration.

## Phase 2 question bank
Register two local test accounts. From the project directory, assign roles using the registered email addresses. Each role change signs out that account.

    npm run role -- writer@example.org author
    npm run role -- reader@example.org reviewer

Restart npm run mvp after upgrading and sign in again. Open Question bank on My practice. Authors create four-choice questions, edit their own drafts and send them for review. Reviewers can request changes with a note or approve. An admin can also create questions, review other people's submissions and archive drafts or approved items. Use admin or student as the last argument to assign or revoke staff access. Only assign staff roles to accounts whose ownership you have checked.

Every change appends a revision with the actor, timestamp and action. Approval does not publish questions to students. Admins can include approved questions in a mock using Manage mocks. Current bank tests use SQLite. The HTTP registration test uses a real local server with simulated form events.

## Phase 2 mock publishing

Restart the MVP server to create the mock_versions table. Sign in as an admin, open Manage mocks, choose New mock and select approved questions. Set 1–600 minutes, 1–300 questions, positive marks and a nonnegative penalty (up to two decimals each). Save the draft, preview its answers, then publish. The dashboard labels published mocks separately from the five built-in samples.

Unpublish before changing a mock. Students cannot start an unpublished mock. Existing attempts retain the original question order, deadline and scoring. Each saved version records the administrator and timestamp. Archiving an item in the bank prevents future publication with that item. Unpublish any live mocks containing it separately. If a test changes while the dashboard is open, refresh My tests before starting.

## Importing questions
Sign in as an author or admin. Open Question bank → Import CSV → Download CSV template. Keep the header order. Save as comma-separated UTF-8 text with up to 150 questions and 512 KiB per file. Use A, B, C or D in the correct column. Quote cells containing commas, quotes or line breaks and double embedded quotes.

Preview shows the original line number, options, key, explanation and source. Duplicate checking compares prompts after Unicode normalization, lowercasing and whitespace cleanup against this file and the latest bank records, including archived items. It does not detect paraphrases. Correct errors and select the file again. Import drafts rechecks the entire batch in a transaction. No partial imports. Each draft must still be submitted for review and independently approved.

## Student progress and revision
Today shows an unfinished test first, starting with the earliest deadline. Otherwise you can start up to ten due revision questions or a short topic drill based on recent mistakes. The daily quiz resets at midnight IST. Starting a timed activity starts its timer immediately.

Before submitting, check the countdown and the answered, unanswered and flagged counts. Flagged questions are included in the other counts. First unanswered and First flagged return to the matching question without submitting. The timer continues during review.

Open My progress from the dashboard or a completed result. The overview counts each submitted attempt, including expired tests. Accuracy divides correct answers by answered questions. A dash indicates no answers. Score percentages include negative marking. Topics with any incorrect answers are ordered by historical accuracy, with more mistakes first on ties. Sample topics are mapped from the original 24 sample IDs.

When a paper has difficulty labels, results group accuracy, skips and net marks by the original difficulty. Unlabelled items appear under Unrated. Filter bookmarks by subject to practise one subject at a time.

Results show elapsed time from the start to submission, including time away from the exam. The score breakdown uses the original marking scheme. Open Mistake notebook to filter outstanding mistakes by subject or Plan revision to see a suggested daily goal. The suggestion rounds up the average distinct questions answered on active days over the last seven days, capped at 300. Save target applies the change.

Revise mistakes includes one entry per question revision whose latest graded response was incorrect. Skips leave this status unchanged. Practice answers reveal explanations locally without changing marks. A correct answer in a later submitted test clears the mistake. Bookmarks are private to the signed-in student, can include skipped questions and persist independently of the mistakes list.

## Profile, password recovery and platform statistics

Open My profile to set a display name and target exam. The target appears on My practice. Email and permissions are read-only. To enable recovery before losing access, enter your current password under Account recovery and generate a code. Store the code privately outside the app. The app stores only its hash. Replacing a code invalidates the previous one.

Use Forgot password? on the sign-in screen with the registered email, saved code and new password. Successful resets and password changes revoke existing sessions and remove the recovery code. Sign in and generate a fresh code afterwards. This preview has no email delivery or self-service fallback if both password and code are lost.

Admins can open Admin dashboard to see aggregate counts of accounts, active and completed attempts, current question statuses and custom mock statuses. Expired attempts are counted as completed. Counts refresh when the screen opens or Refresh is selected.

## Interrupted practice and SQLite recovery

Keep the test open until the server confirms your saves. Pending questions include answer and review changes. Last saved shows the local time of the most recent server acknowledgement in this session. If disconnected, continue answering. The app retries on reconnection and approximately every five seconds. Drafts include answers, flags, position and any uncertain write. IndexedDB stores drafts by account and attempt on this browser profile. If unavailable, recovery is limited to the same tab or memory, as indicated on screen. Reopening requires connectivity and the same account to verify ownership. Signing out clears local drafts for that account. Submission requires connectivity and only server-confirmed changes count at the deadline.

If another session changed the attempt, select **Compare and combine** to keep unrelated server edits and review competing answers. Confirm to use this tab's answers for all listed differences, or cancel to retain the draft. **Reload server copy** discards this draft after confirmation. If the original revision is unavailable, combining is disabled.

Run `npm run test:access` for the 320 px keyboard journey. This doubles the root font size, delays one resume request and checks focus during autosave and after Escape. Physical-device text scaling and screen-reader announcements still need manual verification.

Run `npm run test:tabs` for a two-tab merge and simultaneous submission check against a temporary SQLite database. This is part of `npm run release:check`.

Run `node audit/browser.mjs --recovery` to test forced browser termination and recovery with and without competing server edits. This uses disposable profiles and a local in-memory database.

Run npm run backup from the project directory with Node 22.13+ to create a verified SQLite snapshot under backups. Protect snapshots like the original database. They contain personal data, password hashes and test content. Copy backups to separate protected storage. A backup excludes login sessions.

Run npm run restore -- "path-to-snapshot.sqlite" to produce a separate verified database. Existing files are never overwritten. Restores remove sessions and recovery codes. Users need to sign in again and generate replacement codes. After stopping the MVP, set the PowerShell environment variable $env:SQLITE_FILE to the restored absolute path and run npm run mvp. To return to the default database stop the server, run Remove-Item Env:SQLITE_FILE and restart. When DATABASE_URL is configured, the application prioritizes PostgreSQL. Unset it in both the shell and .env before opening a restored SQLite copy.

## Exams and syllabus versions
Admins can open Manage exams to create an exam, add or remove subjects, and edit one topic per line. Use the same labels as the question bank. Capitalisation and extra spaces are ignored. Each edit, archive and restore creates a new revision.

In Manage mocks choose an exam to limit the selectable questions to eligible subject and topic pairs. General practice keeps older mocks compatible. Reopen and save a draft if its syllabus changes before publishing. Published mocks retain their syllabus, including when an exam is archived. Unpublish the mock separately to stop new attempts. Students can filter Practice tests by exam and expand each linked test to see the syllabus version.

## Advanced single-answer questions
In Question bank → New question select a format, supply supporting text and preview it. Students select one of four options. For matching, chronology and statement combinations, write complete combinations as options. The app grades the selected letter using the saved key. It does not infer relationships or award partial credit. Reviewers must verify content, option combinations and the answer key.

Import CSV provides a separate 12-column template and six unverified examples. The original 10-column template still works. The new columns are format and context. Quote multiline cells. Duplicate detection compares both prompt and context.

- single uses a blank context.
- statements and correct_incorrect use 2–6 statements, one per line.
- assertion_reason uses two lines, assertion followed by reason.
- matching uses 2–6 rows with a vertical bar between columns. Enter both columns in display order.
- chronology uses 3–8 events in display order, one per line.
- passage accepts reading text up to 8,000 characters.

## Automatic mock selection

Set easy, medium or hard on question drafts before review. Existing questions and blank ratings remain unrated. The CSV importer accepts an optional final difficulty column on both standard and advanced templates. Ratings are editorial estimates.

In Manage mocks, choose a syllabus and enter exact counts per topic and difficulty. Availability counts approved records before duplicate removal. Generate selection chooses up to 300 questions, avoiding repeated prompt and context combinations. If it cannot meet the counts it reports shortages and leaves the previous selection intact. Regenerate to sample again. Use manual selection clears quota requirements and keeps the checked questions.

Coverage counts a topic once when at least one of its questions is selected. With no exam selected, coverage uses topics in the approved bank. Review the selection, save the draft and publish separately. The server checks the distribution at save and publication. Published versions keep the selected questions and their original order.

## Question reports and answer challenges

After submission, use Report question in Answer review. Choose the issue type and explain the problem. A key challenge requires an alternative answer. My reports shows the status and decision. Each account may file one report per question revision.

Reviewers and admins open Review reports. They can dismiss an issue with a reason or propose a corrected key and explanation. Approval requires a second staff member distinct from the reporter and proposer. Counts refer to the exact question revision. The estimated number of changed grades counts completed responses selecting the old or new key. It excludes skipped answers and keeps historical scores unchanged.

Approval adds a correction notice to affected results and updates practice feedback in bookmarks and revision. For a current approved bank item it also creates a new approved revision. Question bank → Revision history displays earlier versions. Manage mocks flags outdated keys. Unpublish, edit, save and republish to update a custom mock. Built-in samples stay frozen and receive review notices only. Wording reports support explanatory corrections. Replacing prompt text or choices requires a new question.

## Admin dashboard

Sign in as an administrator and select Admin in the header or Admin dashboard on My practice. Open Overview for current counts. Content quality shows subject totals, approved difficulty ratings, pending challenges and published mocks with corrected keys. Mock performance groups attempts by test ID and revision, including samples. Mean score averages individual percentages after penalties. Accuracy divides total correct answers by total answered questions. Expired tests count as completed.

Users supports email and display name search, role filtering and changing a non-admin account between student, author and reviewer. Verify the account owner's identity before granting access. Each dashboard change invalidates all current sessions for the account and records an audit entry. The dashboard shows the latest 20 changes. Administrator assignments remain available through the local role command.
## Dashboard and appearance
The MVP follows the system theme until Light or Dark is selected in the header. This setting is local to the browser. My progress offers the last ten test scores in chronological order and an accuracy view by subject. Admin dashboard → Mock performance charts up to twelve of the most attempted versions with results. Click or focus a bar to read its label and percentage. Tables and score history retain the full data.

## Scheduled practice competitions
Admins open Competitions and select a saved mock draft. The chosen revision is frozen for the event. Use fresh questions because previously used items may already be familiar to participants. Ordinary publication of the source mock is blocked until the event closes. There is currently no cancellation or rescheduling interface.

Only student accounts can enter. Entry is limited to one per account. Times are shown in device-local time. Late arrivals get only the remaining time. The server accepts edits before the common deadline. The event list checks current events every ten seconds. Refresh to discover newly scheduled events.

After closing, all entrants are ranked by net score including unanswered or timed-out entries. Ties share rank. Percentile equals 100 times the fraction of entrants at or below the score. The leaderboard uses per-attempt aliases and shows the entrant's own position. This is a practice feature without identity verification or proctoring.

## Study plan
Open Study plan from My practice or My progress. Each account starts with a daily goal of 10 distinct graded question revisions, adjustable from 1 to 300. Days follow India Standard Time and use the submission timestamp, including automatic expiry. Competition answers appear only after closing. One graded response extends a streak, regardless of target. A streak ending yesterday stays current until today ends. Seven-day comparisons count every graded response, including repeats, over today plus six prior days versus the preceding seven days.

Mastery uses the latest historical grade per distinct question revision, up to ten per topic. Fewer than five is limited evidence. At five or more, 80% is strong and 60% is developing. Lower scores indicate a need for practice. These are practice indicators, not predicted exam scores. Recommendations show up to three low-accuracy or under-sampled topics, starting with lowest accuracy. Each links to the published or sample test with the largest proportion of matching questions if available. Suggestions use existing catalogue metadata and do not require an external AI service.
## Daily practice and spaced revision
Open Daily practice from My practice or Study plan. One daily entry is available per account per IST calendar day. A session started just before midnight retains its original deadline. Each session uses up to ten questions, one minute per question and +1 / −0.25 scoring. Sessions use the normal attempt, review and offline recovery flow.

Adaptive sessions prioritise overdue mistakes, then due correct answers and unseen questions from lower-accuracy topics. Revision sessions contain only due items. A mistake schedules review the following day. A correct answer advances the interval through 1, 3, 7, 14 and 30 days. Early repeats of correct answers do not advance the schedule. Skips do not change it. The schedule uses completed scored attempts, excluding competitions until close.

New sessions use sample questions and approved current question revisions in published mocks. Duplicate prompt/context pairs, superseded keys and items reserved for upcoming or live competitions are excluded. Existing sessions retain their saved questions. This schedule is a practice heuristic and does not use an external AI service.

## MVP health and HTTP configuration

After starting the MVP, run these checks in PowerShell.

```powershell
Invoke-RestMethod http://127.0.0.1:3100/api/health
Invoke-RestMethod http://127.0.0.1:3100/api/ready
```

Health returns ok while the HTTP process can respond. Readiness returns ready when the configured database can read the attempts table, including an empty table. A query error or a wait over three seconds returns HTTP 503. Concurrent checks share the outstanding query. A permanently stalled query keeps readiness unavailable until it settles or the process restarts. Readiness does not test writes.

Leave PUBLIC_ORIGIN unset during local HTTP development. For an HTTPS test deployment behind a local reverse proxy, set PUBLIC_ORIGIN to the exact external origin such as https://practice.example.org without a trailing slash. This enables Secure session cookies and origin checks for browser writes. The proxy must terminate TLS. The MVP defaults to loopback.

Registration, login and recovery-related requests share a rolling limit of 15 per minute per socket IP in each server process. HTTP 429 includes Retry-After in seconds. Forwarded IP headers are ignored, so users behind a single proxy share the limit. Resolve client address handling and distributed limits before public deployment.


## Versioned migrations and recovery

Startup adopts the existing tables as version 1 and installs dashboard indexes as version 2. Applied versions are recorded in schema_migrations. Migrations run in one transaction and reject gaps or newer versions. Run the updated MVP once on the development database before exporting PostgreSQL data. Keep a provider snapshot before upgrading. A legacy SQLite backup can be upgraded on a separate copy with the restore command.

- Run `npm run backup` for one verified snapshot of the configured database. With DATABASE_URL this exports the MVP tables in a read-only repeatable-read transaction. It excludes sessions and recovery codes. The resulting SQLite file is an application backup and does not include PostgreSQL roles, grants, extensions or unrelated tables.
- For a 15-minute recovery point target, run `npm run backup:frequent` under supervision. It starts immediately and aims for ten minutes between starts without overlapping backups. It verifies the newest snapshot after each run and exits on failure. Budget for up to 144 full copies daily. Set retention and protected off-host storage before enabling this in production. No automatic deletion is configured.
- Independently monitor `npm run backup:check` every minute, alerting on nonzero exit or missing checks. It reads the newest timestamped snapshot in `backups` or a directory supplied after `--`. Use a dedicated directory per source and preserve original names. The UTC filename records backup start time. The check rejects missing, future, over-15-minute-old, corrupt, incompatible or credential-bearing snapshots. It does not prove remote replication.
- Run `npm run test:pg-restore` with the local PostgreSQL tools described below. It builds synthetic data, verifies a fresh backup, restores to another database in the disposable cluster, compares rows, rejects a second restore and exercises login, resume and scoring. It tests recovery separately from latency thresholds.
- Run `npm run backup:watch` for an immediate backup and another 24 hours after each successful run. Keep the process running. It exits on failure and never deletes older files. Monitor free space and supervise restarts. Protect these unencrypted files and keep a separate protected copy.
- Run `npm run restore -- backups/example.sqlite` to create a separate local SQLite database even when DATABASE_URL is set. Only use trusted files. Check the restored data on an isolated instance.
- For a PostgreSQL drill, configure RESTORE_DATABASE_URL for a separate disposable database with an empty public schema. Run `npm run restore:pg -- backups/example.sqlite`. This requires a current version snapshot. The command checks the target, creates the schema, loads batches and compares counts inside a transaction. It leaves DATABASE_URL unchanged. Remove the restore setting after the drill.
- Sign in again, verify history and bookmarks, and generate replacement recovery codes. Keep the original database until the restored copy passes verification.

## Staging deployment

1. Use Node 22.13 or newer and run npm ci --omit=dev. Set NODE_ENV=production, DATABASE_URL to an isolated staging PostgreSQL URL, and PUBLIC_ORIGIN to the exact HTTPS origin. Inject secrets at runtime. Leave HOST unset for a local proxy or use HOST=0.0.0.0 behind private container ingress. PORT defaults to 3100.
2. Take a database snapshot before startup because the server runs migrations. Start with node mvp/server.mjs. The npm run prototype script serves the earlier prototype.
3. Route traffic only after GET /api/ready returns 200. Use GET /api/health for process liveness. Test sign-in, save, resume and submission through HTTPS with a staging account.
4. Restart the process on every asset change. Production keeps public files in memory until restart. Send SIGTERM and allow 30 seconds for draining.
5. To roll back, drain traffic and restore the previous build if compatible with the migrated schema. Otherwise keep writes paused and test snapshot recovery on a separate database before switching traffic.

## Local concurrency benchmark

Run `npm run test:pg-load` with local PostgreSQL server tools installed. Set `PREPJK_PG_BIN` to the binary directory if needed (Windows defaults to PostgreSQL 17, other systems use PATH). Run as a non-root user. The script initializes a temporary password-protected loopback cluster on a free port, ignores DATABASE_URL, then stops and removes its cluster. It uses the standard five-connection pool.

Each of 100 students opens a 120-question paper, saves a complete answer set once and waits for all saves before submitting. The test checks every result for 100 correct, 20 wrong and 95 marks. One warmup precedes three measured rounds. It fails at save p95 >=500 ms or submission p95 >=2000 ms. Pool wait includes connection acquisition. Query duration includes client processing. Both are sampled on individual database calls. The loopback run excludes remote network latency, repeated autosaves and production traffic.

Run npm run test:load -- 32 12 for 32 simulated students completing 12 rounds each. The test creates an in-memory SQLite database and loopback HTTP server. Account setup and one warm-up round per student are excluded. Each round loads the dashboard, starts a sample test, saves an answer, submits and loads progress. Failures stop the benchmark. Compare repeated runs on the same idle machine. The client shares the server process, so results do not predict Neon or production capacity.

Schema version 3 adds session expiry and owner indexes at startup. Schedule the migration during low traffic because PostgreSQL index creation can block writes. Verify staging before promotion. Earlier binaries reject version 3, so prepare a compatible rollback build or recover the pre-upgrade snapshot separately before switching traffic.

## Production monitoring and account controls

NODE_ENV=production emits one JSON line per API request to stdout. Collect these lines in the hosting platform. Match the X-Request-Id response header to id in the log. Fields include UTC time, an allowlisted route group, HTTP status and elapsed ms. Status 499 denotes an unfinished response. The app omits raw paths, query strings, cookies, account identifiers and bodies. Check proxy logging separately.

Monitor /api/ready for repeated 503s, investigate spikes in 5xx and 429 responses, and track p95 latency by route excluding probes. Configure alert delivery at the host. The authentication limiter counts socket addresses per process, so students behind one reverse proxy can share the same 15-request minute budget. Validate proxy behavior with staging traffic before launch.

My profile now offers Sign out everywhere. This revokes existing sessions across devices. It does not change the password or stop exam timers.

## Student rankings

After submitting a mock or sample test, choose View leaderboard on the result screen. Reopen an earlier result from My tests or My progress to compare it with the current field. Refresh leaderboard updates the comparison. No scores are published to a public page.

Only students with a completed result for that test revision can view its board. Each student contributes their highest finalized score, including penalties. For equal personal scores the earlier start wins, then attempt ID. Competition ranks skip places after ties (1, 1, 3). Percentile is 100 times the fraction of students at or below the score, rounded to two decimals. Accuracy comparisons use the mean of individual rounded accuracies. Until five distinct students finish that version, the API shows only participation counts and the requesting student's own scores. The board shows the first 20 rows plus your own if needed. Student numbers are positions, not stable identities. Small groups can still infer scores.

Personalized practice is excluded. Competitions retain the separate post-close standings and single-entry rule. The new board uses original saved scores and does not rescore historical corrections. Timed-out attempts enter after finalization.

Schema version 4 builds the mock_scores expression index from saved attempts. Snapshot before upgrade and schedule during low traffic. Validate PostgreSQL migration timing on staging. Earlier binaries reject the newer ledger. Use a schema-compatible rollback build or recover the pre-upgrade snapshot separately.

## Private beta measurement

Students can opt in through Beta feedback, update their answers or withdraw. Admin dashboard > Private beta shows aggregate counts. This is voluntary measurement, not an invitation gate. Enrollment begins with consent and excludes prior starts. Day seven measures a new test start on the seventh India calendar day after joining. The denominator includes participants whose seventh day has ended. Withdrawal removes the live membership and answers, changing all cohort counts. Earlier backups may retain records.

A finalized timeout counts as a completion. Reported issues are the latest student selections, not measured crash rates. Unanswered feedback is separate from no issue. Purchase interest is not a sale. Validate with student interviews before launch.

Schema 5 adds beta_members. Back up before migration, check staging enrollment, withdrawal and restore. Roll back with a compatible build or separately restored snapshot.

## Invitations and support

Local development defaults to open registration. Production requires an explicit setting. Render beta requires INVITE_ONLY=true and all Razorpay credentials unset. Set INVITE_ONLY=true and restart the MVP to require a code on new accounts. Ensure an admin exists first. Existing students can still sign in. Outside Render beta, set INVITE_ONLY=false and restart to reopen registration.

Admins generate codes in Invitations. Copy immediately and share privately. Anyone holding a code can redeem it once within seven days. Revoke unused codes from the list. Registration does not enroll students in analytics.

Support threads are visible to their creator and admins. Refresh for replies. Replying reopens a resolved thread. No emails are sent. Schema 6 adds invitations and support_tickets. Backups contain messages. Validate migration and restore in staging before rollout.

## In-app notifications

Students see unread counts on My tests. Open Notifications or press Refresh for current notices. Mark a single item or all displayed items as read. No email, browser push, background scheduler or exam interruption is involved.

Admins publish to all student accounts for 1 to 30 days and can withdraw early. Competition reminders appear 24 hours before opening, become a new live notice at the start and disappear at closing. Daily prompts reset at midnight IST and clear when a daily entry exists. A support update represents the latest admin response on the student's own ticket, and disappears after the student responds.

Schema 7 adds announcements and notice_reads. Expired posts and read receipts remain stored. Test migration, backup and restore on staging before rollout. Use a compatible build or restore a pre-upgrade snapshot separately for rollback.

## Content quality and exam readiness

Open Admin dashboard > Content quality. Expand each active syllabus to see counts by topic, missing topics and unrated items. The planning score is the floor of 50 times the fraction of topics covered plus 50 times the fraction of 120 available questions, capped at 100. This is an internal planning measure. Verify subject quotas, sources and answer keys separately.

The audit groups current non-archived questions by prompt and context after Unicode normalization, case folding to lowercase and whitespace normalization. It does not infer paraphrases. If approved copies with the same option set disagree on the answer text, the group is flagged and excluded from the score. Corrected revisions are also excluded. Remaining approved copies count once per exam, credited to the first matching topic in question ID order. Search the bank using a displayed reference to inspect a copy.

Manual and generated mocks cannot contain two copies of one prompt and context. Edit affected drafts before publishing or scheduling them. A conflict elsewhere in the bank is advisory and requires editorial review. Existing publications, attempts and scores are unchanged.

## Exam courses and test series

In Manage courses, choose New series after publishing at least one mock linked to the current version of an active exam. Select 1 to 30 distinct tests from that syllabus, order them and add up to 2,000 characters of lesson notes per test. Save a draft, review it and publish to open enrollment. Published content is fixed. Copy to draft for a replacement edition. Closing enrollment retains current members. Reopening requires all original versions to remain available.

Students choose Test series to enroll or leave. Enrollment unlocks notes and progress tracking. Published tests remain independently available. A completed attempt on the exact test version counts once, including earlier attempts. The latest started finalized attempt supplies the displayed score. Active attempts can be resumed. An expired attempt may need opening for finalization. Withdrawal of a mock or syllabus change pauses new enrollments. Earlier results remain accessible.

Admins can inspect the roster and remove an enrollment. Leaving or removing a member preserves attempt history. Schema 8 adds courses and enrollments. Verify backup and restore on a staging database before rollout. Use a compatible rollback build or separately restored pre-upgrade snapshot.

## Payment sandbox

This build accepts only Razorpay test credentials. Leave all three values unset to disable checkout. Never paste secrets into chat or commit them. Use a separate staging database. Configure RAZORPAY_KEY_ID (rzp_test_ prefix), RAZORPAY_KEY_SECRET and a separate RAZORPAY_WEBHOOK_SECRET on the server. Configure the provider's test webhook for payment_link.paid, payment_link.cancelled, payment_link.expired and refund.processed at the HTTPS staging origin plus /api/billing/webhook. Preserve the raw body and signature header.

Mark a series draft premium to require an active pass for enrollment and notes. Existing series default to free. Individual mocks, results and attempt history remain available. Prices are illustrative. Exam passes cost INR 99 for one exam, premium costs INR 199 across exams. Both last 30 days from first verified capture and never renew automatically.

Choose Plans and receipts, create a test checkout, open the hosted link and use only provider test details. Return and select Check payment. Transactions supports manual reconciliation. Verify the amount, owner, reference, provider payment ID and receipt. Cancel unpaid links from the transaction list. Initiate sandbox refunds in the provider dashboard and reconcile after processing. Any refunded amount disables that pass. A failed attempt may leave a link open for retry until cancellation or expiry. No scheduled reconciliation, tax invoices or production billing are provided.

Schema 9 adds billing records including checkout links. Restrict backup access. Snapshot before migration and restore only into an isolated staging environment. Confirm duplicate callback handling, failed payment, refund, canceled checkout, pass expiry and cross-account isolation against the test provider before considering release. Test grants must never be migrated as paid production access.

## Commercial dashboard

Open Commercial dashboard as an admin to review sandbox captures, recorded refunds, discounts, pass counts and order history. Filter by account email, reference, plan, code or status. Totals are all-time INR amounts calculated in paise. Captures include subsequently refunded orders. After refunds subtracts verified refund amounts from captured payments and excludes fees and taxes. If a legacy refund amount is unknown, reconcile it using Check payment before relying on net totals.

Codes are case-insensitive and reusable across eligible checkouts. Choose 1 to 90 percent off for 1 to 365 days, for exam passes, premium or both. One code per order. Disabling a code prevents new uses and leaves existing links unchanged. Students can check the discounted price even when gateway credentials are absent.

Suspend access temporarily blocks the selected pass. Restore access works only until the original expiry. A hold does not refund a payment or block a different qualifying pass. Passes remain non-renewing. A student can purchase again after expiry. No automatic debits are configured.

Schema 10 adds coupons, discounts, pass holds and refund totals. Validate migration and backup restore in isolated staging before deployment. Keep test data separate from any future production records.

## Release automation

Use jkssb-platform as the repository root. The workflow is .github/workflows/release.yml. Keep .env, database files, credentials and backups out of version control. Run npm ci and npm run release:check on Node 22.13 or later with Edge installed, or set BROWSER_PATH to a Chromium executable. Local smoke checks use temporary SQLite and ignore DATABASE_URL. The --ci-container smoke mode writes synthetic accounts to localhost port 3100 and is reserved for disposable CI.

### Configuration

Use deploy/staging.env.example as a template outside the repository. Set a dedicated staging PostgreSQL connection and exact HTTPS origin. Keep payment credentials unset. Choose INVITE_ONLY explicitly. A new database needs an existing admin or a controlled bootstrap before invitation-only signups can work. Run npm run preflight with deployment variables supplied by the environment or a private .env. It validates syntax without connecting. For non-container hosting inject environment variables directly and use npm run start:release. The legacy npm run prototype command serves the prototype.

### Build and deploy

1. Pull requests and main pushes run the checks, build the Docker image and test it against a disposable PostgreSQL 16 service. After a restart the test verifies that the original submission is still available. A successful build produces an image tar and SHA-256 checksum.
2. Prepare a dedicated Linux staging machine with Bash, Docker, a deployment account with Docker access and a TLS reverse proxy routing to 127.0.0.1 port 3100. Keep staging isolated from production. Store the private configuration at /etc/prepjk/staging.env, readable only by the deployment account. Docker env files use unquoted KEY=value lines. Allow 35 seconds for shutdown.
3. Configure the GitHub staging environment with deployment review and main branch protection. Set secrets STAGING_SSH_KEY and STAGING_KNOWN_HOSTS using an independently verified host key. Set variables STAGING_SSH_TARGET (user@host) and STAGING_ORIGIN (HTTPS origin matching PUBLIC_ORIGIN).
4. Take a staging snapshot and confirm restore compatibility. Run PrepJK release manually on main with deploy_staging selected. CI transfers the verified image to staging and checks a candidate before replacing the service. The candidate runs migrations against the staging database while the existing container is still running. Only use this flow for backward-compatible changes. Plan a maintenance window for incompatible changes.
5. Check the workflow's read-only HTTPS smoke result. It can be repeated with SMOKE_ORIGIN set and node audit/smoke.mjs --remote. Separately verify real-device login, offline recovery, submission and restore. No production promotion or payments are enabled by this workflow.

### Recovery

A failed candidate leaves the existing service in place but migrations may already have committed. If replacement fails after cutover, pause traffic. Inspect docker ps -a and the workflow logs for the retained prepjk-staging-previous container. Verify database compatibility before restarting any older build. If compatible, stop and rename the failed replacement, rename the retained container to prepjk-staging and start it. Otherwise recover the snapshot on an isolated database and deploy the matching image against it. Check for writes since the snapshot before switching traffic. Repeat readiness, sign-in and test submission checks before reopening. Retained containers carry their original environment and should be retired after release verification.

## Reverse proxy and login limits

By default the login limiter uses the immediate socket peer. If a single controlled reverse proxy fronts the app, set TRUSTED_PROXY_IP to that peer's exact address as observed by Node and configure PUBLIC_ORIGIN. The proxy must overwrite X-Real-IP with one verified client address. Restrict access to the application port to that proxy. Never enable this option for a shared or untrusted peer. Missing, malformed and multiple addresses use the peer limit. Validate the actual path in staging. Limits remain per process.

Backup readers support consecutive schema histories through version 10. Restore older snapshots to a new target, verify row counts and compare representative submitted scores. Backups from newer builds must be restored using a compatible build. Legacy SQLite without a migration ledger is supported by the SQLite restore path.

### Read-only availability checks

Set SMOKE_ORIGIN to the exact staging HTTPS origin without a trailing slash. Run npm run --silent monitor from an external runner every minute. Each invocation checks the homepage, health and database readiness concurrently with a ten-second timeout per route. Retain the JSON output for latency, status, failure category and request IDs. Exit 1 indicates a failed probe and exit 2 indicates invalid configuration. Alert on nonzero exits and missing samples. For the hosted hourly check, see PrepJK availability below. This check does not submit answers or measure save failures.

### Staging cutover and recovery

The staging workflow passes the commit SHA to the container and checks X-PrepJK-Revision on health and readiness before the external smoke test. For a manual monitor run, set EXPECTED_REVISION to the full 40-character SHA to enforce the same check. Without it the monitor reports the revision when available.

Run bash audit/staging-test.sh on Linux for simulated Docker failures. Before real staging, take a database snapshot and confirm the previous image accepts the target schema. A candidate runs migrations against staging before traffic switches. Container recovery cannot reverse migrations.

A failed replacement triggers an attempt to restore the previous container. The workflow also requests rollback on an external check failure, restricted to its own run label. On first deployment there is no previous container to restore. Check the workflow logs and both probes after any failure, especially if SSH disconnected. A recovered deployment still fails the workflow so the rejected revision is visible.

### PrepJK availability

The GitHub Actions workflow runs at minute 17 UTC each hour, on manual dispatch and when monitor code changes. It uses read-only requests to the public beta and no service credentials. Run node audit/availability.mjs to repeat the check manually.

Each pass gives the homepage, health and readiness routes 45 seconds in parallel. The API responses must identify the same build. A slow response (10 seconds or longer) or a failed first pass followed by recovery produces a warning. After a failed first pass the runner waits 15 seconds and checks again. A second failure marks the job failed. GitHub Actions notification preferences control delivery. No separate email or SMS channel is configured.

Open the run summary for both samples, UTC times, request IDs and revisions. Compare failed readiness with successful health to isolate database trouble. Match failures to Render events and runtime logs before assigning a cause. Missing runs are unknown. Scheduled runs may be delayed or skipped. This is sparse sampling, not proof of 99.9% uptime. Track missed intervals, save errors and real traffic separately.
