import { Annotation } from '@langchain/langgraph';
import type {
  Classification,
  Decision,
  Eligibility,
  Evidence,
  OrderView,
  ShipmentStatus,
  StepRecord,
  Ticket,
  ToolCallRecord,
} from '../types';

/** Graph state. Array fields use concat reducers; scalars take the latest value. */
export const TriageState = Annotation.Root({
  ticket: Annotation<Ticket>(),
  order: Annotation<OrderView | null>({ default: () => null, reducer: (_a, b) => b }),
  shipment: Annotation<ShipmentStatus | null>({ default: () => null, reducer: (_a, b) => b }),
  eligibility: Annotation<Eligibility | null>({ default: () => null, reducer: (_a, b) => b }),
  classification: Annotation<Classification | null>({ default: () => null, reducer: (_a, b) => b }),
  toolCalls: Annotation<ToolCallRecord[]>({ default: () => [], reducer: (a, b) => a.concat(b) }),
  evidence: Annotation<Evidence[]>({ default: () => [], reducer: (a, b) => a.concat(b) }),
  decision: Annotation<Decision | null>({ default: () => null, reducer: (_a, b) => b }),
  confidence: Annotation<number>({ default: () => 0, reducer: (_a, b) => b }),
  escalated: Annotation<boolean>({ default: () => false, reducer: (_a, b) => b }),
  rationale: Annotation<string>({ default: () => '', reducer: (_a, b) => b }),
  policyRuleIds: Annotation<string[]>({ default: () => [], reducer: (a, b) => a.concat(b) }),
  steps: Annotation<StepRecord[]>({ default: () => [], reducer: (a, b) => a.concat(b) }),
  notes: Annotation<string[]>({ default: () => [], reducer: (a, b) => a.concat(b) }),
});

export type TriageStateType = typeof TriageState.State;
