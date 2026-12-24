import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { AppDeps } from '../deps';
import { CATALOG } from '../domain/catalog';
import { NotFoundError } from '../domain/errors';
import {
  createIssueBodySchema,
  createOrderBodySchema,
  listOrdersQuerySchema,
  type CreateIssueBody,
  type CreateOrderBody,
  type IssueTicket,
  type Order,
} from '../domain/schemas';
import { asyncHandler } from '../middleware/asyncHandler';
import { requireAuth } from '../middleware/auth';
import { pathParam } from '../middleware/params';
import { validateBody, validateQuery } from '../middleware/validate';
import { orderPatchForDecision } from '../services/decisions';

export function ordersRouter(deps: AppDeps): Router {
  const router = Router();
  router.use(requireAuth(deps.verifier));

  router.post(
    '/',
    validateBody(createOrderBodySchema),
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const body = req.body as CreateOrderBody;
      const items = body.items.map(({ sku, qty }) => ({ sku, qty, ...CATALOG[sku]! }));
      const totalCents = items.reduce((sum, item) => sum + item.qty * item.priceCents, 0);
      const order: Order = {
        id: randomUUID(),
        ownerUid: user.uid,
        recipientName: body.recipientName,
        recipientEmail: body.recipientEmail,
        occasion: body.occasion,
        items,
        totalCents,
        status: 'created',
        createdAt: new Date().toISOString(),
      };
      await deps.repo.createOrder(order);
      res.status(201).json(order);
    }),
  );

  router.get(
    '/',
    validateQuery(listOrdersQuerySchema),
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const { limit, cursor } = res.locals.query as { limit: number; cursor?: string };
      const page = await deps.repo.listOrdersByOwner(user.uid, { limit, cursor });
      res.json(page);
    }),
  );

  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const order = await deps.repo.getOrder(pathParam(req, 'id'));
      if (!order || (order.ownerUid !== user.uid && user.role !== 'staff')) {
        throw new NotFoundError('Order not found');
      }
      res.json(order);
    }),
  );

  router.post(
    '/:id/issues',
    validateBody(createIssueBodySchema),
    asyncHandler(async (req, res) => {
      const user = req.user!;
      const order = await deps.repo.getOrder(pathParam(req, 'id'));
      if (!order || (order.ownerUid !== user.uid && user.role !== 'staff')) {
        throw new NotFoundError('Order not found');
      }
      const body = req.body as CreateIssueBody;
      const issue: IssueTicket = {
        id: randomUUID(),
        orderId: order.id,
        ownerUid: order.ownerUid,
        text: body.text,
        channel: body.channel,
        createdAt: new Date().toISOString(),
        status: 'open',
      };
      await deps.repo.createIssue(issue);
      await deps.repo.updateOrder(order.id, orderPatchForDecision(order, 'escalate_to_human'));

      if (deps.agentService) {
        const result = await deps.agentService.triageIssue({
          issueId: issue.id,
          orderId: order.id,
          ownerUid: order.ownerUid,
          text: issue.text,
        });
        res.status(201).json({
          issueId: issue.id,
          agentRunId: result.agentRunId,
          decision: result.decision,
          escalated: result.escalated,
        });
        return;
      }

      res.status(201).json(issue);
    }),
  );

  return router;
}
