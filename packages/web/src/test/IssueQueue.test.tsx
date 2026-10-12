import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { IssueTicket } from '../api/types';
import { IssueQueue } from '../pages/ops/IssueQueue';
import { makeClient, renderWithProviders } from './utils';

const issues: IssueTicket[] = [
  {
    id: 'i_esc',
    orderId: 'o_1',
    ownerUid: 'u_1',
    text: 'The package never arrived.',
    channel: 'web',
    createdAt: '2025-01-03T00:00:00.000Z',
    status: 'escalated',
    agentRunId: 'r_1',
    agentRun: { decision: 'escalate_to_human', confidence: 0.5, escalated: true },
  },
  {
    id: 'i_auto',
    orderId: 'o_2',
    ownerUid: 'u_1',
    text: 'The item arrived damaged.',
    channel: 'web',
    createdAt: '2025-01-02T00:00:00.000Z',
    status: 'auto_resolved',
    agentRunId: 'r_2',
    agentRun: { decision: 'auto_refund_partial', confidence: 0.85, escalated: false },
  },
];

describe('ops issue queue', () => {
  it('renders issues with confidence badges and review links', async () => {
    const client = makeClient({ listIssues: vi.fn().mockResolvedValue({ items: issues }) });
    renderWithProviders(<IssueQueue />, { client });

    expect(await screen.findByText('The package never arrived.')).toBeInTheDocument();
    expect(screen.getByText('The item arrived damaged.')).toBeInTheDocument();
    expect(screen.getAllByText('Review run')).toHaveLength(2);
    // confidence badge for the 0.85 run
    expect(screen.getByText('0.85')).toBeInTheDocument();
  });

  it('re-queries with the status filter and narrows the table', async () => {
    const listIssues = vi.fn((options?: { status?: string }) =>
      Promise.resolve({
        items: options?.status ? issues.filter((issue) => issue.status === options.status) : issues,
      }),
    );
    const client = makeClient({ listIssues });
    renderWithProviders(<IssueQueue />, { client });

    await screen.findByText('The package never arrived.');

    await userEvent.selectOptions(screen.getByLabelText('Filter by status'), 'escalated');

    await waitFor(() =>
      expect(listIssues).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'escalated' })),
    );
    await waitFor(() =>
      expect(screen.queryByText('The item arrived damaged.')).not.toBeInTheDocument(),
    );
    expect(screen.getByText('The package never arrived.')).toBeInTheDocument();
  });
});
