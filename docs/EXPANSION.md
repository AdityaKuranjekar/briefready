# AWS Expansion Plan

> **PLAN, NOT DEPLOYED.** Today BriefReady runs on Cloudflare Workers and Durable Objects. The prototype files in [infra/aws](../infra/aws/README.md) have run on one computer only and have never been deployed to AWS. Nothing in this document is live.

This document explains why Cloudflare is enough today, what signals would trigger a move to AWS, and how the full AWS architecture would work when we grow.

## Why Cloudflare is enough now

Today's architecture ([ARCHITECTURE.md](ARCHITECTURE.md)) fits on one Cloudflare Worker with static assets and two Durable Object classes (`FixedWindowCounter` and `ProjectRoom`):

- Static pages and fonts are served without waking the Worker.
- Every AI read passes a per-network rate limit, exact window counters and a daily spend cap (`AI_DAILY_BUDGET_USD`).
- If any limit is hit or the model fails, the browser falls back to local rules at once, so no queue is needed to keep the site usable.
- There are no always-on servers to patch or pay for while traffic is low.

## Signals that would make us move

Every move trigger below ties to a real limit in [SCALING.md](SCALING.md) or a gap in [SECURITY.md](SECURITY.md):

| Signal | Limit in SCALING.md or SECURITY.md | First step on Cloudflare | When to move to AWS |
|---|---|---|---|
| Daily Worker requests near 100,000, or visitors see 429 / error 1027 | Free plan cap: 100,000 Worker requests a day | Move to Workers Paid | Traffic, compliance or multi-service needs outgrow Workers Paid |
| Rules or parsing hit CPU errors on long messages | Free plan cap: 10 ms CPU a request (rules on 6,000 chars took 35.3 ms locally) | Workers Paid or faster rules | Server work needs larger memory, longer runtime or native tools |
| Counter writes hit 100,000 rows a day or bursts fail on one counter object | Free plan cap: 100,000 rows a day; soft limit ~1,000 req/s per Durable Object | Workers Paid, then split shared counters | High burst traffic needs managed horizontal storage (DynamoDB) |
| Need reliable async email, reminders or multi-day client workflows | Outbox, queue and DLQ deferred in `SCALING.md` until automatic sends grow | Keep simple Durable Object alarms | State changes and client emails must never disagree (transactional outbox + SQS + SES) |
| Enterprise clients require data stored and processed in India | `SECURITY.md` notes no choice of data region today | Not guaranteed on current Cloudflare plan | Pin storage, queues, logs and compute to `ap-south-1` (Mumbai) |
| Need zone-level WAF, DDoS controls and private audit trails | `THREATS.md` notes `*.workers.dev` has no zone firewall rules | Custom domain with Cloudflare WAF | Need full AWS IAM, KMS, WAF and CloudWatch compliance stack |

## Target AWS design (PLAN, NOT DEPLOYED)

```mermaid
flowchart LR
  subgraph gh[GitHub Actions]
    CI[CI and Deploy via OIDC]
  end

  subgraph edge[Edge]
    WAF[AWS WAF] --> CF[Amazon CloudFront]
  end

  subgraph region[AWS ap-south-1 Mumbai]
    S3[(Amazon S3: static assets)]
    API[AWS Lambda: API and MCP]
    WORK[AWS Lambda: mail and reminder worker]
    DDB[(Amazon DynamoDB: counters, projects, outbox)]
    SQS[[Amazon SQS + DLQ]]
    EB[Amazon EventBridge]
    SM[AWS Secrets Manager]
    SES[Amazon SES]
    CW[Amazon CloudWatch: logs, metrics, alarms]
  end

  User[Browser or MCP client] --> WAF
  CF -- static files via OAC --> S3
  CF -- /api/* and /mcp --> API
  API --- DDB
  API --> SQS
  API --> SM
  API -- masked text --> AI[Google Gemini / Adaption]
  EB -- schedule --> WORK
  SQS --> WORK
  WORK --- DDB
  WORK --> SM
  WORK --> SES
  API -. structured logs .-> CW
  WORK -. structured logs .-> CW
  CI -- OIDC IAM role --> S3
  CI -- OIDC IAM role --> API
  CI -- OIDC IAM role --> WORK
```

## What replaces each Cloudflare part

| Today on Cloudflare | Target on AWS | Status in `infra/aws` |
|---|---|---|
| Static assets (`dist/`) and `public/_headers` | Private S3 bucket via CloudFront Origin Access Control (OAC) and a CloudFront Response Headers Policy | Currently served from the Lambda container in `infra/aws/server.mjs`; split to S3 for production |
| Worker (`src/server/worker.ts`, `src/server/handle.ts`) | Lambda container image behind CloudFront | Core `/api/extract` and `/api/health` prototyped in `infra/aws/server.mjs` and `infra/aws/Dockerfile` |
| Workers `API_LIMIT` binding (60/min per network) | AWS WAF rate-based rule on CloudFront (blocks floods before Lambda runs), plus DynamoDB fallback | Not in `infra/aws/main.tf` yet |
| Durable Object `FixedWindowCounter` (`src/server/counter.ts`) | DynamoDB `briefready-counters` table with conditional `UpdateItem` and TTL | Prototyped in `infra/aws/main.tf` and `infra/aws/server.mjs` |
| Durable Object `ProjectRoom` (`src/server/projects.ts`) | DynamoDB projects table with versioned conditional writes, TTL, SQS and EventBridge | Not ported yet |
| Worker secrets (`wrangler secret`) | AWS Secrets Manager fetched at cold start and cached in memory | Currently a Terraform variable in `infra/aws/main.tf`; move to Secrets Manager before any deploy |
| Resend (`src/server/mail.ts`) | Amazon SES (production access outside the sandbox) | Only sender identity in `infra/aws/main.tf`; mail sender not wired |
| Worker logs (Cloudflare dashboard) | CloudWatch Logs, metric filters and alarms | Basic 14-day log group in `infra/aws/main.tf`; alarms not added |
| Manual `wrangler deploy` with API token | GitHub Actions OIDC assuming a scoped AWS IAM deploy role | Not built yet |

## How the client loop storage moves

Today `ProjectRoom` (`src/server/projects.ts`) runs one single-threaded Durable Object per project ID. Its in-memory queue (`inTurn`) ensures an owner action and a client reply never race, and an alarm deletes the room after at most 14 days.

On AWS:

1. **Table shape:** Store each project in a DynamoDB table (`briefready-projects`, partition key `projectId`) with a monotonic integer `version` attribute and an `expiresAt` epoch timestamp for DynamoDB TTL (at most 14 days).
2. **No lost updates:** Every state transition uses a conditional write (`version = :expected`). If two requests race, the second fails with `ConditionalCheckFailedException` and the API returns HTTP 409 (`out-of-date`), matching `src/server/projects.ts`.
3. **Hard expiry on read:** DynamoDB TTL deletes items asynchronously, so every read checks `expiresAt > now` and treats expired rooms as gone even before TTL sweeps them.
4. **Reliable email (outbox + SQS + DLQ):** When a state change must send a client email, the API writes the project update and an outbox record in one `TransactWriteItems` call (or publishes via DynamoDB Streams to SQS). The mail worker reads from SQS, sends via SES, and marks the send done. Repeated failures move to a dead-letter queue (DLQ) for inspection instead of silently disappearing.
5. **Reminders:** An EventBridge rule triggers the reminder worker on a schedule to check rooms due for a reminder, keeping the same per-day email caps enforced in `src/server/projects.ts`.
6. **Zero-downtime data transition:** Client rooms live at most 14 days. No historical database migration is needed: new rooms open on AWS while existing Cloudflare rooms finish and expire naturally over 14 days.

## Regions and data in India

- **Primary region:** `ap-south-1` (Mumbai), matching the default in `infra/aws/main.tf`.
- **Optional disaster-recovery region:** `ap-south-2` (Hyderabad) if multi-region failover within India is required later.
- **What stays in India:** DynamoDB tables, S3 buckets, SQS queues, Lambda functions, Secrets Manager, SES and CloudWatch Logs all live in `ap-south-1`.
- **Honest limits:** CloudFront terminates TLS at the nearest global edge location (including Indian edge sites), and AWS requires CloudFront WAF Web ACLs and ACM certificates to be defined in `us-east-1` control plane resources. External AI providers (Google Gemini, Adaption) still process masked text under their own regional terms unless an India-hosted model endpoint is added later.

## Security

- **Private origins:** S3 is private behind CloudFront OAC. Lambda Function URLs use IAM auth with CloudFront OAC (upgrading from the static `ORIGIN_SECRET` header in `infra/aws/main.tf`).
- **Edge protection:** AWS WAF on CloudFront enforces per-IP rate limits, blocks oversized bodies and applies AWS managed common rules before Lambda is invoked.
- **Secrets:** Move `GEMINI_API_KEY`, `ADAPTION_API_KEY`, webhook/hashing salts and any future keys into Secrets Manager. Never store keys in Terraform state or plain Lambda environment variables.
- **Least privilege:** Separate IAM execution roles for the API Lambda and the async mail/reminder worker, each scoped to its exact DynamoDB table, SQS queue and secret ARNs.
- **Encryption:** TLS 1.2+ in transit; AWS KMS / server-side encryption at rest for DynamoDB, S3, SQS, Secrets Manager and CloudWatch Logs.
- **Browser headers:** CloudFront Response Headers Policy sets CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` and `Strict-Transport-Security`.
- **CI deploys:** GitHub Actions authenticates to AWS via OIDC with short-lived tokens restricted to this repository and the target environment. No long-lived AWS access keys are stored in GitHub.
- **Content-free logs:** Keep the exact logging contract tested by `ops/drills.mjs`: never log client messages, keys or raw IP addresses.

## Observability

- **Structured logs:** One JSON log line per request in CloudWatch Logs (14-day retention, matching `infra/aws/main.tf`) with request ID, `outcome`, latency, attempts, model, prompt version, tokens and estimated cost.
- **Metrics:** CloudWatch Embedded Metric Format (EMF) or metric filters tracking `outcome` counts (`rate-limited`, `spend-ceiling`, `unavailable`, `timeout`, `too-many-requests`), p50/p95/p99 latency and estimated daily AI spend.
- **Alarms:** CloudWatch Alarms alerting on Lambda 5xx errors, Lambda throttles, DynamoDB throttles, SQS DLQ message count above zero, SES bounce/complaint rate and daily AI spend threshold.
- **Tracing:** Add AWS X-Ray / OpenTelemetry only once a request crosses three or more services (API -> DynamoDB -> SQS -> SES worker), matching [SCALING.md](SCALING.md).

## Backup and recovery

- **Counters (`briefready-counters`):** Ephemeral rate and budget windows. No backup needed; if cleared, windows start fresh.
- **Client rooms (`briefready-projects`):** Enable DynamoDB Point-in-Time Recovery (PITR) once real client links run on AWS.
- **Static assets and compute:** Reproducible from Git and immutable ECR image tags. Enable S3 versioning so a bad frontend release rolls back cleanly.
- **Infrastructure state:** Store Terraform state in a private, encrypted, versioned S3 bucket with state locking.
- **Verification:** Run `ops/smoke.mjs` after every deploy or rollback, matching [RUNBOOK.md](RUNBOOK.md).

## Rollout in phases (with a way back)

| Phase | What happens | Way back |
|---|---|---|
| 0. Finish and stage | Port client loop to DynamoDB, move secrets to Secrets Manager, add S3 static origin, WAF, SQS/SES worker, CloudWatch alarms and OIDC deploy. Deploy to a staging domain and run `ops/smoke.mjs`, `ops/drills.mjs` and load tests. | Destroy staging stack. Cloudflare is untouched. |
| 1. Parallel live check | Run AWS on a secondary hostname with SES out of sandbox. Verify real Gemini latency, WAF rules, alarms and headers. | Keep all user traffic on Cloudflare. |
| 2. Weighted DNS cutover | Route a small share of traffic to CloudFront via DNS. Watch CloudWatch errors, latency, throttles and spend. | Shift DNS weight back to Cloudflare in minutes. |
| 3. Full cutover and drain | Route all new traffic to AWS. Keep the Cloudflare Worker online for 14 days so existing `ProjectRoom` client links finish cleanly, then retire Cloudflare. | Shift DNS back to Cloudflare if a major defect appears before the 14-day drain ends. |

## Cost controls

Nothing in this plan has been priced or measured on AWS. Every service below is **to be priced** for `ap-south-1` before any deploy, using the official AWS pricing pages:

- Amazon CloudFront: to be priced ([CloudFront pricing](https://aws.amazon.com/cloudfront/pricing/))
- AWS WAF: to be priced ([WAF pricing](https://aws.amazon.com/waf/pricing/))
- AWS Lambda: to be priced ([Lambda pricing](https://aws.amazon.com/lambda/pricing/))
- Amazon DynamoDB: to be priced ([DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/))
- Amazon SQS: to be priced ([SQS pricing](https://aws.amazon.com/sqs/pricing/))
- Amazon S3: to be priced ([S3 pricing](https://aws.amazon.com/s3/pricing/))
- Amazon SES: to be priced ([SES pricing](https://aws.amazon.com/ses/pricing/))
- AWS Secrets Manager: to be priced ([Secrets Manager pricing](https://aws.amazon.com/secrets-manager/pricing/))
- Amazon EventBridge: to be priced ([EventBridge pricing](https://aws.amazon.com/eventbridge/pricing/))
- Amazon CloudWatch: to be priced ([CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/))

Hard caps to enforce before going live:

1. **Lambda concurrency ceiling:** Keep `reserved_concurrent_executions` set (as in `infra/aws/main.tf`) so a flood cannot scale compute without bound.
2. **Edge rate limiting:** Block floods in AWS WAF before they trigger Lambda or DynamoDB.
3. **App AI caps:** Keep the per-network caps, shared hourly/daily caps, `AI_DAILY_BUDGET_USD` and `AI_OFF` kill switch.
4. **Bounded storage and logs:** Enforce DynamoDB TTL on counters and 14-day client rooms, and cap CloudWatch log retention at 14 days.
5. **Billing alerts:** Set AWS Budgets alerts on total account spend and per-service spikes, alongside Google Cloud Billing alerts for Gemini.
