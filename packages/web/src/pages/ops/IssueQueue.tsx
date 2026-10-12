import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useApi } from '../../api/ApiContext';
import type { IssueStatus } from '../../api/types';
import { ConfidenceBadge, IssueStatusBadge, decisionLabel } from '../../components/StatusBadge';
import { formatDateTime } from '../../utils/format';

const FILTERS: (IssueStatus | 'all')[] = ['all', 'open', 'auto_resolved', 'escalated', 'overridden'];

export function IssueQueue(): JSX.Element {
  const api = useApi();
  const [status, setStatus] = useState<IssueStatus | 'all'>('all');

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['ops-issues', status],
    queryFn: () => api.listIssues({ status: status === 'all' ? undefined : status, limit: 50 }),
  });

  const items = data?.items ?? [];

  return (
    <div>
      <div className="row space-between">
        <h2>Issue queue</h2>
        <label className="inline-field">
          Status
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value as IssueStatus | 'all')}
          >
            {FILTERS.map((filter) => (
              <option key={filter} value={filter}>
                {filter}
              </option>
            ))}
          </select>
        </label>
      </div>

      {isLoading && <p className="muted">Loading issues…</p>}
      {isError && <p className="error">{error instanceof Error ? error.message : 'Failed'}</p>}
      {data && items.length === 0 && <p className="muted">No issues match this filter.</p>}

      {items.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th>Issue</th>
              <th>Status</th>
              <th>Decision</th>
              <th>Confidence</th>
              <th>Created</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((issue) => (
              <tr key={issue.id} data-testid={`issue-row-${issue.id}`}>
                <td className="truncate" title={issue.text}>
                  {issue.text}
                </td>
                <td>
                  <IssueStatusBadge status={issue.status} />
                </td>
                <td>{issue.agentRun ? decisionLabel(issue.agentRun.decision) : '—'}</td>
                <td>
                  {issue.agentRun ? <ConfidenceBadge confidence={issue.agentRun.confidence} /> : '—'}
                </td>
                <td>{formatDateTime(issue.createdAt)}</td>
                <td>
                  {issue.agentRunId ? (
                    <Link to={`/ops/agent-runs/${issue.agentRunId}`}>Review run</Link>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
