# PrepJK release audit | 28 December 2026

**Decision** — Continue local evaluation and isolated staging preparation. Hold external beta invitations and paid launch.

The previous audit is preserved in audit/RELEASE_AUDIT_2026-12-27.md. This review covers the MVP in mvp/server.mjs. The separate prototype started by npm start is outside the release path.

## Evidence

| Check | Observed result | Scope |
| --- | --- | --- |
| Automated suite | 120 passed, 0 failed, 0 skipped | Local Node and SQLite, simulated provider responses |
| Release smoke | Passed | Disposable SQLite, production HTTP handler |
| Browser | Six viewports passed, 320 to 1366 pixels wide | Headless Edge, including a synthetic 120-question paper on two sizes. No physical device evidence |
| Load | 12 students, 480 measured requests, 928 requests per second | One local run. P95 dashboard 13.0 ms, save 15.0 ms, submit 18.1 ms, progress 19.3 ms |
| Restore | Accounts and attempts matched the read-only original after restoration to a temporary schema 10 copy | Local legacy file only. Temporary copy removed |
| Migration tests | Versions 1 through 9 restored into version 10 | Synthetic snapshots and a SQLite adapter for PostgreSQL transfer. No live PostgreSQL validation |
| Local content | Two accounts, two attempts, zero custom question, mock or exam revisions | Local prepjk.sqlite only. Neon content unknown |

Reproduce automated checks with npm run release:check. The load run shares one process with the server. It cannot establish production concurrency. The six browser sizes cover the student journey. Selected admin workflows were exercised at 320 pixels.

## Fixes verified during review

- Backups with intermediate migration histories can now be copied forward. Verification checks source tables for the recorded version. Damaged and unsupported histories fail. Original files remain unchanged.
- Shared reverse proxies can be configured to separate student login limits. The immediate peer must match the configured IP. HTTP tests cover a shared proxy and ignored headers from untrusted peers. Staging still needs a real proxy check.
- CLI role updates now change the role and invalidate sessions in one transaction. Recording the actual operator behind a CLI change remains open.
- Repaired display characters in penalty text, practice titles and one topic label. Historical attempts were left intact.

## Release gates in order

1. **Engineering staging** — Put the app root under version control and run the release workflow from a clean dependency install. The last registry fetch failed locally. Validate Docker, proxy routing, invitation-only registration, administrator bootstrap and monitoring. Verify migration, restart persistence and restore on an isolated PostgreSQL database. Compare scores and row counts after recovery. Confirm the deployed app can see distinct client addresses, and that arbitrary clients cannot supply them. Do not reuse production data for tests.
2. **Student experience** — On physical mobile and desktop devices in both themes, verify keyboard focus, slow connectivity, reconnection, reload, simultaneous tabs, expiry and duplicate submission. Confirm pending changes are explained and historical scores remain stable. Record device, build, outcome and unresolved issues. Gather feedback from at least ten aspirants before broadening evaluation.
3. **Content** — Select one exam and verify the official blueprint and source rights. Independently review at least 500 questions and prepare three full mocks plus sectional tests. Check quotas, unique questions, current facts, answer keys and explanations. Current duplicate detection relies on normalized prompt and context. Paraphrases and factual ambiguity need editorial review. A coverage score alone cannot clear this gate.
4. **Private beta** — Confirm participation disclosures, withdrawal, data retention, incident escalation, access to backups and support ownership. Start with a small invite-only group. Track the roadmap's provisional targets of 500 completed attempts, 70% completion, 25% day-seven return and 20–30 expressions of purchase interest. Distinguish automatic timeouts from deliberate submissions and self-reported crashes from measured failure rates.
5. **Commercial** — Keep checkout disabled until staging test credentials, signed callbacks, reconciliation, refunds, pass expiration and account isolation are verified with the provider. Complete policy and financial review. Live credentials are rejected by this build. A separate production implementation and approval are required before charging anyone.

## Stop and recovery criteria

Pause rollout for incorrect scores, unrecoverable submitted answers, cross-account access, early results, incorrect pass grants, unexpected database changes or sustained readiness failures. Stop new writes if data integrity is in doubt. Preserve evidence without exposing credentials. Verify schema compatibility before starting a previous build. Restore to a separate database and reconcile intervening writes before switching traffic. Follow README.md for operational steps.

## 29 December 2026 - Local beta readiness work

Local base 953040d with uncommitted changes. Render previously showed a3a03d5. Git fetch failed DNS resolution and the GitHub comparison returned 404. Docker CLI unavailable. No clean install, staging verification, production deployment or data changes performed.

Local release check passed with installed dependencies, SQLite smoke, six browser widths (320, 390, 768, 844, 1024, 1366) and 480 local load requests. Final test run passed 123 tests. Browser emulation does not establish physical device behavior.

For isolated editorial staging only, set SQLITE_FILE to a disposable database with an existing author, then run npm run seed:beta -- --sqlite --author=USER_ID using that author's ID. Without --sqlite the command targets DATABASE_URL. It inserts question drafts only. It does not withdraw previously published content. Audit existing live questions separately before invitations.

## 29 December 2026 - Render incident and candidate audit

Hold beta expansion. Render tracks deploy/render-beta at a3a03d5. GitHub main at 17b958d has the same tree and a successful prior release workflow. Local base 953040d matches the main blobs for server, service, student UI and lockfile. Full history reconciliation remains open. Do not overwrite remote history.

The home page, health and readiness returned repeated gateway 502s (example request a71ac8db0fd6301d-DEL). Render subsequently showed a wake-up screen at 23:45 IST. Logs showed zero rows inserted by the startup importer, four 120-question mocks and a listener on port 10000. Health returned ok, readiness returned ready and the student catalogue loaded. No manual restart. The initial 502 cause remains unconfirmed.

The current live catalogue includes four generated beta mocks. Verify independent review and rights before further invitations. Changing the startup command will not withdraw existing publications. Keep import separate from startup and disable SEED_BETA before reverting to any build that honors it.

Local settings now accept a validated RENDER_EXTERNAL_URL in production when PUBLIC_ORIGIN is unset. Synthetic preflight passed. Local release checks passed with installed dependencies (131 tests, SQLite smoke, six widths, 480 load requests). Registry DNS and missing cached dependencies blocked isolated npm ci. Docker and PostgreSQL staging remain unverified for this candidate. Use a branch based on verified remote history and run CI before deploying. Confirm the Render branch, check rollout and rollback, then verify rapid answer changes on a designated test account.
