# JKSSB Preparation Platform — Phase-based product and engineering plan

## Active release roadmap | 31 December 2026

**Decision: hold public registration and payments.** This schedule supersedes earlier release dates. Weeks are estimates. Advance only after collecting evidence for each gate. Keep the existing Node.js and PostgreSQL stack.

Baseline: local 135 tests, SQLite smoke, six browser widths (320-1366 px), 12 simulated users and 480 requests passed before this phase. Production capacity remains unknown. Render returned 502 on /, /api/health and /api/ready, including a homepage retry. See RELEASE_AUDIT.md for earlier incidents.

### Week 1 | v0.2 | P0 deployment stability (in progress)

- [x] Route npm start through release preflight and MVP. Keep npm run prototype for the legacy demo.
- [x] Default Render production binding to 0.0.0.0 when RENDER_EXTERNAL_URL is provided and HOST is unset. Log startup stage, elapsed time, revision and target schema.
- [x] Enforce explicit registration policy for direct production starts. Render beta requires INVITE_ONLY=true and no checkout credentials. Verify an existing admin before rollout.
- [x] Add a read-only monitor and test independent 502, readiness, timeout and malformed response handling. See README for operation.
- [x] Local verification on 31 December. Two release:check runs each passed 140 tests, SQLite smoke, six browser sizes and 480 requests across 12 simulated users. Save/submit p95 in milliseconds measured 69.9/96.0 and 32.4/45.6. Existing dependencies only.
- [x] Compare the 33 initially modified tracked paths with GitHub main at 4df8d82. The three untracked beta content and seed modules also match main by Git blob ID. The release workflow on that remote revision passed (Actions run 52584625285). It predates the local rollback changes.
- [x] Add build identification to health and readiness and require the expected revision for staging cutover. Cover correct, absent and stale revisions in local HTTP tests. Both follow-up runs passed 141 tests, SQLite smoke, six browser sizes and 480 requests each. Save/submit p95 measured 44.0/84.6 ms and 13.4/19.2 ms locally.
- [x] Reconciled tracked files via PR #4. GitHub main and deploy/render-beta reached 6034666 after PR #5. Local commits use different ancestry while Git fetch is blocked. Compare tree hashes before sync.
- [x] PR #5 CI ran the real staging script with two same-build containers and disposable PostgreSQL. Original container and saved result recovered. Cross-schema restore and separate staging host remain unverified.
- [x] Add hourly GitHub Actions probes with a retry and failing job on persistent errors. Verify notification delivery separately. These samples cannot prove the uptime gate.
- [ ] Trace Render IDs a727d9fb2a35c84e-SIN, a727da2b6ac2c84e-DEL, a727da4a58dda73a-SIN and a727daab2a02a73a-SIN against deployment events, memory, cold starts, migrations and port binding. Record confirmed cause and regression test.
- [ ] Keep seeding separate. Check origin, proxy, invite-only registration, admin bootstrap and disabled checkout. Run clean npm ci, release checks and Docker/PostgreSQL CI on the same revision.
- [ ] Deploy isolated staging. Monitor homepage, health, readiness, failed saves, latency and 5xx externally. Test alerts, restart persistence and rollback. Require seven days at >=99.9% availability without unexplained crashes.

### Week 2 | v0.3 | P0 examination integrity

- [x] 1 January 2027 local implementation. Show distinct pending questions and the time of the last server acknowledgement during the current exam session. Navigation alone does not count as a changed question.
- [x] Add account- and attempt-scoped IndexedDB recovery with logout/submission cleanup. Edge storage checks cover database reopen without session storage, isolation and cleanup.
- [x] 1 January 2027. Verify recovery after forced Edge termination with committed IndexedDB drafts, both unchanged and with a competing API write. Confirm merge preserves independent answers. Test cancellation, stale confirmation and deadline expiry in the local suite.
- [x] Two live Edge tabs (local SQLite). Merge a stale navigation change without losing the other tab's answer. Hold both submit requests until both arrive and check for one final revision, identical results and no early key exposure.
- [x] Check all 7,381 correct / wrong / blank combinations on a 120-question paper under each of two marking schemes (+1 / -0.25 and +1.25 / -0.33). Fix half-percent rounding for new results. Preserve stored results.
- [ ] Verify sign-out and competing drafts across physical devices and independent sessions.
- [ ] Exercise rapid changes, network loss, lost acknowledgements, reload, browser termination, multiple tabs, device switch, server restart, duplicate submission and offline expiry. Enforce server deadlines and preserve the last acknowledged state.
- [ ] Verify known scores, penalties, corrections and historical results. Require zero lost confirmed answers, duplicate results, incorrect scores or early key exposure.
- [x] 1 January 2027. Two local PostgreSQL 17.6 runs with 100 concurrent students, synchronized submission and 300 measured attempts per run. Save p95 194/205 ms (<500), submit p95 375/355 ms (<2000). All scores matched 95/120. Pool acquisition p95 106/101 ms vs query p95 7.9/7.6 ms. Attempt and correction reads were among the slower frequent queries. Leave the five-connection pool unchanged pending staging evidence.
- [ ] Repeat on isolated staging with realistic autosave frequency, network latency and monitoring before estimating production capacity.
- [x] 1 January 2027 local PostgreSQL 17.6 drill. Verified snapshot in 471 ms, restore and checks in 4,994 ms. Compared all application rows except intentionally excluded sessions and recovery codes. Verified 102 accounts, 400 completed exams and one resumed exam. Added ten-minute watcher and independent freshness check.
- [ ] On staging, configure protected off-host retention, alert delivery and supervised backups. Simulate host loss and time recovery through traffic cutover. Verify <=15 minutes lost data and <=60 minutes recovery before production.

### Week 3 | v0.4 | P1 mobile and student experience (in progress)

- [x] Dashboard resume. Show the earliest deadline in IST, test title, last saved question, answered count and progress. Resume from the dashboard or Today. Verify multiple open tests and restored PostgreSQL progress.
- [x] Hide empty general and sample categories. Verify one-tap sample filtering and reset on 320 and 390 px browser layouts.
- [x] Today prioritizes an open exam, then due revision and targeted topic practice. Start an available daily quiz directly and suppress repeat starts for the same IST day.
- [x] Update mobile sticky controls and safe-area spacing. Show time remaining, answered, unanswered and flagged counts in the submission dialog. Jump to the first blank or flagged question and preserve saved answers. Default focus to Return to test.
- [ ] Verify sticky controls and the drawer on physical devices with cutouts, gesture navigation and large text. Review progress and result actions.
- [x] Add a keyboard and delayed resume check at 320 px with 200% root text. Verify skip navigation, answer focus through autosave, drawer and confirmation Escape, loading status and dialog overflow.
- [ ] Test physical Android and iOS devices in both themes with OS text scaling and screen readers. Cover loading, empty, offline and retry states under network throttling.
- [x] Show elapsed exam time, earned marks and total and subject penalties from the original attempt. Link results to the mistake notebook and study plan. Filter missed questions by subject. Suggest a daily goal from recent active days, with explicit save.
- [x] Group results by recorded difficulty with an unrated fallback, filter bookmarks by subject and withhold mock rankings until five distinct students complete the same revision. Competition standings remain separate.
- [ ] Track intermittent browser timeout navigating to question 2. Record the failing step if it recurs.

### Week 4 | v0.5 | Content and administration (start editorial work in week 1)

- [ ] Select one official exam blueprint. Audit existing generated publications, withdraw unverified material from student access and preserve attempts. Check quotas, repeated templates, sources, rights, answers and explanations independently.
- [ ] Track topic, difficulty, reviewer, verification date and revision through draft, review, approval, publication and correction. Target 500 reviewed questions, three full mocks, ten sectional and twenty topic sets for beta.
- [ ] Separate editor, reviewer, support and administrator permissions. Log operator actions. Verify dispute resolution, password recovery and student support.

### Week 5 | Private beta

- [ ] After prior gates pass, invite 25-50 aspirants. Collect at least ten interviews. Track onboarding, mobile usability, save failures, disputes per 1,000 questions and deliberate submissions separately from timeouts.
- [ ] Track provisional goals of 500 completed attempts, 70% completion, 25% day-seven return, 4/5 satisfaction and 20-30 expressions of purchase interest. Extend observation as necessary.

### Week 6 onward | v0.9 candidate to v1.0 free release

- [ ] Verify account isolation, sessions, cookies, rate limits, admin MFA, credential handling, dependency checks, deletion/export, retention, privacy, terms and support ownership.
- [ ] Target 2,000 reviewed questions, ten full mocks, thirty sectional and seventy-five topic sets with reviewed explanations throughout.
- [ ] Require green CI, zero critical defects, physical device sign-off, verified monitoring, restore and rollback. Configure domain and expand traffic gradually with an incident owner.
- [ ] Pause rollout for integrity failures, account exposure or sustained readiness errors. Preserve logs, suspend affected writes and check schema compatibility before rollback. Reconcile intervening writes before restoring traffic.

### After launch

- v1.1: personalized revision, spaced repetition, custom tests, syllabus tracking, weekly reports, daily challenges, scheduled mocks, reviewed current affairs, regional languages and installable web experience.
- v1.2: retain free practice. Enable premium series only after provider integration, signed callbacks, reconciliation, refunds, expiry, account isolation and commercial review.
- v2.0: adaptive practice, mistake analysis, study planning and grounded explanations. Require human approval for AI-drafted questions. Defer framework rewrites and new infrastructure until measurements justify them.


## Product objective
Build a trustworthy, mobile-first regional preparation platform. Start with a working exam experience, validate it with aspirants, and expand only when previous capabilities are reliable. This is an independent educational product, not an official JKSSB service.

## Operating principles
- Phases, not dates: advance only after the exit criteria pass.
- Keep the examination engine exam-agnostic: versioned patterns, subjects, topics, scoring and duration.
- Preserve previously published test versions, attempts and results across upgrades.
- Prioritize question accuracy, usability and affordable access over feature count.
- Introduce infrastructure only when justified. No AI-generated content is published without qualified review.
- Track assumptions, feedback, risks, decisions and regression tests in the repository.

## Phase 1 — Prototype (v0.1)
**Goal:** Demonstrate the complete exam-taking journey with a small curated demonstration dataset.
- Responsive landing/catalogue, examination detail and instructions.
- Mock and sectional practice mode; configurable question count, marks, negative marks and deadline.
- Questions, options, navigation palette, review flags, clear answers, auto-submit, confirmation.
- Local attempt persistence, reload recovery, scoring, accuracy, subject breakdown and answer review.
- Use static question data; modular domain logic with a replaceable persistence adapter. No production claim, accounts, payments or AI.
- Initial implementation uses dependency-free JavaScript modules and a lightweight Node server to make the prototype portable. A Next.js/NestJS migration is a later decision; preserve domain tests and data contracts.
- Demonstration questions must be labeled as sample material; verify real exam patterns and source rights before launch.
**Gate:** unit tests for scoring, expiry and state; manually verify mobile and desktop, reload, full submission and result review. Gather feedback from at least 10 aspirants. Expand toward 500 independently reviewed questions and multiple mocks only after validation; this is not necessary for the first technical slice.

## Phase 2 — Persistent MVP (v0.2)
**Depends on:** Phase 1 gate and prototype feedback.
- Build accounts, role-based access (student, author, reviewer, admin), secure sessions, password recovery.
- Replace local persistence with API and PostgreSQL; optionally use Next.js/TypeScript, NestJS REST, Prisma, Tailwind and shadcn/ui, subject to implementation review.
- Server-owned expiry, atomic submission, idempotency, authoritative scoring; do not send correct answers to clients during active attempts.
- Student dashboard, attempt history, saved and incorrect questions, subject analytics, profile.
- Admin CRUD for exams, patterns, subjects/topics, question drafts, mock composition; CSV import with validation and preview; publish/unpublish; audit logs.
- Version every exam pattern and question revision; frozen published test snapshots. Avoid silently changing historical scores; correction workflow with clear audit trail.
**Gate:** two users cannot access each other's attempts; interrupted connectivity recovers answers; duplicate submissions do not duplicate results; migrations and backup/restore tested; old tests retain correct scores.

## Phase 3 — Content quality and question intelligence (v0.3)
**Depends on:** stable admin workflow and data model.
- Select one target exam based on verified official notification and interviews.
- Build configurable topic weights, difficulty quotas, exam length, marking and question type mix.
- Support single-choice, statement combinations, assertion–reason, matching, correct/incorrect, passages, numerical, chronology and image-based items. Use explicit response types and scoring rules rather than assuming all variants are multiple-select.
- Source register: authorized books, official notices, original questions; track source, rights, date, syllabus version and reviewer.
- Workflow: draft -> automated checks -> subject expert review -> approval -> publish -> correction/retirement.
- Automated schema, answer/explanation consistency, near-duplicate detection, syllabus coverage, outdated facts and ambiguity flags. Human review mandatory.
- Build 500+ approved questions across topics, at least three full-length mocks and several sectional tests as content capacity allows. Calibrate difficulty using response data.
**Gate:** all published questions approved; no known critical answer defects; every mock satisfies its blueprint; report/correction flow tested; rights and source references documented.

## Phase 4 — Private beta (v0.4)
**Depends on:** reliable MVP and approved launch content.
- Invite a small cohort first; expand toward 300 registered users through local study communities and coaching partners.
- Instrument consent-aware activation, completed tests, return rate, question flags, crash rate and response latency.
- Feedback interviews, accessibility, weak connectivity checks, support workflow.
- Provisional targets: 500 completed attempts, 70% completion, 25% seven-day retention, 20–30 users expressing purchase intent; interpret sample size and seasonality.
**Gate:** zero unresolved critical defects; reliable exam completion; reviewed issues addressed; demonstrated repeat usage and validated willingness to pay. If demand is weak, improve content and positioning before investing in paid features.

## Phase 5 — Commercial launch (v1.0)
**Depends on:** beta gate, support readiness and policy review.
- Freemium: daily quiz/sample mocks/results; exam-specific passes; premium preparation features when ready.
- Test illustrative pricing (₹99 exam pass, ₹199 monthly premium); do not assume conversion or subscription renewal.
- Razorpay or another suitable vetted gateway: server-verified webhooks, idempotency, entitlement lifecycle, receipts, refunds/cancellations, reconciliation. Never store card details.
- Scheduled competitions, real participant counts, percentile/rank, fair rules and verified results. Never promise selection.
- Track revenue, acquisition cost, refund rate, gross margin, renewal and content/support costs; use actual data to decide next phase.
**Gate:** payment sandbox and production smoke tests; no incorrect access grants; support and refund flows documented; evidence of paying users and sustainable unit economics.

## Phase 6 — Intelligent preparation (v2.0)
**Depends on:** adequate usage data, stable scoring and unit economics.
- Deterministic topic mastery, weak-area recommendations, time/accuracy trends, revision queues, adaptive practice from approved questions. Label confidence when data is sparse.
- RAG tutor grounded in authorized sources, with citations, uncertainty handling and question reporting. Separate verified answer keys from AI output; evaluate accuracy, abstention, latency, privacy and cost per session.
- Optional Python/FastAPI service, background jobs and Redis only when needed; keep critical exam path independent of AI.
- Prompt2Render integration: generate reusable concept videos, run pedagogical/visual QC and expert review, cache and serve approved assets.
**Gate:** measured improvement against baseline on holdout questions; safe fallback when AI fails; reasonable per-user cost; core exam regression suite remains green.

## Phase 7 — Regional expansion and institute SaaS (v3.0)
**Depends on:** stable product, content capacity and sustainable operating metrics.
- Add JKSSB exams, JKPSC, J&K Police, J&K Bank, SSC only after demand and syllabus validation.
- Tenant-isolated coaching portals: instructors, private question banks, student enrollment, scheduled tests, reports, configurable branding and plans.
- Scale using observed load: CDN, caching, queues, DB indices, monitoring, load tests, capacity and recovery drills.
**Gate:** each new exam passes the same content and scoring checks; tenant data isolated; load and recovery targets met; expansion supports sustainable economics.

## Architecture evolution
Prototype: browser UI -> domain exam engine -> JSON/module data + local storage.
MVP: frontend -> modular REST API -> PostgreSQL. Modules: auth, catalogue, question bank, tests, attempts, evaluation, reporting, administration, entitlements.
Later: object storage, queue/cache and isolated AI service. Keep the exam path deterministic.

Core domain: User, Exam, ExamPattern, Subject, Topic, Question, QuestionOption, QuestionRevision, MockTest, TestQuestion, Attempt, Response, Result; later Subscription, Payment, Tenant and AuditEvent. Freeze test inputs and scoring rules at attempt start. IDs and schema versions stable. Server owns scoring after MVP.

## Reliability and release checklist (every phase)
- Unit tests for marks, rounding, unanswered responses, expiry, navigation, versions; API/integration tests for authorization and persistence; browser journey tests for start/resume/submit/review.
- Accessible keyboard navigation, contrast, focus, responsive layout, graceful slow-network behavior.
- No unapproved production content, secrets or personal data in logs; least privilege and rate limits.
- Staging, migration rehearsal, backup, small rollout, monitoring; rollback on critical regression, preserve compatible data.
- Document releases, known limitations, acceptance evidence and next-phase decisions.
- Never mark a phase complete just because features exist: pass its gate first.

## Current execution status

### Next milestone - Phase 3 completion and private beta readiness

**In progress, 29 December 2026. Local implementation only.** A student should be able to take one verified JKSSB mock on a phone, recover after a connection loss, and trust the result. Phase 4 recruitment stays on hold until the release and content checks below pass. Use RELEASE_AUDIT.md for the full release criteria.

#### 1. Establish a reproducible release candidate

- [ ] Compare local main (953040d) with the build observed on Render (a3a03d5). Fetch and inspect their history, preserve uncommitted work and reconcile the Render origin and optional import changes before publishing. Keep seed scripts separate from startup.
- [ ] Build from a clean checkout. Run npm ci, npm run release:check and the Docker startup check against isolated PostgreSQL. Rehearse migration, restart and restore. Compare attempt counts and historical scores. Check proxy handling and invitation-only registration.
- [ ] Record the candidate commit, previous working build, schema compatibility and test evidence in RELEASE_AUDIT.md. Stop rollout on data loss, incorrect scores, cross-account access or sustained readiness failures.

#### 2. Protect the mobile exam journey

- [ ] Show saving, saved, offline and conflict states. Keep unconfirmed edits visible. Prevent stale acknowledgements from clearing newer edits. Explain which answers were scored if the deadline passes offline.
- [ ] Test rapid replacement, clear, immediate submit, reload before acknowledgement, reconnect, two tabs, timeout and duplicate submit. Verify the displayed choice, persisted response, review and score agree. A second submit must return the same result.
- [ ] On a physical phone and desktop in both themes, verify the swipeable shortcuts and filters, keyboard access, visible selection and no page overflow. After staging passes, repeat the aptitude case below on the deployed candidate with a designated test account.
- [ ] Measure cold and warm startup separately. Compare /api/health and /api/ready with Render events and request logs. Test a delayed database connection and recovery. Show a retry option if dashboard loading fails after the client loads. Record hosting wake-up delays separately from confirmed crashes.

#### 3. Prepare one exam for review

- [ ] Choose the exam after aspirant interviews and verification against its official notice. Record the source URL, date, syllabus version, section counts, timing and marking rules. Treat imported papers as drafts.
- [ ] Audit the existing bank and mock builder against that blueprint. Show shortages by topic and difficulty. Block publication on missing rights, independent approval, invalid keys, duplicate items or quota mismatches. Test rejection and successful publication.
- [ ] Validate one sectional paper end to end before expanding to 500 independently reviewed questions, three full mocks and several sectionals. Rehearse reporting and correcting a defective question without altering historical scores.

#### 4. Decide whether to open the private beta

- [ ] Collect supervised feedback from at least ten aspirants. Record device, completion, confusing steps and unresolved issues. Assign support and incident owners and verify consent, withdrawal and retention procedures.
- [ ] Extend the existing beta report in mvp/beta.mjs to separate deliberate submissions, automatic expiry and unknown historical outcomes. Test both database engines. Keep student-reported crashes separate from verified service errors.
- [ ] Review engineering, mobile and content evidence together. With zero unresolved critical defects, invite a small cohort and review weekly against Phase 4 targets. Report counts alongside rates and use only eligible members for day-seven retention.

**Deferred** Live payments, AI tutoring and additional exams remain outside this milestone. Reconciling the deployed and local builds remains a release blocker.

#### Local progress, 29 December 2026

- [x] Display save status, retry failed dashboard loads and recover newer edits after a lost acknowledgement. Tested stale versions and offline expiry locally.
- [x] Change the optional beta import to create author-owned drafts only. Verified 480 drafts, zero published mocks and no duplicates on a second import in temporary SQLite. No production import performed.
- [x] Record manual, expired and unknown outcomes in the beta report. Verified duplicate submissions and automatic expiry through the service on SQLite.
- [x] Require a reviewer distinct from the author and a usage rights reference. Exclude undocumented approvals from new mock selections, readiness coverage and daily practice. Verify legacy re-review, draft refresh and publication locally.
- [x] Show live shortages by subject, topic and difficulty using distinct questions across quotas. Persist the optional full-length practice setting and enforce 120 questions on save and publication. Local checks passed (125 tests, SQLite smoke, six browser widths and 480 load requests). Official exam blueprint verification remains open.
- [x] Add an optional Constable (Armed/IRP/SDRF) practice preset for items 323 and 324 of notification 14/2025. [JKSSB Annexure A, 21 October 2026](https://jkssb.nic.in/Pdf/Syllabus_constable_ARMED_IRP_SDRF_21102026.pdf) lists 100 questions, 100 marks and 120 minutes. Enforce English 25, India GK/current affairs 25, J&K GK 10, numerical/reasoning 25 and computers 15. This is separate from generic 120-question practice.
- [ ] Review topic fit and verify the penalty before claiming exam fidelity. Independently review the new GK items, especially dated facts, source permissions and syllabus fit.
- [x] Added 25 India GK/current affairs and 10 J&K GK drafts with explanations and reference URLs. The optional import now creates 515 drafts. Temporary SQLite simulation matched all five quotas only after simulated approval. No live import or publication.
- [x] Added bulk review queues for submission, approval and revision requests. Up to 20 selected questions share one decision and note. Each revision is checked and recorded separately. Local checks passed (128 tests, SQLite smoke, six browser widths including the 320 px staff workflow, 480 load requests). No live questions changed.
- [x] Added seven-day subject comparisons and up to three personal topic drills from recent mistakes. Show limited evidence below five answers. Verified account isolation, resume and recovery after a correct retry. Local checks passed (129 tests, SQLite smoke, six browser widths, 480 load requests).
- [x] Student dashboard shows the daily goal, streaks and seven-day accuracy. Prioritize open attempts, due reviews and topic practice. Summary failures allow retry without blocking tests. Local checks passed (130 tests, SQLite smoke, six browser widths, 480 load requests).
- [x] Verified live recovery after repeated gateway errors and identified Render branch deploy/render-beta. Added and tested the local production origin fallback. See RELEASE_AUDIT.md.
- [ ] Audit the four live 120-question beta mocks separately. Verify source evidence manually before inviting students.
- [ ] Reconcile GitHub history, verify PostgreSQL and Docker, run physical-device and live checks and complete editorial and participant review. See RELEASE_AUDIT.md.

### Beta blocker - Rapid answer changes fixed locally, live verification pending

- [x] **29 December 2026** Fixed local autosave. Keep the beta gate open until live verification.
- Reproduced twice on the live site on 29 December. In the aptitude sample, select "3 hours" on question 2 and immediately switch to "4 hours" before the first save finishes. The first choice can remain selected and be scored. Waiting for the save before changing the answer worked.
- mvp/student.mjs now accepts edits during saves, sends the latest draft after the previous save returns and waits for synchronization before submission.
- [x] Delayed-save browser regression passed at 390 and 1366 px. Verified rapid replacement and clearing, navigation, resume and final score (0.75 / 120) on the full simulation. All six browser layouts and 120 automated tests passed.
- [ ] Repeat the original sequence on the live beta before closing this issue.

28 December 2026. The local MVP includes versioned assessments, study planning, course enrollment, beta feedback, reporting and test-mode billing. Local release checks passed. External beta and commercial gates remain open. See RELEASE_AUDIT.md for evidence, limitations and the launch decision.

## 31 December beta stabilization

1. Preserve pending edits through HTML wake pages, stale acknowledgements and repeated lost replies. Verify identity, revision and answers before clearing storage. Exercise reload, expiry and competing tabs in isolation.
2. Keep conflict recovery visible, simplify phone navigation and bank filters, and expose general mocks separately from samples. Check narrow layouts and keyboard access.
3. Verify dashboard retry, liveness, database readiness and release smoke tests. Compare Render restart times with readiness failures and request logs before attributing an outage to Neon. Roll back the app release if recovery or readiness regresses. Preserve drafts and attempt records.
4. Before expansion, review the Constable syllabus and mappings with an editor, diversify repetitive numeric templates, then publish reviewed revisions separately. Never rewrite historical scores.

### Local verification and remaining release gates

- Passed 135 tests, SQLite smoke, 480 local requests and Edge browser journeys at 320, 390, 768, 844, 1024 and 1366 pixels. Recheck on a physical phone before expansion.
- The local beta generator produced 27 numeric prompt groups with at least three variants each, covering 120 aptitude, 90 reasoning and 60 computer questions. Review these in the admin content panel. Keep historical papers intact.
- Resolve local changes against the current remote branch before rollout. Run container and PostgreSQL checks in staging. Confirm /api/health returns JSON ok and /api/ready returns JSON ready after cold start. For any incident capture status, time, request ID and duration. Check Render restarts and database connectivity at the same time. A wake page alone does not prove a failed save.
- Live DNS resolution failed from the local runner. Deployment, live database checks, verified exam mapping and content replacement remain outstanding.

### Phase 4 content quality and administration | 1 January 2027

- Local read-only audit found 480 approved records, zero eligible under independent review and rights checks, no exact prompt/context duplicates and 27 repeated numeric patterns. No saved exam syllabus was available to measure coverage.
- Recalculated 120 aptitude keys from the displayed prompts with no discrepancies. The other 360 need manual verification. Approval now rejects detected mismatches and missing or ambiguous numeric answers on supported problems.
- Before expansion, have an editor verify the syllabus and map topics. Review the 27 patterns, resubmit legacy records for independent review with documented rights and recheck eligibility and coverage. Keep historical attempts unchanged.

#### Extended answer audit, 1 January 2027

- Local SQLite, read only. Checked 360 of 480 current records. Two lack the correct option (10:20 requires 170 degrees and the gerund of see is seeing). Five more contain the misspelled distractor seing. Review all seven in Admin > Content quality and replace through reviewed revisions before release.
- Fresh generator output passes 360 automated checks after correcting the spelling. The 60 computer definitions and 60 vocabulary items still require manual verification. Automated results do not grant editorial approval.
- 162 tests passed, including alternative keys for all 360 supported questions.

#### Reference checks and Constable coverage, 1 January 2027

- Added fixed reference checks for 60 computer definitions and 60 vocabulary items. These expectations protect against key changes and do not establish independent editorial approval. All 480 fresh items passed, including tests that reject each of the three alternative keys.
- Local read-only audit flagged eight existing records, including an ambiguous anxious item offering both worried and keen. Fresh generation now supplies sentence context. Review all eight before release.
- Admin shows the existing Constable section targets separately from generic 120-question readiness. Inventory can fill 65 of 100 slots before review. India GK needs 25 and J&K GK needs 10. Zero slots currently qualify after review and rights checks. Topic-level mapping remains pending. 164 tests passed.

#### Local correction queue, 1 January 2027

- Appended eight beta-auto-correction revisions under the original IDs in local SQLite. All eight are awaiting independent review. The other 472 legacy records still lack eligibility evidence. No approvals granted.
- Confirmed 480 distinct current records, 480 checks, zero flagged answers and zero duplicate prompt/context groups. Compared all 480 original revisions, four mock revisions and two attempts before and after with no changes.
- Repeat-import regression passed in isolated SQLite. All 165 tests passed. The 35 GK drafts already in the repository remain outside the local bank. Next verify their topic mappings and sources before import.

#### GK draft import and Constable mapping, 1 January 2027

- Checked 35 answer keys against public sources. Imported 25 India GK and 10 J&K GK drafts locally under the existing beta author. Repeat import added zero. Original attempts and mock revisions unchanged.
- Mapped ten represented GK topic groups to Annexure A for items 323 and 324. Treat 2025 Nobel Peace Prize questions as international events and revisit their currency before release. Subject capacity is 100/100. Eligible capacity remains 0/100. This does not establish full topic coverage.
- 515 active questions checked, zero flagged keys or exact duplicates. 166 tests passed. Review eight corrected revisions, submit the 35 drafts for independent review and resolve missing review evidence on the other 472 records.

#### Independent review workflow, 1 January 2027

- Reviewer bank responses hide stored keys and explanations, and block history while an independent decision is pending. Each approval requires an answer and usage-rights reference. Bulk decisions require one choice per question.
- Mismatches create a draft revision with feedback and a disagreement event. Admin content quality shows eligibility, unresolved disagreements and other change requests. Legacy approvals without a recorded matching answer require fresh review before reuse.
- Report corrections now return the affected bank question to review. Published snapshots and historical attempts remain unchanged. Local tests passed (168 automated, six browser widths). No actual editorial decisions made.

#### Phase 5 student analytics and adaptive practice | 2 January 2027

- Score history now shows elapsed seconds per answered question, answer accuracy and time budget per question. Elapsed time includes pauses and skipped questions. Repeat comparisons require the same mock revision and five or more answers in each timed attempt. Practice sessions and competitions have no repeat comparisons.
- Focus drills rank recent topic mistakes using wrong / (answered + 2) to reduce the impact of isolated errors. The revision schedule distinguishes overdue items and previously missed questions. These groups may overlap.
- Local verification passed 172 automated tests and six browser widths (320, 390, 768, 844, 1024, 1366). Physical-device checks and independent bank approval remain pending.

#### Phase 5.2 question timing | 2 January 2027

- Timed attempts collect visible milliseconds by question position, combining revisits and excluding hidden tabs and the submission dialog. Session storage checkpoints support same-tab reloads. The server accepts bounded cumulative timing with answer saves and submission. Timing is optional and does not affect grading.
- Answer review highlights questions over budget. Progress groups timed questions by subject and topic, with average time, skips, accuracy and advice after three observations. Only observations of at least one second contribute. Visible idle time counts. Automatic expiry can miss time since the last save.
- Passed 175 automated tests and six browser widths locally. Physical device validation remains pending.
