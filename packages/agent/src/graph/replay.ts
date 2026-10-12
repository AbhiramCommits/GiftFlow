import { decide } from './decide';
import {
  CLASSIFICATION_LABELS,
  DEFAULT_POLICY,
  type ClassificationLabel,
  type Decision,
  type Eligibility,
  type OrderView,
  type PolicyConfig,
  type ShipmentStatus,
  type StepRecord,
  type ToolCallRecord,
} from '../types';

export interface ReplayableRun {
  id: string;
  decision: Decision;
  confidence: number;
  classification?: string;
  toolCalls: ToolCallRecord[];
  policy?: PolicyConfig;
}

export interface ReplayResult {
  runId: string;
  decisionChanged: boolean;
  originalDecision: Decision;
  replayedDecision: Decision;
  originalConfidence: number;
  replayedConfidence: number;
  confidenceDelta: number;
  classification: ClassificationLabel;
  policyRuleIds: string[];
  steps: StepRecord[];
}

function findCall(run: ReplayableRun, name: string): unknown {
  return run.toolCalls.find((call) => call.name === name)?.result ?? null;
}

/**
 * Re-executes a stored run deterministically against its recorded tool outputs.
 * No model or network call is made: classification and confidence are taken
 * from the run, and the decision is recomputed from the persisted evidence. If
 * the decision logic or policy changed, the diff surfaces here.
 */
export function replayRun(run: ReplayableRun): ReplayResult {
  const started = Date.now();
  const steps: StepRecord[] = [];
  const order = findCall(run, 'lookupOrder') as OrderView | null;
  const shipment = findCall(run, 'getShipmentStatus') as ShipmentStatus | null;
  const eligibility = findCall(run, 'checkRefundEligibility') as Eligibility | null;
  const classification: ClassificationLabel = (CLASSIFICATION_LABELS as string[]).includes(
    String(run.classification),
  )
    ? (run.classification as ClassificationLabel)
    : 'other';
  const policy = { ...DEFAULT_POLICY, ...run.policy };

  if (!order || !eligibility) {
    steps.push({
      node: 'replay',
      inputSummary: 'recorded tool outputs',
      outputSummary: 'insufficient evidence -> escalate_to_human',
      ms: Date.now() - started,
    });
    return {
      runId: run.id,
      decisionChanged: run.decision !== 'escalate_to_human',
      originalDecision: run.decision,
      replayedDecision: 'escalate_to_human',
      originalConfidence: run.confidence,
      replayedConfidence: run.confidence,
      confidenceDelta: 0,
      classification,
      policyRuleIds: [],
      steps,
    };
  }

  const shipmentSafe: ShipmentStatus = shipment ?? {
    carrier: order.carrier ?? 'unknown',
    trackingNumber: order.trackingNumber ?? 'unknown',
    lastScanAt: null,
    daysLate: order.daysLate ?? 0,
  };

  const result = decide({
    label: classification,
    confidence: run.confidence,
    order,
    shipment: shipmentSafe,
    eligibility,
    policy,
  });

  steps.push({
    node: 'replay',
    inputSummary: `classification=${classification}, recordedToolCalls=${run.toolCalls.length}`,
    outputSummary: result.decision,
    ms: Date.now() - started,
  });

  return {
    runId: run.id,
    decisionChanged: result.decision !== run.decision,
    originalDecision: run.decision,
    replayedDecision: result.decision,
    originalConfidence: run.confidence,
    replayedConfidence: run.confidence,
    confidenceDelta: 0,
    classification,
    policyRuleIds: result.policyRuleIds,
    steps,
  };
}
