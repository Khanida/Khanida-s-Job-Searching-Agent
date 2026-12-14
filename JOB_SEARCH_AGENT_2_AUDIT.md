# Job Search Agent 2.0 — Engineering Audit

## Scope

Reviewed the existing React/Vite/TypeScript frontend, Express server, SQLite persistence, source adapters, Gemini-backed agent engine, daily digest, and repository automation. Changes are isolated to the `job-search-agent-2.0` branch. Gemini remains the AI engine.

## Critical findings

1. **Visa sponsorship was over-claimed.** The old detector treated generic words such as “visa”, “relocation”, “work authorization”, and “Iqama” as positive evidence. That is not proof of employer sponsorship. A new deterministic classifier requires explicit positive sponsorship language; negative language takes precedence.
2. **Posting dates could be fabricated.** Google Careers used the fetch timestamp as the publication date. That has been removed. Greenhouse `updated_at` is also no longer presented as the original posting date. Missing dates display as `Unknown`.
3. **Source-feed presence was treated as live status.** Several adapters assign `live` because the feed returned a record. This is weaker than checking the employer's actual application page and deadline. It remains a known limitation; do not treat feed presence as proof the employer is still accepting applications.
4. **Remote eligibility was too broad.** A generic “Remote” label does not establish that Saudi Arabia is an eligible work location. The new gate requires Saudi Arabia or worldwide wording in the listing.
5. **Electronics role scope was too broad.** The previous profile and role patterns included embedded/electronics-heavy roles. A role-scope gate now blocks common electronics/electrical technician, PCB, circuit-design, installation, and assembly roles while retaining robotics software roles.
6. **Authenticity was too permissive.** Aggregator listings were not sufficiently distinguished from official employer/ATS listings. Unknown authenticity is now a review state, not a pass. The first gate recognizes Google Careers and known Greenhouse/Ashby/Lever ATS domains; this is intentionally conservative.
7. **No scheduled daily discovery existed.** Daily email preferences and digest UI did not themselves run a daily source sync. A secret-protected cron endpoint and GitHub Actions daily workflow have been added.

## Implemented in this branch

- Added `server/jobEligibility.ts` with explicit visa evidence classification, official-source/ATS checks, electronics-heavy role exclusion, remote-country checks, and conservative review states.
- Added automated tests for generic/positive/negative sponsorship wording, authenticity, electronics role exclusion, robotics software, remote country eligibility, and international sponsorship unknowns.
- Enforced the hard gate before a job can become a daily pick; added a dedicated eligibility argument to the jury transcript.
- Limited the daily digest to current daily picks that passed the gate.
- Replaced false “recently posted” dates with `Unknown` when the source provides no valid publication date.
- Expanded source discovery to include operations, administrative, coordinator, customer support, and customer success titles.
- Changed new-profile defaults away from embedded/electronics engineering and toward software, QA, IT support, data, graduate technology, operations, admin, and customer support roles.
- Added `npm run test` and a GitHub Actions quality workflow.
- Added a daily GitHub Actions workflow (13:00 UTC) and `POST /api/cron/run`, protected by `JOB_AGENT_CRON_SECRET`.
- Added local SQLite database patterns to `.gitignore` to prevent future accidental additions.

## Still not complete — do not misrepresent these features

- **No true vacancy-page verification yet:** source feeds are not enough to establish open status, deadline, or whether the application form still accepts submissions.
- **No per-vacancy Pakistani-nationality eligibility proof yet:** this requires vacancy text or employer confirmation, not a general country-level assumption.
- **No complete relocation-benefit extraction yet:** flights, visa fees, housing, temporary accommodation, settling allowance, and relocation bonus need separate structured fields and evidence snippets.
- **No reliable net-salary / savings model yet:** tax, social contributions, city rent, transport, insurance, and exchange rates must be modeled before ranking by monthly savings.
- **No daily email dispatch in the new cron workflow:** the scheduled workflow refreshes listings and convenes the jury. Email delivery remains a separate configured action.
- **No full Express API security audit:** the new cron endpoint is secret-protected, but existing application endpoints have not all been audited for authentication, authorization, abuse limits, or CSRF exposure.
- **No database-history purge:** `data/jobs.db` is already tracked in Git history. `.gitignore` does not untrack it or erase previous commits. Review the database locally, remove sensitive data, and rewrite history if any CV/application/PII data was committed. Rotate any exposed credentials.
- **No successful CI result recorded at audit time:** the quality workflow was added and GitHub Actions started, but the first runs failed during job setup before any step ran. The latest run must complete before calling this branch tested.

## Release gate

Do not merge or rely on APPLY NOW recommendations until CI passes and the next phase implements actual employer-page/deadline verification, nationality eligibility evidence, and structured relocation benefits. For now, hard-gate PASS means the available evidence meets this branch's narrow rules; it is not a legal immigration determination.
