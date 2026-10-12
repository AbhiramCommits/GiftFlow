import type { AgentRun, IssueStatus, IssueTicket } from '../domain/schemas';

export interface MetricsResult {
  totalIssues: number;
  issueCounts: Record<IssueStatus, number>;
  totalAgentRuns: number;
  autoResolutionRate: number;
  escalationRate: number;
  overrideRate: number;
  meanConfidence: number;
  latencyMs: { p50: number; p95: number };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  const idx = Math.min(Math.max(rank, 0), sorted.length - 1);
  return sorted[idx] ?? 0;
}

function round(value: number, dp = 4): number {
  const factor = 10 ** dp;
  return Math.round(value * factor) / factor;
}

/** Pure metrics computation over persisted issues and agent runs. */
export function computeMetrics(issues: IssueTicket[], runs: AgentRun[]): MetricsResult {
  const issueCounts: Record<IssueStatus, number> = {
    open: 0,
    auto_resolved: 0,
    escalated: 0,
    overridden: 0,
  };
  for (const issue of issues) {
    issueCounts[issue.status] += 1;
  }
  const totalIssues = issues.length;

  const durations = runs
    .map((run) => Date.parse(run.finishedAt) - Date.parse(run.startedAt))
    .filter((d) => Number.isFinite(d) && d >= 0)
    .sort((a, b) => a - b);

  const meanConfidence =
    runs.length === 0 ? 0 : runs.reduce((sum, run) => sum + run.confidence, 0) / runs.length;

  return {
    totalIssues,
    issueCounts,
    totalAgentRuns: runs.length,
    autoResolutionRate: totalIssues === 0 ? 0 : round(issueCounts.auto_resolved / totalIssues),
    escalationRate: totalIssues === 0 ? 0 : round(issueCounts.escalated / totalIssues),
    overrideRate: totalIssues === 0 ? 0 : round(issueCounts.overridden / totalIssues),
    meanConfidence: round(meanConfidence),
    latencyMs: {
      p50: round(percentile(durations, 50), 2),
      p95: round(percentile(durations, 95), 2),
    },
  };
}
