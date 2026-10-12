import { useQuery } from '@tanstack/react-query';
import { useApi } from '../../api/ApiContext';
import { formatPercent } from '../../utils/format';

export function Metrics(): JSX.Element {
  const api = useApi();
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['metrics'],
    queryFn: () => api.getMetrics(),
  });

  if (isLoading) return <p className="muted">Loading metrics…</p>;
  if (isError || !data) {
    return <p className="error">{error instanceof Error ? error.message : 'Failed to load'}</p>;
  }

  const cards = [
    { label: 'Issues', value: String(data.totalIssues) },
    { label: 'Agent runs', value: String(data.totalAgentRuns) },
    { label: 'Auto-resolution rate', value: formatPercent(data.autoResolutionRate) },
    { label: 'Escalation rate', value: formatPercent(data.escalationRate) },
    { label: 'Override rate', value: formatPercent(data.overrideRate) },
    { label: 'Mean confidence', value: data.meanConfidence.toFixed(2) },
    { label: 'Latency p50', value: `${data.latencyMs.p50} ms` },
    { label: 'Latency p95', value: `${data.latencyMs.p95} ms` },
  ];

  return (
    <div>
      <h2>Metrics</h2>
      <div className="metric-grid">
        {cards.map((card) => (
          <div className="metric-card" key={card.label} data-testid={`metric-${card.label}`}>
            <div className="metric-value">{card.value}</div>
            <div className="metric-label">{card.label}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <h3>Issues by status</h3>
        <table className="table">
          <tbody>
            {Object.entries(data.issueCounts).map(([status, count]) => (
              <tr key={status}>
                <td>{status}</td>
                <td>{count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
