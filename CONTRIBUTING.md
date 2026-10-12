# Contributing to GiftFlow

Thanks for helping improve GiftFlow. This document covers the workflows and quality bars for changing the repo.

## Getting set up

```bash
npm install
cp .env.example .env
npm run dev          # emulators + API + web
```

Run the full gate before opening a PR:

```bash
npm run lint && npm run typecheck && npm run build && npm test && npm run test:rules && npm run eval
```

## Commit convention

Use [Conventional Commits](https://www.conventionalcommits.org/). Prefixes in use: `feat`, `fix`, `chore`, `test`, `build`, `docs`, `refactor`, `perf`, `ci`.

```
feat(agent): add address-change tool
fix(api): scope issue lookup by ownerUid
test(rules): cover staff-only agentRuns access
```

Keep changes focused: one logical change per commit, and never commit secrets or service-account JSON.

## Branches and pull requests

- Branch from `main` and keep PRs small and reviewable.
- PRs must pass CI: `install → lint → typecheck → build → test (coverage) → test:rules → eval`.
- Describe the change, the motivation, and how you verified it. Include eval/coverage deltas if you touch the agent.

## Code review checklist

- The agent stays **pure**: all side effects go through injected `TriageDeps` handlers.
- Never trust a `uid` from the request body — always scope queries by the verified token.
- Every new request shape gets a **zod schema**; errors flow through the centralized handler.
- TypeScript `strict` (plus `noUncheckedIndexedAccess`); avoid `any` (comment if unavoidable).
- No secrets in the tree; `.env*` and credentials are git-ignored.
- New behavior has tests; coverage thresholds and eval floors stay meaningful (set just below measured values).

## How to add a new agent tool — step by step

1. **Pure logic first.** If the tool computes anything non-trivial (eligibility, pricing, policy), put it in a pure module like `packages/agent/src/tools/policy.ts` and return a **stable rule id** so decisions stay explainable. Unit-test the boundaries.
2. **Define the tool.** In `packages/agent/src/tools/tools.ts`, add a LangChain structured tool with a zod `schema` and a description. Wrap the call in the existing `tracked(...)` helper so its args, result and duration are recorded for replay.
3. **Call it from the graph.** Add the call in the `gather` node (or `act` for side effects) in `packages/agent/src/graph/triage.ts`, and fold its output into `evidence` and the decision logic in `packages/agent/src/graph/decide.ts`.
4. **Inject the dependency.** Extend the relevant interface in `packages/agent/src/types.ts` (e.g. `TriageDeps`) and implement it where deps are built.
5. **Wire persistence/effects in the API.** In `packages/api/src/services/agentService.ts`, provide the real sink (repo read, notification write, etc.). The agent itself must not import the repo.
6. **Test it.**
   - Unit: `packages/agent/src/__tests__/tools.test.ts`.
   - Graph: extend `packages/agent/src/__tests__/triage.test.ts` to assert the decision/escalation effect.
   - Replay: confirm `replayRun` stays deterministic against the recorded tool output.
7. **Add eval cases.** Add a few labeled cases to `data/eval/triage_cases.jsonl` covering the new tool and re-run `npm run eval`; update the regression floors only if the measured values legitimately move.
8. **Document it.** Update the agent section of `README.md` and the tool list.

## Reporting issues

Include the `requestId` from the API response or the relevant Cloud Logging line (`jsonPayload.requestId`), the model backend (`GIFTFLOW_MODEL`), and the agent run id when a triage decision is involved.
