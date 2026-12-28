# JKSSB Preparation Platform — Phase-based product and engineering plan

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
28 December 2026. The local MVP includes versioned assessments, study planning, course enrollment, beta feedback, reporting and test-mode billing. Local release checks passed. External beta and commercial gates remain open. See RELEASE_AUDIT.md for evidence, limitations and the launch decision.
