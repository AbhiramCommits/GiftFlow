import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AgentRun } from '../api/types';
import { AgentRunDetail } from '../pages/ops/AgentRunDetail';
import { makeClient, renderWithProviders } from './utils';

const run: AgentRun = {
  id: 'r_1',
  ticketId: 'i_1',
  orderId: 'o_1',
  startedAt: '2025-01-01T00:00:00.000Z',
  finishedAt: '2025-01-01T00:00:00.500Z',
  steps: [
    { node: 'classify', inputSummary: 'text', outputSummary: 'never_arrived', ms: 2 },
    { node: 'gather', inputSummary: 'tools', outputSummary: 'evidence', ms: 3 },
    { node: 'decide', inputSummary: 'evidence', outputSummary: 'auto_refund_full', ms: 1 },
    { node: 'act', inputSummary: 'auto_refund_full', outputSummary: 'refund', ms: 1 },
  ],
  decision: 'auto_refund_full',
  confidence: 0.91,
  escalated: false,
  toolCalls: [
    { name: 'lookupOrder', args: { orderId: 'o_1' }, result: { status: 'shipped' }, durationMs: 1 },
  ],
  modelBackend: 'stub',
  classification: 'never_arrived',
  rationale: 'clear non-receipt',
  policyRuleIds: ['POLICY-FULL-NA-7'],
};

describe('agent run detail', () => {
  it('renders the node timeline, tool calls and cited policy rules', async () => {
    const client = makeClient({ getAgentRun: vi.fn().mockResolvedValue(run) });
    renderWithProviders(<AgentRunDetail />, {
      client,
      route: '/ops/agent-runs/r_1',
      path: '/ops/agent-runs/:id',
    });

    expect(await screen.findByTestId('run-timeline')).toBeInTheDocument();
    expect(screen.getByText('POLICY-FULL-NA-7')).toBeInTheDocument();
    expect(screen.getByText('lookupOrder')).toBeInTheDocument();
    expect(screen.getAllByText(/never_arrived/).length).toBeGreaterThan(0);
  });

  it('submits an override with the chosen decision and note', async () => {
    const overrideRun = vi.fn().mockResolvedValue({ run, issue: null, order: null });
    const client = makeClient({
      getAgentRun: vi.fn().mockResolvedValue(run),
      overrideRun,
    });
    renderWithProviders(<AgentRunDetail />, {
      client,
      route: '/ops/agent-runs/r_1',
      path: '/ops/agent-runs/:id',
    });

    await screen.findByTestId('run-timeline');
    await userEvent.selectOptions(screen.getByLabelText('Override decision'), 'cancel_order');
    await userEvent.type(screen.getByLabelText('Override note'), 'Customer asked to cancel.');
    await userEvent.click(screen.getByRole('button', { name: /Submit override/i }));

    await waitFor(() =>
      expect(overrideRun).toHaveBeenCalledWith('r_1', {
        decision: 'cancel_order',
        note: 'Customer asked to cancel.',
      }),
    );
    expect(await screen.findByText('Override recorded.')).toBeInTheDocument();
  });

  it('renders the replay diff', async () => {
    const client = makeClient({
      getAgentRun: vi.fn().mockResolvedValue(run),
      replayRun: vi.fn().mockResolvedValue({
        runId: 'r_1',
        decisionChanged: false,
        originalDecision: 'auto_refund_full',
        replayedDecision: 'auto_refund_full',
        confidenceDelta: 0,
        policyRuleIds: ['POLICY-FULL-NA-7'],
        steps: [],
      }),
    });
    renderWithProviders(<AgentRunDetail />, {
      client,
      route: '/ops/agent-runs/r_1',
      path: '/ops/agent-runs/:id',
    });

    await screen.findByTestId('run-timeline');
    await userEvent.click(screen.getByRole('button', { name: /Replay run/i }));

    expect(await screen.findByTestId('replay-result')).toHaveTextContent(/Decision changed: no/i);
  });
});
