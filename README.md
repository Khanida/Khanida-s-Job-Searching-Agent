# Adeena's Job Agent

A personal job-search and application-tracking assistant. It gathers vacancies from multiple job feeds, compares them with a candidate profile and CV, and uses a deterministic multi-agent “Supreme Jury” to rank suitable opportunities.

The project is designed to be selective rather than simply maximize the number of listings. It applies deterministic checks for role fit, work authorization evidence, source provenance, and recent listing-page availability before a vacancy can become a Daily Pick.

## Deployment links

These Cloud Run URLs were listed in the project's previous README. Their current availability has not been independently verified as part of this documentation update.

- **Previously listed shared deployment:** [Open app](https://ais-pre-fydkpanbgwhnloy6xrxq34-885189251864.europe-west2.run.app)
- **Previously listed development deployment:** [Open development app](https://ais-dev-fydkpanbgwhnloy6xrxq34-885189251864.europe-west2.run.app)

## What it does

- Aggregates job listings from supported public feeds and employer ATS boards.
- Matches vacancies against a candidate profile, CV skills, target roles, and experience level.
- Applies hard eligibility checks before the Jury can select a Daily Pick.
- Tracks listing status, employer/application links, source, posting date when supplied, and available salary data.
- Records shortlists, applications, dismissals, and learned preference signals.
- Generates tailored application material for selected roles.
- Extracts text evidence about visa sponsorship, accommodation, relocation support, and flights.

## How job screening works

A high AI match score is not enough to make a job a Daily Pick. The deterministic eligibility gate runs alongside the candidate-fit and jury-scoring logic.

| Check | Current rule |
|---|---|
| International, on-site role | Explicit vacancy-level visa/work-permit sponsorship evidence is required. Generic mentions of visas, relocation, or work authorization do not count. |
| Saudi-based, on-site role | The vacancy must explicitly mention transferable Iqama or an accepted sponsorship transfer; otherwise it remains under review. |
| Remote role | The listing must include Saudi Arabia or worldwide eligibility, and must not explicitly exclude Saudi Arabia. “Remote” alone is insufficient. |
| Role scope | Electronics/electrical technician and engineer, PCB/circuit-design, installation, and assembly-heavy roles are excluded. Software-oriented robotics roles are not excluded simply because they mention robotics. |
| Source provenance | Only recognized Google Careers and supported ATS URL patterns can pass the initial authenticity check. Unknown sources remain unverified. |
| Listing availability | Supported listing pages are fetched and checked for an HTTP response and common vacancy-closure messages. A successful check is considered fresh for 24 hours. |

A vacancy that is uncertain is marked for investigation, not silently treated as eligible. These checks are evidence-based screening rules, **not legal immigration advice or a guarantee that an employer will hire or sponsor a Pakistani national**. Nationality-specific requirements must still be checked in the original vacancy or with the employer.

### Important meaning of “live”

“Live” means the supported listing page was reachable during the latest check and did not contain one of the closure phrases the checker recognizes. It does **not** prove that the application form accepts submissions, that the deadline has not passed, or that the vacancy is still open internally.

The checker currently verifies HTTPS pages on these host patterns:

- `google.com` (for the Google Careers source)
- `boards.greenhouse.io`
- `job-boards.greenhouse.io`
- `jobs.ashbyhq.com`
- `jobs.lever.co`

Unsupported domains, blocked requests, redirects away from the allowlist, and timeouts are left unverified. HTTP 404/410 responses and recognized closure messages are treated as expired. This is a conservative link check, not a full application-form or recruiter verification.

## Job sources

The source adapters currently include:

- Google Careers
- Greenhouse employer boards
- Ashby employer boards
- Himalayas
- Jobicy
- Remote OK
- Working Nomads
- Arbeitnow
- Remotive

Source feeds are discovery channels. A feed returning a vacancy does not, by itself, prove that the role is suitable, open, available in Saudi Arabia, or willing to sponsor the applicant.

## Benefits and salary data

The source parser looks for explicit text mentioning:

- Visa or work-permit sponsorship
- Accommodation or housing benefits
- Relocation assistance, allowance, or package
- Flight tickets or airfare

These are text signals, not confirmation of the amount, conditions, or contractual entitlement. Salary extraction stores available gross salary ranges and currency when it can parse them. The app does not currently provide a reliable tax-adjusted take-home pay or monthly-savings model. Do not treat gross salary as disposable income.

## Technology

- **Frontend:** React 19, Vite, TypeScript
- **Backend:** Express on Node.js
- **CV parsing:** Local, deterministic skill extraction (no external AI API key required)
- **Database:** SQLite using Node's built-in `node:sqlite`
- **Optional integration:** Firebase sync
- **Charts and visuals:** Recharts, Three.js, Motion, Tailwind CSS

## Project structure

```text
.
├── src/                         # React frontend
├── server/                      # Job feeds, eligibility rules, AI jury logic
├── electron/                    # Electron desktop launcher
├── data/                        # Local SQLite database
├── public/                      # Static assets
├── .github/workflows/
│   ├── quality.yml              # Type-check, tests, production build
│   └── daily-search.yml          # Scheduled source sync and jury run
├── server.ts                    # Express server and API routes
├── package.json                 # Scripts and dependencies
├── .env.example                 # Environment variable template
└── README.md
```

## Run locally

### Requirements

- Node.js 22.18 or later ([Node.js native TypeScript support](https://nodejs.org/learn/typescript/run-natively))
- npm (included with Node.js)
- No Gemini key or other AI API key is required

### Install dependencies

From the repository root:

```bash
npm install
```

### Configure environment

Copy the example file:

```bash
cp .env.example .env
```

Do not commit `.env`, API keys, cron secrets, Firebase credentials, or candidate data.

For local development, the app uses port `3000` by default. The server reads `PORT` and `HOST` from the environment when supplied. Desktop mode binds only to `127.0.0.1` and stores its SQLite database in the operating system's application-data directory.

### Start development server

```bash
npm run dev
```

This runs the server through `tsx` using Node.js. Open [http://localhost:3000](http://localhost:3000).

## Available scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the TypeScript/Express development server through `tsx` on Node.js. |
| `npm run build` | Build the frontend with Vite. |
| `npm run preview` | Preview the Vite production build. |
| `npm run lint` | Run the TypeScript compiler with `--noEmit` (type-check; not an ESLint rule run). |
| `npm run test` | Run the Node test runner for `server/*.test.ts` through `tsx`. |
| `npm run clean` | Remove generated build artifacts. |
| `npm run desktop:server` | Bundle the Express backend for the Electron desktop app. |
| `npm run desktop:build` | Build the macOS `.dmg` installer. |
| `npm run desktop:dir` | Package an unpacked desktop app for local testing. |
| `npm start` | Start the server using Node.js. |

The GitHub Actions quality workflow runs dependency installation, TypeScript type-checking, tests, and the production build on pushes to `main` and the feature branch, and on pull requests targeting `main`.

## macOS desktop app

The Electron wrapper runs the existing React/Express application locally; it does not require a hosted server. The desktop backend binds to localhost only. Your jobs, profile, CV text, and application records are stored in the macOS application-data directory, separately from the installed app, so app updates do not overwrite them.

Build a macOS installer on a Mac:

```bash
npm install
npm run desktop:build
```

The installer is written to `release/`. Open the generated `.dmg`, drag **Job Agent** into Applications, then launch it like any other Mac app. To create an unpacked app for a quick test, run `npm run desktop:dir`.

The first local build downloads Electron and its packaging tools. A locally built app is not code-signed or notarized unless you configure an Apple Developer ID certificate; macOS may therefore show a Gatekeeper warning when opening it. This is expected for an unsigned personal build. Distribution to other people should use Developer ID signing and notarization.

## Daily search automation

The repository includes `.github/workflows/daily-search.yml`. Once the workflow is on the default branch, GitHub Actions schedules a daily request at **13:00 UTC (16:00 in Jeddah, Saudi Arabia)**. It can also be started manually from the Actions tab.

The workflow calls:

```http
POST /api/cron/run
Authorization: Bearer <JOB_AGENT_CRON_SECRET>
```

The endpoint checks the Bearer token using a timing-safe comparison, then runs source synchronization and the jury deliberation.

### Required configuration

Configure the following in **GitHub → Settings → Secrets and variables → Actions**:

| Secret | Value |
|---|---|
| `APP_URL` | Base URL of the deployed app, for example `https://your-app.example.com`, without a trailing slash. |
| `JOB_AGENT_CRON_SECRET` | A long random secret used to authorize the scheduled request. |

Also set `JOB_AGENT_CRON_SECRET` as an environment variable in the deployed application. The value must match the GitHub Actions secret exactly. Never put the real value in this README, source code, or a committed `.env` file.

For example, generate a secret locally with:

```bash
openssl rand -hex 32
```

The daily workflow **does not send the email digest**. It refreshes job sources and runs jury selection; email delivery remains a separate feature/configuration. Merging the workflow does not deploy the application or configure these secrets automatically.

## Tests and quality checks

Run the checks locally:

```bash
npm run lint
npm run test
npm run build
```

GitHub Actions runs the same checks through `.github/workflows/quality.yml`.

The automated tests cover sponsorship language classification, source authenticity, role exclusions, remote-country eligibility, vacancy-page status, and freshness of the 24-hour listing check.

## Data and security notes

- The hosted/development server creates/uses `data/jobs.db`. The desktop app stores `jobs.db` under Electron's per-user application-data directory.
- The repository currently has a previously committed `data/jobs.db` file (and a SQLite journal file) in Git. The `.gitignore` rules prevent newly untracked database files from being added, but **do not remove files that Git already tracks or erase them from commit history**.
- The database contents have not been inspected as part of this README update. Before sharing or deploying this repository more widely, review the tracked database locally. If it contains CVs, personal details, application records, or credentials, remove the sensitive data from the repository and consider a history purge; rotate any credentials that may have been exposed.
- Keep API keys and cron secrets in environment variables or secret managers. Do not store them in source control.
- The new cron route is protected by its shared secret. This work is not a complete security audit of every existing Express API route.

## Current limitations

- The system does not independently confirm that a specific employer will sponsor a Pakistani national. Check nationality and right-to-work requirements in the actual vacancy or with the recruiter.
- The listing checker does not submit test applications, inspect recruiter systems, or guarantee that an application form is still accepting submissions.
- Unsupported job-board domains stay unverified and cannot become Daily Picks under the current strict rules.
- Accommodation, relocation, and flight extraction identifies text evidence only; it does not validate the benefit's monetary value or contractual terms.
- There is no reliable net-salary, tax, cost-of-living, or monthly-savings comparison yet.
- The scheduled workflow does not dispatch daily email digests.
- Firebase sync is optional and depends on the application's Firebase configuration. CV skill suggestions use the local parser and do not call an external AI service.

## License

No `LICENSE` file is currently present. The repository has not yet been released under an open-source license.
