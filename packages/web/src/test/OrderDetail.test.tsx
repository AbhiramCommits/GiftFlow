import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Order, ReportIssueResult } from '../api/types';
import { OrderDetail } from '../pages/OrderDetail';
import { makeClient, renderWithProviders } from './utils';

const order: Order = {
  id: 'o_1',
  ownerUid: 'u_1',
  recipientName: 'Jordan',
  recipientEmail: 'jordan@example.com',
  occasion: 'birthday',
  items: [{ sku: 'GFT-COFFEE', name: 'Artisan Coffee Sampler', qty: 1, priceCents: 3499 }],
  totalCents: 3499,
  status: 'shipped',
  createdAt: '2025-01-01T00:00:00.000Z',
  carrier: 'UPS',
  trackingNumber: '1Z-1',
};

describe('issue report flow', () => {
  it('submits a report and shows the agent outcome in plain language', async () => {
    const result: ReportIssueResult = {
      issueId: 'i_1',
      agentRunId: 'r_1',
      decision: 'auto_refund_full',
      escalated: false,
    };
    const client = makeClient({
      getOrder: vi.fn().mockResolvedValue(order),
      reportIssue: vi.fn().mockResolvedValue(result),
    });
    renderWithProviders(<OrderDetail />, { client, route: '/orders/o_1', path: '/orders/:id' });

    expect(await screen.findByRole('heading', { name: /Order for Jordan/i })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Report a problem' }));
    await userEvent.type(
      screen.getByLabelText('Describe the problem'),
      'My gift never arrived at all.',
    );
    await userEvent.click(screen.getByRole('button', { name: /Submit report/i }));

    const outcome = await screen.findByTestId('issue-outcome');
    expect(outcome).toHaveTextContent(/full refund/i);
    expect(client.reportIssue).toHaveBeenCalledWith('o_1', { text: 'My gift never arrived at all.' });
  });

  it('tells the customer a specialist is reviewing when the agent escalates', async () => {
    const client = makeClient({
      getOrder: vi.fn().mockResolvedValue(order),
      reportIssue: vi.fn().mockResolvedValue({
        issueId: 'i_2',
        agentRunId: 'r_2',
        decision: 'escalate_to_human',
        escalated: true,
      } satisfies ReportIssueResult),
    });
    renderWithProviders(<OrderDetail />, { client, route: '/orders/o_1', path: '/orders/:id' });

    await screen.findByRole('heading', { name: /Order for Jordan/i });
    await userEvent.click(screen.getByRole('button', { name: 'Report a problem' }));
    await userEvent.type(screen.getByLabelText('Describe the problem'), 'Something is wrong here.');
    await userEvent.click(screen.getByRole('button', { name: /Submit report/i }));

    expect(await screen.findByTestId('issue-outcome')).toHaveTextContent(/specialist is reviewing/i);
  });
});
