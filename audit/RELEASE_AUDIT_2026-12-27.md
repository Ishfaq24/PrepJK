# PrepJK release audit · 27 December 2026

**Decision — continue local evaluation. Hold public beta and payments.** The core student and editorial journeys have good automated coverage. The first missing evidence is a real-device exam run and feedback from ten aspirants. Run that work alongside data and content preparation.

## Evidence and limits

Reviewed the two local applications, MVP modules, tests, README and the phase gates in JKSSB_PLATFORM_PLAN.md. The plan's execution-status paragraph still describes the prototype. This report distinguishes later implementation from release evidence.

- Node 22.13.1 on Windows. All 76 tests across 17 test files passed with zero skips. Reproduce with node --test tests/*.test.mjs from the project directory. Coverage includes SQLite, service tests, local HTTP and simulated UI events. No live browser journey, live PostgreSQL, external security assessment or multi-user load test was completed here.
- The default local SQLite file was inspected read-only. It contained 2 accounts, 2 attempts, and zero custom question, mock or exam versions. These counts do not describe any other environment. The demo bank provides 24 questions reused across five tests.
- Two practice tables were absent from that file. A synthetic database missing practice_goals and daily_entries reopened with both created and its existing account retained. Restart the current MVP before testing those features. This narrow upgrade exercise does not establish general migration safety.
- No application data, roles or product code changed during the audit.

## Gate review

| Phase | Evidence | Decision and missing evidence |
| --- | --- | --- |
| 1 · Prototype | Scoring, expiry, recovery and simulated practice journey tested | Open. Verify mobile and desktop, keyboard navigation and ten aspirant sessions. |
| 2 · Persistent MVP | Accounts, roles, sessions, snapshots, idempotent submission, drafts, CSV, reporting, SQLite recovery | Open. PostgreSQL driver absent from package dependencies, no database URL configured, no verified production migration or recovery drill. |
| 3 · Content | Approval workflow, versioned syllabi, difficulty and topic quotas, corrections, advanced single-choice formats | Open. Establish one verified exam specification, rights register, independent review, 500 approved items, three full mocks and sectional tests. Numerical response, image questions, format quotas, semantic duplication and stale-fact review remain gaps. |
| 4 · Private beta | Per-account activity exists | No cohort evidence. Define consent, retention measurement, support, incident response and purchase-intent interviews before recruitment. |
| 5 · Commercial | Timed competitions and rankings exist | No entitlement, payment reconciliation, refund flow or economic validation. Defer payments. |
| 6 · Intelligent preparation | Rule-based recommendations and revision scheduling | No holdout learning evaluation. Tutor and video integration remain future work. |
| 7 · Expansion | Multiple exams supported | Tenant isolation, institute controls and scale targets remain unverified. Defer expansion. |

## Priorities and acceptance checks

### Before inviting external users

1. **Validate the exam experience.** Run the current MVP on a phone and desktop in both themes. Register, launch a timed test, flag, clear, navigate, disconnect, reconnect, reload, submit and inspect the result. Repeat with a second tab and expiry. Confirm focus, keyboard operation, no horizontal clipping, no silent answer loss and stable scores. Record device, build, outcome and defects for each run. Offline drafts are tab-scoped. Closing a tab or missing the deadline can lose pending changes.
2. **Prepare deployment and recovery.** mvp/server.mjs binds to loopback, compares origins to HTTP and issues an HttpOnly SameSite cookie without Secure. mvp/service.mjs uses a process-local IP counter. Keep local mode separate. Configure an explicit HTTPS origin, secure cookies, proxy-aware shared throttling, verified onboarding and a documented recovery route for lost codes. Verify session invalidation across instances and check that secrets and personal responses stay out of logs. The prototype server serves answer keys and must stay separate.
3. **Protect assessment integrity.** In mvp/competitions.mjs the source draft is frozen, but previously published questions can be reused. mvp/practice.mjs excludes reserved prompts from generated practice, while ordinary mock publication checks the source mock ID. Require a question overlap review before any consequential competition. Test two different mock IDs containing the same question. Confirm schedule and publication cannot race into an inconsistent state. Define cancellation, disputed ranking and notification rules. Keep leaderboards for practice until this is resolved.
4. **Control published corrections.** The report and bank workflow preserves history. Approved fixes do not replace live answer keys. Assign an owner to unpublish affected tests, refresh drafts and republish. Verify old attempts retain original grades and notices, new attempts use approved keys, and the outdated-mock count returns to zero. Exclude unreviewed sample material from launch.
5. **Rehearse database changes.** Pin the PostgreSQL driver and tested Node runtime. package.json permits Node 20, while local MVP persistence imports node:sqlite. Add versioned migrations and run ownership, concurrent submission, import rollback, reporting, daily entry and competition tests on a disposable PostgreSQL database. Restore a protected backup into isolation. Compare revision counts, results, bookmarks, reports, competitions and goals and exercise rollback. SQLite snapshot checks currently verify only a subset of tables. Keep the original database untouched until verification passes.

### Before scaling

- Replace the dashboard's one-query-per-attempt loop in mvp/service.mjs with bounded summary reads. Preserve server expiry, offline recovery and competition embargoes. Suggested acceptance criterion is a constant read count per page as completed history grows from 100 to 500.
- Progress and practice read entire attempt histories. Admin statistics and report impact calculations scan platform-wide attempts. Store queryable summary fields, paginate history, and measure under simultaneous submissions. Keep frozen snapshots for review. Define latency targets before load testing.
- Recovery and role changes have different operational paths. Include console role assignments in audit coverage. Test staff reassignment and least privilege. Decide account retention, deletion and backup access policies before collecting beta data.

## Repeatable performance baseline

Run node audit/baseline.mjs. It uses a temporary SQLite file, a synthetic account and repeated completed 24-question attempts of 13,649 bytes each. The following values are one local service-level sample without HTTP or browser rendering. Times vary. Read counts are more useful than timings for detecting regressions.

| Route | 0 attempts | 100 attempts | 500 attempts | Response at 500 |
| --- | --- | --- | --- | --- |
| Dashboard | 4 reads, 2 ms | 104 reads, 41 ms | 504 reads, 205 ms | 53,094 bytes |
| Progress | 5 reads, 4 ms | 5 reads, 24 ms | 5 reads, 95 ms | 45,845 bytes |
| Practice | 6 reads, 3 ms | 6 reads, 22 ms | 6 reads, 75 ms | 221 bytes |

These are attempts for one account. They do not estimate concurrent-user capacity. Repeat with realistic 120-question tests and PostgreSQL before setting capacity expectations.

## Release sequence

Complete the device checklist and ten interviews first. Correct defects, establish the reviewed content set and run production-like persistence tests. Pilot with a small group after those checks pass. Track the plan's provisional measures of completion, seven-day return, reported defects and purchase intent before deciding on commercial work.
