# CloudWise

**Summary:** Compare cloud service models, monthly costs, and autoscaling for your workload.

CloudWise is a deployable planning dashboard for a college hackathon. Enter users, a 24-hour requests-per-second (RPS) profile, storage, transfer, operating system, and campus residency constraints to get deterministic cost estimates, model recommendations, and a scale simulation.

All rates in the calculator are the fictional rates specified for this project. Results are estimates, not cloud provider quotes.

## Features

- Validated workload form with 24 independently editable hourly RPS values.
- Deterministic `POST /api/estimate` calculation for IaaS on-demand, reserved IaaS, PaaS, SaaS, and on-premise.
- Explanations for IaaS/PaaS/SaaS and public/hybrid/private deployment recommendations. The current rules recommend public or hybrid deployment; private deployment is not selected by the current input set.
- 24-hour autoscaling simulation with hourly required and actual instances, utilization, capacity breaches, unused capacity, and fixed-peak comparison.
- Detailed monthly cost breakdown, calculation assumptions, responsive charts, and accessible loading/error/empty states.
- Saved and shareable scenarios, plus side-by-side comparison of two saved scenarios.
- Neon/PostgreSQL persistence when `DATABASE_URL` is configured; local JSON-file fallback only when it is absent or empty.
- `GET /health` and `GET /api/health` report the hackathon submission fields and check scenario database availability.

## Architecture

```mermaid
flowchart LR
  User[Browser dashboard] --> Next[Next.js App Router on Vercel]
  Next --> UI[React + TypeScript + Tailwind]
  UI --> Charts[Recharts visualizations]
  UI --> EstimateAPI[POST /api/estimate]
  UI --> ScenarioAPI[GET / POST /api/scenarios]
  UI --> HealthAPI[GET /api/health]
  EstimateAPI --> Engine[Validated deterministic estimate engine]
  ScenarioAPI --> Engine
  ScenarioAPI --> Choice{DATABASE_URL set?}
  Choice -->|Yes| Postgres[(Neon or Supabase PostgreSQL)]
  Choice -->|No| Local[.data/scenarios.json local demo storage]
  Migration[db:migrate script] --> Postgres
```

### Service models

- **IaaS** supplies virtual machines and OS control. CloudWise selects the lowest-cost combination of fictional VM tiers that covers the peak RPS.
- **PaaS** supplies managed application instances. It fits managed-runtime workloads and is also used to demonstrate autoscaling.
- **SaaS** is modeled as a per-user subscription. The recommendation treats SaaS as a fit for smaller, standard-OS workloads; validate that a real SaaS product meets the application's needs.
- Deployment guidance is **public cloud** when residency is not constrained, and **hybrid cloud** for campus residency, custom OS, or a very large user base. The supplied form does not capture the controls needed to recommend a fully private deployment.

### Rate card and calculation notes

| Option | Rate and capacity |
|---|---|
| IaaS Small | 2 vCPU, 4 GB RAM, ₹4/hour, 100 RPS |
| IaaS Medium | 4 vCPU, 8 GB RAM, ₹8/hour, 200 RPS |
| IaaS Large | 8 vCPU, 16 GB RAM, ₹16/hour, 400 RPS |
| Reserved IaaS | 40% off VM compute; 720 billed hours/month |
| PaaS | ₹6/hour/instance, 150 RPS per instance |
| SaaS | ₹150/user/month |
| On-premise | ₹2,40,000 Large VM amortized over 36 months, plus ₹3,000/month maintenance and power |
| Shared rates | Storage ₹2/GB/month; data transfer out ₹5/GB |

Compute is estimated at peak load for 720 hours/month, except SaaS (per user) and the stated on-premise amortization. The same storage and outbound transfer rates are added to each option. Reserved discount only reduces VM compute. IaaS VM fleet ties choose the lower total provisioned capacity. PaaS cost comparison uses peak instance count, while the separate hourly simulator applies a one-hour scale-up delay and immediate scale-down.

On-premise capacity is modeled as at least one Large VM, with one additional Large VM for each additional 400 RPS of peak demand. Its ₹2,40,000 amortization and ₹3,000/month maintenance/power are applied per Large VM.

Autoscaling targets 70% utilization, so the hourly target count is `max(1, ceil(hourly RPS / 105))`. Each instance serves at most 150 RPS. Hour one starts with one instance; in later hours, scale-up can use the previous hour's target count. A breach is demand above actual instance capacity, not merely above the 70% target. Unused capacity is reported as instance-hour equivalents. Fixed-peak provisioning holds the peak 70%-target instance count for all 24 hours.

Taxes, backups, support, application efficiency, provider-specific discounts, private connectivity, and regulatory implementation costs are outside this fictional rate card.

## Requirements

- Node.js 18.17+ and npm.
- Optional: a PostgreSQL database and connection string (Neon or Supabase recommended).

## Exact local setup

```bash
npm install
cp .env.example .env.local
```

Leave `DATABASE_URL` empty to use local demo persistence. To use Neon, configure the connection string as described below and apply the schema before starting the app:

```bash
npm run db:migrate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Scenario data without a database is written to `.data/scenarios.json` and is ignored by git. It persists across local server restarts but is not shared across machines or deployments.

The application does not create or alter PostgreSQL tables while serving requests. Apply versioned SQL migrations with `npm run db:migrate`. If a database is configured but unreachable or not migrated, scenario operations fail explicitly and `/api/health` reports `503`; CloudWise does not switch to the local file.

## Neon PostgreSQL setup

1. Create a Neon project and database. In Neon’s connection details, select the pooled connection option for serverless deployments.
2. Copy the PostgreSQL connection string into `.env.local` as `DATABASE_URL`. Keep it server-only: never use a `NEXT_PUBLIC_` prefix, commit it, or paste it into client-side code.
3. Apply the schema and migration ledger:

   ```bash
   npm run db:migrate
   ```

   The command loads `.env.local`, verifies database connectivity, then applies ordered SQL files from `db/migrations/`. It is safe to rerun; applied migration names are recorded in `cloudwise_schema_migrations`.
4. Start the application with `npm run dev`. Confirm `/api/health` returns HTTP `200` and `"storage": "postgresql"`, then save and reopen a scenario to exercise create/list/get.
5. In Vercel, configure `DATABASE_URL` in the project’s server environment settings. Run `npm run db:migrate` from a trusted local/CI environment against that database before deployment. Do not print the connection string in CI logs.

`cloudwise_scenarios` stores a text UUID primary key, name, database timestamp, and the complete validated workload and estimate as JSONB. A descending timestamp index supports the scenario list. There is no delete endpoint because the current UI does not offer scenario deletion.

## Environment variables

| Variable | Required | Description |
|---|---:|---|
| `DATABASE_URL` | No | Server-only Neon/PostgreSQL connection string. If absent or empty, CloudWise identifies and uses local demo-file persistence; if configured but invalid/unavailable, database operations fail rather than falling back. |
| `HEALTH_ROLL_NO` | For submission | Roll number returned by the health endpoints. |
| `VERCEL_GIT_COMMIT_SHA` | No | Commit SHA returned by the health endpoints; Vercel provides this for deployments. |

Copy `.env.example` to `.env.local` for local work. For Vercel, add `DATABASE_URL` in the project environment-variable settings. The variable is accessed only by server-side modules and migration tooling; it is not exposed to browser code.

## API

### `POST /api/estimate`

Accepts JSON with exactly 24 hourly sustained RPS values. Numeric values must be non-negative; users must be at least one.

Request:

```bash
curl -X POST http://localhost:3000/api/estimate \
  -H 'Content-Type: application/json' \
  -d '{
    "expectedUsers": 100,
    "trafficProfile": [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    "storageGb": 10,
    "monthlyTransferGb": 20,
    "operatingSystem": "linux",
    "campusResidency": false
  }'
```

Representative response shape (long text fields and hourly rows are abbreviated here; the API returns all complete values):

```json
{
  "generatedAt": "2026-01-01T00:00:00.000Z",
  "input": {
    "expectedUsers": 100,
    "trafficProfile": [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    "storageGb": 10,
    "monthlyTransferGb": 20,
    "operatingSystem": "linux",
    "campusResidency": false
  },
  "peakRequestsPerSecond": 0,
  "averageRequestsPerSecond": 0,
  "recommendation": {
    "serviceModel": "SaaS",
    "deploymentModel": "Public cloud",
    "serviceModelReason": "For a modest Linux-compatible workload without a dedicated OS requirement, a ready-to-use SaaS service is the simplest operating model. Confirm that a suitable product exists before adopting it.",
    "deploymentModelReason": "No campus-only data constraint was specified, so public cloud is the simplest deployment with elastic capacity and no infrastructure purchase.",
    "additionalReasons": ["..."]
  },
  "costs": [
    { "id": "iaasOnDemand", "name": "IaaS on-demand", "totalMonthly": 3000, "computeMonthly": 2880, "storageMonthly": 20, "transferMonthly": 100, "assumptions": ["..."] },
    { "id": "iaasReserved", "name": "IaaS reserved", "totalMonthly": 1848, "computeMonthly": 1728, "storageMonthly": 20, "transferMonthly": 100, "assumptions": ["..."] },
    { "id": "paas", "name": "PaaS", "totalMonthly": 4440, "computeMonthly": 4320, "storageMonthly": 20, "transferMonthly": 100, "assumptions": ["..."] },
    { "id": "saas", "name": "SaaS", "totalMonthly": 15120, "computeMonthly": 15000, "storageMonthly": 20, "transferMonthly": 100, "assumptions": ["..."] },
    { "id": "onPremise", "name": "On-premise", "totalMonthly": 9786.67, "computeMonthly": 9666.67, "storageMonthly": 20, "transferMonthly": 100, "assumptions": ["..."] }
  ],
  "autoscaling": {
    "instanceCapacityRps": 150,
    "targetUtilizationPercent": 70,
    "slaBreachHours": 0,
    "overProvisionedInstanceHours": 24,
    "autoscaledInstanceHours": 24,
    "fixedPeakInstances": 1,
    "fixedPeakInstanceHours": 24,
    "instanceHoursSaved": 0,
    "hourly": [
      { "hour": "00:00", "demandRps": 0, "requiredInstances": 1, "actualInstances": 1, "utilizationPercent": 0 }
    ]
  },
  "methodology": ["..."]
}
```

Invalid JSON or invalid input returns HTTP `400` with an `error` and, for schema errors, `details`. Schema bounds: users `1..10,000,000`, each traffic value `0..100,000`, storage and transfer `0..10,000,000`.

### `GET /health` and `GET /api/health`

Both routes use the same PostgreSQL health check and return the same response. On a healthy check:

```json
{
  "status": "ok",
  "roll_no": "your-roll-number",
  "problem": "CloudWise",
  "commit": "vercel-git-commit-sha",
  "service": "CloudWise",
  "storage": "local demo file",
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

`roll_no` comes from `HEALTH_ROLL_NO`; `commit` comes from Vercel's `VERCEL_GIT_COMMIT_SHA`. If either variable is unset, its response value is an empty string. A database failure returns HTTP `503` with `status: "degraded"`; neither route exposes the database connection string.

### Scenario endpoints

- `GET /api/scenarios` returns up to 100 saved scenarios and storage mode.
- `POST /api/scenarios` accepts `{ "name": "Baseline", "input": { ...workload fields... }, "estimate": { ... } }`. The estimate is recomputed server-side from validated input before saving; the server does not trust a client-supplied result. Returns `201` and the saved record.
- `GET /api/scenarios/{id}` returns one scenario for loading a share link. Unknown IDs return `404`.
- Database/storage errors return `500` and are logged server-side. A failed database write is never reported as a successful save, and CloudWise does not silently switch to local storage when a configured database fails. `/api/health` returns `503` if the configured database or required scenario table is unavailable.

## Deploy on free tiers

1. Push this project to a Git provider.
2. Create a free Neon PostgreSQL project and obtain its pooled connection string.
3. Import the repository in Vercel and add `DATABASE_URL` to the required server environments.
4. Run `npm run db:migrate` from a trusted environment against the target database, then deploy with the default Next.js build settings.
5. Check `/api/health`, calculate an estimate, and save/reopen a scenario to verify database access.
6. Keep the database credentials server-only. Configure separate database projects or credentials for preview and production deployments if needed.

Vercel and PostgreSQL free tiers have provider-specific execution, storage, connection, and bandwidth limits that can change. Monitor those quotas and use the providers' current pricing pages before a public launch. The no-database file fallback is for local development/demo only; Vercel function filesystems are ephemeral and must not be used as production persistence.

## Scaling the architecture to 800 concurrent users

- The estimate engine is deterministic, stateless, and computationally small; it can execute independently in horizontally scaled Next.js route handlers. No per-user session state is held in the server process.
- Use Vercel's serverless/edge request distribution for the Next.js front end and API. Keep route handlers in the Node runtime for PostgreSQL access, and use the database provider's pooled/serverless connection endpoint to avoid one direct connection per invocation.
- Add request limits and abuse protection at the edge, cap accepted input sizes (already bounded by the schema), and avoid database writes for calculations. Scenario reads are bounded to 100 results.
- At higher sustained volumes, load-test concurrent reads/writes, monitor function concurrency and database connection/compute quotas, then scale the database plan or introduce a queue/cache where measured bottlenecks justify them. Free tiers are suitable for demos, not a guarantee of 800 concurrent users.
- The autoscaling simulator models application instances mathematically; it does not provision actual cloud compute. Real autoscaling, regional availability, database pooling, backups, observability, and security controls must be configured separately.

## AI tool usage declaration template

> We used **[AI tool/model and version]** to assist with **[planning, implementation, debugging, documentation, or tests]**. Team members reviewed, tested, and take responsibility for the submitted code. No confidential credentials or private user data were provided to the AI tool. **[Add institution-specific disclosure details.]**

## Scripts

```bash
npm run dev       # local development server
npm run lint      # Next.js ESLint checks
npm run typecheck # TypeScript check
npm test          # scenario API persistence and comparison regression test
npm run db:migrate # apply pending PostgreSQL schema migrations
npm run build     # production build
npm start         # serve the production build
```
