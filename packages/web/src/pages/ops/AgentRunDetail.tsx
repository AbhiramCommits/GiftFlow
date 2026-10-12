import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../../api/ApiContext';
import type { AgentDecision, ReplayResult } from '../../api/types';
import { ConfidenceBadge, decisionLabel } from '../../components/StatusBadge';
import { formatDateTime } from '../../utils/format';

const DECISIONS: AgentDecision[] = [
  'auto_refund_full',
  'auto_refund_partial',
  'reship',
  'send_tracking_update',
  'cancel_order',
  'escalate_to_human',
  'request_more_info',
];

function pretty(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function AgentRunDetail(): JSX.Element {
  const { id = '' } = useParams();
  const api = useApi();
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<AgentDecision>('escalate_to_human');
  const [note, setNote] = useState('');
  const [replay, setReplay] = useState<ReplayResult | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const runQuery = useQuery({
    queryKey: ['agent-run', id],
    queryFn: () => api.getAgentRun(id),
    enabled: Boolean(id),
  });

  const replayMutation = useMutation({
    mutationFn: () => api.replayRun(id),
    onSuccess: (result) => setReplay(result),
    onError: (err) => setError(err instanceof Error ? err.message : 'Replay failed'),
  });

  const overrideMutation = useMutation({
    mutationFn: () => api.overrideRun(id, { decision, note }),
    onSuccess: () => {
      setSaved(true);
      setError('');
      void queryClient.invalidateQueries({ queryKey: ['agent-run', id] });
      void queryClient.invalidateQueries({ queryKey: ['ops-issues'] });
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'Override failed'),
  });

  if (runQuery.isLoading) return <p className="muted">Loading run…</p>;
  if (runQuery.isError || !runQuery.data) return <p className="error">Run not found.</p>;

  const run = runQuery.data;
  const finalDecision = run.overrideDecision ?? run.decision;

  return (
    <div>
      <Link to="/ops" className="linklike">
        ← Back to queue
      </Link>
      <div className="row space-between">
        <h2>Agent run {run.id.slice(0, 8)}</h2>
        <div className="row">
          <span className="badge">{run.modelBackend}</span>
          <ConfidenceBadge confidence={run.confidence} />
          {run.escalated && <span className="badge badge-issue-escalated">escalated</span>}
          {run.overriddenBy && <span className="badge badge-issue-overridden">overridden</span>}
        </div>
      </div>

      <div className="card">
        <p>
          <strong>Classification:</strong> {run.classification ?? 'n/a'} ·{' '}
          <strong>Decision:</strong> {decisionLabel(finalDecision)} ·{' '}
          <strong>Started:</strong> {formatDateTime(run.startedAt)} ·{' '}
          <strong>Duration:</strong>{' '}
          {Math.max(0, Date.parse(run.finishedAt) - Date.parse(run.startedAt))} ms
        </p>
        {run.policyRuleIds.length > 0 && (
          <p>
            <strong>Cited policy rules:</strong>{' '}
            {run.policyRuleIds.map((rule) => (
              <span key={rule} className="badge badge-policy">
                {rule}
              </span>
            ))}
          </p>
        )}
        {run.rationale && <p className="muted">{run.rationale}</p>}
      </div>

      <div className="card">
        <h3>Node timeline</h3>
        <ol className="timeline vertical" data-testid="run-timeline">
          {run.steps.map((step, index) => (
            <li key={`${step.node}-${index}`}>
              <div className="row space-between">
                <strong>{step.node}</strong>
                <span className="muted">{step.ms} ms</span>
              </div>
              <div className="muted">in: {step.inputSummary}</div>
              <div className="muted">out: {step.outputSummary}</div>
            </li>
          ))}
        </ol>
      </div>

      <div className="card">
        <h3>Tool calls</h3>
        <table className="table">
          <thead>
            <tr>
              <th>Tool</th>
              <th>Args</th>
              <th>Result</th>
              <th>ms</th>
            </tr>
          </thead>
          <tbody>
            {run.toolCalls.map((call, index) => (
              <tr key={`${call.name}-${index}`}>
                <td>{call.name}</td>
                <td>
                  <code>{pretty(call.args)}</code>
                </td>
                <td>
                  <code>{pretty(call.result)}</code>
                </td>
                <td>{call.durationMs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <div className="row space-between">
          <h3>Replay</h3>
          <button
            type="button"
            className="button"
            onClick={() => replayMutation.mutate()}
            disabled={replayMutation.isPending}
          >
            {replayMutation.isPending ? 'Replaying…' : 'Replay run'}
          </button>
        </div>
        {replay && (
          <div data-testid="replay-result">
            <p>
              Decision changed: <strong>{replay.decisionChanged ? 'yes' : 'no'}</strong> ·{' '}
              {decisionLabel(replay.originalDecision)} → {decisionLabel(replay.replayedDecision)} ·
              confidence Δ {replay.confidenceDelta}
            </p>
            {replay.policyRuleIds.length > 0 && (
              <p className="muted">Rules: {replay.policyRuleIds.join(', ')}</p>
            )}
          </div>
        )}
      </div>

      <div className="card">
        <h3>Override decision</h3>
        <div className="form">
          <label>
            Decision
            <select
              aria-label="Override decision"
              value={decision}
              onChange={(e) => setDecision(e.target.value as AgentDecision)}
            >
              {DECISIONS.map((option) => (
                <option key={option} value={option}>
                  {decisionLabel(option)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Note
            <textarea
              aria-label="Override note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Why are you overriding the agent?"
            />
          </label>
          {error && <p className="error">{error}</p>}
          {saved && <p className="success">Override recorded.</p>}
          <button
            type="button"
            className="button"
            disabled={overrideMutation.isPending || note.trim().length === 0}
            onClick={() => overrideMutation.mutate()}
          >
            {overrideMutation.isPending ? 'Saving…' : 'Submit override'}
          </button>
        </div>
      </div>
    </div>
  );
}
