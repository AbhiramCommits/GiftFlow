import { Router } from 'express';
import type { AppDeps } from '../deps';
import { NotFoundError } from '../domain/errors';
import {
  listIssuesQuerySchema,
  overrideBodySchema,
  type IssueStatus,
  type OverrideBody,
} from '../domain/schemas';
import { asyncHandler } from '../middleware/asyncHandler';
import { requireAuth, requireStaff } from '../middleware/auth';
import { pathParam } from '../middleware/params';
import { validateBody, validateQuery } from '../middleware/validate';
import { orderPatchForDecision } from '../services/decisions';
import { computeMetrics } from '../services/metricsService';

export function opsRouter(deps: AppDeps): Router {
  const router = Router();
  router.use(requireAuth(deps.verifier));
  router.use(requireStaff);

  router.get(
    '/issues',
    validateQuery(listIssuesQuerySchema),
    asyncHandler(async (_req, res) => {
      const { status, limit, cursor } = res.locals.query as {
        status?: IssueStatus;
        limit: number;
        cursor?: string;
      };
      const page = await deps.repo.listIssues({ status, limit, cursor });
      const runs = await deps.repo.listAgentRuns();
      const runById = new Map(runs.map((run) => [run.id, run]));
      const items = page.items.map((issue) => {
        const run = issue.agentRunId ? runById.get(issue.agentRunId) : undefined;
        return {
          ...issue,
          agentRun: run
            ? { decision: run.decision, confidence: run.confidence, escalated: run.escalated }
            : undefined,
        };
      });
      res.json({ ...page, items });
    }),
  );

  router.get(
    '/agent-runs/:id',
    asyncHandler(async (req, res) => {
      const run = await deps.repo.getAgentRun(pathParam(req, 'id'));
      if (!run) throw new NotFoundError('Agent run not found');
      res.json(run);
    }),
  );

  router.post(
    '/agent-runs/:id/replay',
    asyncHandler(async (req, res) => {
      if (!deps.agentService) throw new NotFoundError('Run replay is not enabled');
      const result = await deps.agentService.replayRun(pathParam(req, 'id'));
      res.json(result);
    }),
  );

  router.post(
    '/agent-runs/:id/override',
    validateBody(overrideBodySchema),
    asyncHandler(async (req, res) => {
      const staff = req.user!;
      const run = await deps.repo.getAgentRun(pathParam(req, 'id'));
      if (!run) throw new NotFoundError('Agent run not found');
      const body = req.body as OverrideBody;
      const updatedRun = await deps.repo.updateAgentRun(run.id, {
        overriddenBy: staff.uid,
        overrideDecision: body.decision,
        overrideNote: body.note,
      });
      const updatedIssue = await deps.repo.updateIssue(run.ticketId, { status: 'overridden' });
      const order = await deps.repo.getOrder(run.orderId);
      const updatedOrder =
        order &&
        (await deps.repo.updateOrder(order.id, orderPatchForDecision(order, body.decision)));
      res.json({ run: updatedRun, issue: updatedIssue, order: updatedOrder });
    }),
  );

  router.get(
    '/metrics',
    asyncHandler(async (_req, res) => {
      const [issues, runs] = await Promise.all([
        deps.repo.listAllIssues(),
        deps.repo.listAgentRuns(),
      ]);
      res.json(computeMetrics(issues, runs));
    }),
  );

  return router;
}
