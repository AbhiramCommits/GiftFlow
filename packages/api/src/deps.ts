import type { TokenVerifier } from './middleware/auth';
import type { Repo } from './repos/repo';

/** Injectable dependencies for the Express app. */
export interface AppDeps {
  repo: Repo;
  verifier: TokenVerifier;
  /** Agent triage service; wired in step 3. Optional so health-only boots work. */
  agentService?: AgentService;
}

/**
 * Structural interface for the triage service so the API can depend on it
 * without importing the agent package eagerly. Implemented in step 3.
 */
export interface AgentService {
  triageIssue(input: {
    issueId: string;
    orderId: string;
    ownerUid: string;
    text: string;
  }): Promise<{
    agentRunId: string;
    decision: string;
    escalated: boolean;
    issueStatus: string;
    orderStatus: string;
  }>;
  replayRun(runId: string): Promise<{
    runId: string;
    decisionChanged: boolean;
    originalDecision: string;
    replayedDecision: string;
    confidenceDelta: number;
    policyRuleIds: string[];
    steps: { node: string; inputSummary: string; outputSummary: string; ms: number }[];
  }>;
}
