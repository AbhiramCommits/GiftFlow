# GiftFlow

**GiftFlow** is a full-stack gifting e-commerce app plus an internal operations console. Customers send gifts and report problems; an autonomous **LangGraph triage agent** classifies each issue, calls typed tools, applies a deterministic refund/reship policy, and either acts or escalates. Staff review every agent run step by step, replay it, and override the decision.

Built on the "Fern" stack: **Firebase** (Auth + Firestore) + **Express** + **React** + **Node.js**, with a **LangGraph** agent and Google Cloud deployment config (Cloud Run + Firebase Hosting + Cloud Build).

---

## Architecture

```
                         ┌───────────────────────────────┐
                         │         Firebase Hosting       │
                         │   React 18 + TS + Vite SPA     │
                         └───────────────┬───────────────┘
             /api/** rewrite  ───────────┤ static assets
                                         ▼
                         ┌───────────────────────────────┐
                         │     Cloud Run (Express API)    │
                         │  middleware → routes → service │
                         └───────┬────────────────┬───────┘
                                 │                │
                    firebase-admin SDK      LangGraph agent
                                 │                │
                    ┌────────────▼─────┐  ┌───────▼──────────────┐
                    │     Firestore    │  │   Triage graph       │
                    │   Firebase Auth  │  │ classify → gather →  │
                    │  users / orders  │  │ decide → act|escalate│
                    │  issues/runs/... │  │ tools: lookupOrder,  │
                    └──────────────────┘  │ getShipmentStatus,   │
                                          │ checkRefundEligibility│
                                          │ notifyCustomer       │
                                          └──────────────────────┘
```

### Workspaces

| Workspace | What lives there |
| --- | --- |
| `packages/api` | Express 4 app factory (`createApp`), Firebase Auth verification, zod domain schemas, repo layer (Firestore + in-memory), REST routes, agent service, pino logging |
| `packages/agent` | Standalone LangGraph triage agent: graph nodes, typed tools, refund policy engine, stub + OpenAI model backends, replay |
| `packages/web` | React consumer flow + staff ops console, typed API client, Firebase Auth, React Query, client-side validation |
| `scripts/` | `seed.ts`, `dev-bootstrap.ts`, `eval.ts` evaluation harness |
| `data/eval/` | `triage_cases.jsonl` — 140 hand-labeled triage cases |
| `deploy/` | Cloud Run + Cloud Build runbook |

### Agent graph

```
START → classify → gather → decide ──(escalated?)──┬─▶ escalate → END
                                                    └─▶ act → END
```

- **classify** — labels the issue as one of `late_delivery`, `damaged_item`, `wrong_item`, `never_arrived`, `cancel_request`, `address_change`, `billing_question`, `other`, with a confidence. Uses the stub (deterministic keyword/feature model) or OpenAI, selected by `GIFTFLOW_MODEL`.
- **gather** — calls the typed LangChain tools (`lookupOrder`, `getShipmentStatus`, `checkRefundEligibility`, `notifyCustomer`) and records every call's args, result and duration.
- **decide** — maps the label + policy eligibility to a decision: `auto_refund_full`, `auto_refund_partial`, `reship`, `send_tracking_update`, `cancel_order`, `escalate_to_human`, `request_more_info`.
- **escalate** (conditional) — reached when **confidence < `CONFIDENCE_THRESHOLD`**, the refund **exceeds `AUTO_APPROVE_CENTS`**, or the policy returns ineligible / the intents contradict (e.g. "never arrived" + "wrong item"). Sets `escalated=true`, `decision=escalate_to_human`, notifies the customer a specialist will review.
- **act** — applies the decision through injected side-effect handlers (`refund`, `reship`, `cancel`, `sendTrackingUpdate`, `notify`) so the agent stays pure and the API owns persistence.

### Data model

| Collection | Key fields |
| --- | --- |
| `users` | `uid`, `email`, `displayName` |
| `orders` | `id`, `ownerUid`, recipient, `occasion`, `items[]`, `totalCents`, `status`, `createdAt`, `deliveredAt?`, `carrier?`, `trackingNumber?` |
| `issues` | `id`, `orderId`, `ownerUid`, `text`, `channel`, `createdAt`, `status`, `agentRunId?` |
| `agentRuns` | `id`, `ticketId`, `orderId`, `startedAt`, `finishedAt`, `steps[]`, `decision`, `confidence`, `escalated`, `toolCalls[]`, `modelBackend`, `classification`, `rationale`, `policyRuleIds[]`, override fields |
| `notifications` | `id`, `orderId`, `template`, `vars`, `createdAt` (server-written; no email is sent) |

Composite indexes: `orders(ownerUid asc, createdAt desc)`, `issues(status asc, createdAt desc)`, `agentRuns(ticketId asc, startedAt desc)`.

### Firestore security rules

Deny-everything by default. `users`: self read/write, staff read. `orders`: owner or staff read, owner create, owner/staff update. `issues`: owner or staff read, owner create, staff update. `agentRuns`: **staff only** (they contain internal reasoning). `notifications`: client writes denied, owner/staff read.

---

## How to run

### Prerequisites

- Node.js 20+ and npm 10+
- Java 11+ (only for the Firestore emulator / rules tests)
- Optional: Docker (container build), Firebase CLI (`npm i -g firebase-tools` is already a dev dependency)

### Install and configure

```bash
npm install
cp .env.example .env
```

Everything runs offline with `GIFTFLOW_MODEL=stub` (the default) — no OpenAI key required.

### Local dev (emulators + API + web)

```bash
npm run dev
```

This runs the Firebase Auth + Firestore emulators, the API (`http://localhost:8080`) and Vite (`http://localhost:5173`) together. In another terminal, seed data and create the staff user:

```bash
npm run seed            # writes data/seed.json, or the emulator when it is up
npm run bootstrap       # staff@giftflow.example / staffpass123 (+ a customer user)
```

Sign up as a customer, send a gift, report a problem, then sign in as staff (`staff@giftflow.example` / `staffpass123`) to open `/ops`, inspect the run, replay it, and override it.

### Tests, eval, quality gates

```bash
npm run lint
npm run typecheck
npm run build
npm test           # unit + integration + component tests with coverage
npm run test:rules # Firestore security rules against the emulator
npm run eval       # agent evaluation + regression floors
```

### Docker

```bash
docker build -f packages/api/Dockerfile -t giftflow-api:local .
docker run --rm -p 8080:8080 -e GIFTFLOW_MODEL=stub giftflow-api:local
curl -s http://localhost:8080/healthz
```

For Google Cloud provisioning and deploy, see [`deploy/README.md`](deploy/README.md).

---

## Terminal transcripts

### `npm run eval`

```
GiftFlow triage evaluation (model=stub, threshold=0.65)
  classification accuracy : 0.9071
  decision accuracy       : 0.9143
  escalation precision    : 0.8136
  escalation recall       : 0.9796
  false-auto-action rate  : 0.0071 (1)
  latency p50/p95 (ms)    : 1.325 / 2.406

  threshold sweep (auto-resolution rate vs false-auto-action rate):
    t=0.4  autoResolved=0.607  falseAuto=0.021  escalationRecall=0.939
    t=0.5  autoResolved=0.607  falseAuto=0.021  escalationRecall=0.939
    t=0.65  autoResolved=0.579  falseAuto=0.007  escalationRecall=0.980
    t=0.8  autoResolved=0.443  falseAuto=0.007  escalationRecall=0.980

  reports written: reports/eval-results.json, reports/EVAL.md

All regression floors passed.
```

### `npm test` (summary; React Router future-flag warnings elided)

```
> @giftflow/agent@1.0.0 test
 ✓ src/__tests__/stubClassifier.test.ts (19 tests)
 ✓ src/__tests__/retry.test.ts (4 tests)
 ✓ src/__tests__/policy.test.ts (5 tests)
 ✓ src/__tests__/tools.test.ts (4 tests)
 ✓ src/__tests__/replay.test.ts (3 tests)
 ✓ src/__tests__/triage.test.ts (14 tests)
 Test Files  6 passed (6)
      Tests  49 passed (49)
=============================== Coverage summary ===============================
Statements   : 87.08% ( 789/906 )
Branches     : 76.08% ( 175/230 )
Functions    : 91.66% ( 66/72 )
Lines        : 87.08% ( 789/906 )

> @giftflow/api@1.0.0 test
 ✓ src/__tests__/api.smoke.test.ts (18 tests)
 ✓ src/__tests__/agentWiring.test.ts (2 tests)
 Test Files  2 passed (2)
      Tests  20 passed (20)
=============================== Coverage summary ===============================
Statements   : 86.88% ( 775/892 )
Branches     : 62.79% ( 108/172 )
Functions    : 81.81% ( 54/66 )
Lines        : 86.88% ( 775/892 )

> @giftflow/web@1.0.0 test
 ✓ src/test/Guard.test.tsx (2 tests)
 ✓ src/test/IssueQueue.test.tsx (2 tests)
 ✓ src/test/AgentRunDetail.test.tsx (3 tests)
 ✓ src/test/OrderDetail.test.tsx (2 tests)
 ✓ src/test/SendGift.test.tsx (3 tests)
 Test Files  5 passed (5)
      Tests  12 passed (12)
=============================== Coverage summary ===============================
Statements   : 60% ( 702/1170 )
Branches     : 76.07% ( 124/163 )
Functions    : 64.7% ( 44/68 )
Lines        : 60% ( 702/1170 )
```

---

## Results

All figures below were **measured in this build**. The agent eval uses the deterministic stub backend over 140 labeled cases (`data/eval/triage_cases.jsonl`); full detail is committed in `reports/EVAL.md` and `reports/eval-results.json`.

| Metric | Value |
| --- | --- |
| Triage cases (N) | **140** |
| Classification accuracy | **0.9071** |
| Decision accuracy | **0.9143** |
| Escalation precision | **0.8136** |
| Escalation recall | **0.9796** |
| False-auto-action count / rate | **1 / 0.0071** |
| Mean confidence when correct | **0.8273** |
| Mean confidence when incorrect | **0.3500** |
| Median confidence when correct | **0.9300** |
| Median confidence when incorrect | **0.3500** |
| Agent latency p50 / p95 (stub) | **1.325 ms / 2.406 ms** |

### Per-label precision / recall / F1

| label | support | precision | recall | F1 |
| --- | --- | --- | --- | --- |
| late_delivery | 20 | 1.000 | 0.850 | 0.919 |
| damaged_item | 21 | 1.000 | 0.905 | 0.950 |
| wrong_item | 16 | 1.000 | 0.875 | 0.933 |
| never_arrived | 22 | 1.000 | 0.909 | 0.952 |
| cancel_request | 15 | 1.000 | 0.933 | 0.966 |
| address_change | 16 | 1.000 | 0.938 | 0.968 |
| billing_question | 18 | 1.000 | 0.889 | 0.941 |
| other | 12 | 0.480 | 1.000 | 0.649 |

Confusion-matrix highlights: the 13 classification errors are all **indirectly-phrased** cases (e.g. *"I paid for express but it's crawling along"*) that the keyword stub maps to `other`; those `other` predictions are exactly what drives the lower `other` precision (0.48). Every one of them then escalates, which is why escalation recall is very high.

### Escalation safety

| truePositives | falsePositives | trueNegatives | falseNegatives |
| --- | --- | --- | --- |
| 48 | 11 | 80 | 1 |

The single **false auto-action** (`shouldEscalate=true` but the agent auto-acted) is `c119` — *"I want to cancel and also change the address."* — where the agent chose `request_more_info` instead of escalating. It is the only unsafe automation in 140 cases (0.71%).

### Confidence-threshold sweep

| threshold | auto-resolution rate | false-auto-action rate | escalation recall |
| --- | --- | --- | --- |
| 0.40 | 0.607 | 0.021 | 0.939 |
| 0.50 | 0.607 | 0.021 | 0.939 |
| 0.65 (default) | 0.579 | 0.007 | 0.980 |
| 0.80 | 0.443 | 0.007 | 0.980 |

Raising the bar trades automation for safety: auto-resolution falls from ~61% to ~44% while false auto-actions drop and escalation recall rises to 0.98. The default 0.65 sits at a knee where unsafe automation is under 1%.

### Tests and coverage

| Package | Test files | Tests | Line | Branch | Function | Statement |
| --- | --- | --- | --- | --- | --- | --- |
| `@giftflow/agent` | 6 | 49 | 87.08% | 76.08% | 91.66% | 87.08% |
| `@giftflow/api` | 2 | 20 | 86.88% | 62.79% | 81.81% | 86.88% |
| `@giftflow/web` | 5 | 12 | 60.00% | 76.07% | 64.70% | 60.00% |
| Firestore rules | 1 | 6 | n/a | n/a | n/a | n/a |

**87 tests total** (81 unit/integration/component + 6 security-rules).

### Container

| Metric | Value |
| --- | --- |
| Docker image size | **460 MB** (`node:20-slim`, non-root, pruned to API deps) |
| `/healthz` cold response (local container) | HTTP 200 in **~2 ms**; process reports `uptimeSec` 0.63 s at first probe |
| API `/healthz` test latency | 0.5–5 ms per request in the request log |

---

## Limitations and next steps

- **The stub is a keyword/feature classifier, not an LLM.** It is honest: it scores only the raw issue text against hand-written phrase families and never sees the dataset labels. Its recall on deliberately indirect phrasing is the main source of the 13 classification misses; those cases escalate rather than auto-act, so the safety impact is limited. It is not a substitute for a real model on long-tail language.
- **Side effects are simulated.** `refund`/`reship`/`cancel` write notification records; there is no payment-gateway or fulfilment integration. The agent is pure and injectable so a real integration is a small adapter.
- **Nothing is deployed live.** All GCP/Firebase config is committed and validated, but no project was provisioned in this build.
- **The eval set is English-only, single-turn, and 140 cases.** It is large enough to catch regressions, not to certify production accuracy.
- **Next steps:** swap in a function-calling LLM tool loop behind the same `TriageChatModel` interface; add a money-movement audit trail with idempotency keys; add billing/identity checks for `billing_question`; broaden the eval with adversarial and multi-turn cases; add a feedback loop that turns staff overrides into labeled examples.

---

## Engineering practices

- **Commits:** conventional commits (`chore:`, `feat:`, `test:`, `build:`, `docs:`). One logical change per commit.
- **CI gates** (`.github/workflows/ci.yml`, Node 20 + Java 17): `npm ci` → `lint` → `typecheck` → `build` → `test` (coverage thresholds enforced) → `test:rules` (Firestore emulator via `firebase emulators:exec`) → `eval` (stub, regression floors enforced). Eval results and coverage summaries are uploaded as artifacts.
- **Quality bars:** TypeScript `strict` everywhere (plus `noUncheckedIndexedAccess`); no `any` in committed code except where unavoidable and commented; coverage thresholds and eval floors are set just below the measured values so CI catches regressions.
- **Code review:** keep the agent pure and injected (`TriageDeps`); never trust a `uid` from the request body (always scope by the verified token); add a zod schema for any new request shape; never commit secrets (`.env*` and service-account JSON are git-ignored).
- **How to add a new agent tool** (also in [`CONTRIBUTING.md`](CONTRIBUTING.md)): define it in `packages/agent/src/tools/tools.ts` with a zod schema; keep deterministic logic in a pure module (like `policy.ts`) and return a stable rule id; record it through the injected recorder; add a unit test in `packages/agent/src/__tests__/tools.test.ts` and a graph-level assertion; if it needs persistence, wire the sink in `packages/api/src/services/agentService.ts`.

## License

MIT — see [`LICENSE`](LICENSE).
