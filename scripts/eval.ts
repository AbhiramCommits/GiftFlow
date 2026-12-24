import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { z } from 'zod';
import {
  CLASSIFICATION_LABELS,
  createModelFromEnv,
  runTriage,
  type ClassificationLabel,
  type Decision,
  type OrderView,
  type TriageChatModel,
  type TriageDeps,
} from '../packages/agent/src/index';

const CASE_PATH = resolve(__dirname, '../data/eval/triage_cases.jsonl');
const RESULTS_PATH = resolve(__dirname, '../reports/eval-results.json');
const REPORT_PATH = resolve(__dirname, '../reports/EVAL.md');

const NOW = new Date('2025-06-01T00:00:00.000Z');
const DAY_MS = 86_400_000;
const AUTO_APPROVE_CENTS = 7500;
const DEFAULT_THRESHOLD = 0.65;
const SWEEP_THRESHOLDS = [0.4, 0.5, 0.65, 0.8];

// Regression floors. Set just below the values measured on the committed set
// (stub backend, 140 cases) so CI catches regressions without flaking.
const FLOORS = {
  classificationAccuracy: 0.87,
  decisionAccuracy: 0.88,
  escalationRecall: 0.93,
  maxFalseAutoActionRate: 0.03,
};

const DECISIONS = [
  'auto_refund_full',
  'auto_refund_partial',
  'reship',
  'send_tracking_update',
  'cancel_order',
  'escalate_to_human',
  'request_more_info',
] as const;

const caseSchema = z.object({
  id: z.string(),
  issueText: z.string(),
  orderFixture: z.object({
    status: z.enum([
      'created',
      'paid',
      'shipped',
      'delivered',
      'issue_open',
      'refunded',
      'cancelled',
    ]),
    deliveredDaysAgo: z.number().nullable(),
    daysLate: z.number(),
    totalCents: z.number(),
    carrier: z.string().nullable(),
  }),
  expectedLabel: z.enum(CLASSIFICATION_LABELS as [ClassificationLabel, ...ClassificationLabel[]]),
  expectedDecision: z.enum(DECISIONS as unknown as [Decision, ...Decision[]]),
  shouldEscalate: z.boolean(),
  notes: z.string().optional(),
});

type EvalCase = z.infer<typeof caseSchema>;

interface CaseResult {
  id: string;
  expectedLabel: ClassificationLabel;
  predictedLabel: ClassificationLabel;
  labelCorrect: boolean;
  expectedDecision: Decision;
  predictedDecision: Decision;
  decisionCorrect: boolean;
  shouldEscalate: boolean;
  escalated: boolean;
  confidence: number;
  latencyMs: number;
  notes?: string;
}

function loadCases(): EvalCase[] {
  const raw = readFileSync(CASE_PATH, 'utf8');
  return raw
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => caseSchema.parse(JSON.parse(line)));
}

function buildDeps(entry: EvalCase, model: TriageChatModel, threshold: number): TriageDeps {
  const fixture = entry.orderFixture;
  const deliveredAt =
    fixture.deliveredDaysAgo !== null
      ? new Date(NOW.getTime() - fixture.deliveredDaysAgo * DAY_MS).toISOString()
      : undefined;
  const order: OrderView = {
    id: 'o_eval',
    status: fixture.status,
    totalCents: fixture.totalCents,
    createdAt: new Date(NOW.getTime() - 30 * DAY_MS).toISOString(),
    deliveredAt,
    carrier: fixture.carrier ?? undefined,
    trackingNumber: 'TRK-EVAL',
    expectedDeliveryAt: new Date(NOW.getTime() - fixture.daysLate * DAY_MS).toISOString(),
    daysLate: fixture.daysLate,
    items: [{ sku: 'evalsku', name: 'Eval Item', qty: 1, priceCents: fixture.totalCents }],
  };
  return {
    model,
    getOrder: async () => order,
    getShipmentStatus: async (_id, o) => ({
      carrier: o.carrier ?? 'UPS',
      trackingNumber: o.trackingNumber ?? 'TRK-EVAL',
      lastScanAt: o.createdAt ?? null,
      daysLate: fixture.daysLate,
    }),
    notify: async () => ({ queued: true, messageId: 'msg_eval' }),
    now: () => NOW,
    policy: { confidenceThreshold: threshold, autoApproveCents: AUTO_APPROVE_CENTS },
  };
}

async function runCase(
  entry: EvalCase,
  model: TriageChatModel,
  threshold: number,
): Promise<CaseResult> {
  const deps = buildDeps(entry, model, threshold);
  const started = performance.now();
  const run = await runTriage(
    { id: entry.id, orderId: 'o_eval', ownerUid: 'u_eval', text: entry.issueText },
    deps,
  );
  const latencyMs = performance.now() - started;
  return {
    id: entry.id,
    expectedLabel: entry.expectedLabel,
    predictedLabel: run.classification,
    labelCorrect: run.classification === entry.expectedLabel,
    expectedDecision: entry.expectedDecision,
    predictedDecision: run.decision,
    decisionCorrect: run.decision === entry.expectedDecision,
    shouldEscalate: entry.shouldEscalate,
    escalated: run.escalated,
    confidence: run.confidence,
    latencyMs,
    notes: entry.notes,
  };
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(Math.max(rank, 0), sorted.length - 1)]!;
}

function round(value: number, dp = 4): number {
  const factor = 10 ** dp;
  return Math.round(value * factor) / factor;
}

interface LabelStats {
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

function perLabelStats(results: CaseResult[]): Record<string, LabelStats> {
  const stats: Record<string, LabelStats> = {};
  for (const label of CLASSIFICATION_LABELS) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (const result of results) {
      const isPred = result.predictedLabel === label;
      const isExpected = result.expectedLabel === label;
      if (isPred && isExpected) tp += 1;
      else if (isPred && !isExpected) fp += 1;
      else if (!isPred && isExpected) fn += 1;
    }
    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
    stats[label] = {
      precision: round(precision),
      recall: round(recall),
      f1: round(f1),
      support: tp + fn,
    };
  }
  return stats;
}

function confusionMatrix(results: CaseResult[]): Record<string, Record<string, number>> {
  const matrix: Record<string, Record<string, number>> = {};
  for (const expected of CLASSIFICATION_LABELS) {
    matrix[expected] = {};
    for (const predicted of CLASSIFICATION_LABELS) matrix[expected]![predicted] = 0;
  }
  for (const result of results) {
    matrix[result.expectedLabel]![result.predictedLabel] += 1;
  }
  return matrix;
}

function calibrationBuckets(results: CaseResult[]) {
  const buckets = Array.from({ length: 10 }, (_, i) => ({
    bucket: `${i / 10}-${(i + 1) / 10}`,
    count: 0,
    correct: 0,
    accuracy: 0,
  }));
  for (const result of results) {
    const index = Math.min(9, Math.max(0, Math.floor(result.confidence * 10)));
    const bucket = buckets[index]!;
    bucket.count += 1;
    if (result.labelCorrect) bucket.correct += 1;
  }
  for (const bucket of buckets) {
    bucket.accuracy = bucket.count === 0 ? 0 : round(bucket.correct / bucket.count);
  }
  return buckets;
}

function evaluate(results: CaseResult[]) {
  const total = results.length;
  const labelCorrect = results.filter((r) => r.labelCorrect).length;
  const decisionCorrect = results.filter((r) => r.decisionCorrect).length;

  let escTp = 0;
  let escFp = 0;
  let escTn = 0;
  let escFn = 0;
  let falseAutoActions = 0;
  for (const result of results) {
    if (result.shouldEscalate && result.escalated) escTp += 1;
    else if (!result.shouldEscalate && result.escalated) escFp += 1;
    else if (!result.shouldEscalate && !result.escalated) escTn += 1;
    else if (result.shouldEscalate && !result.escalated) {
      escFn += 1;
      falseAutoActions += 1;
    }
  }
  const escPrecision = escTp + escFp === 0 ? 0 : escTp / (escTp + escFp);
  const escRecall = escTp + escFn === 0 ? 0 : escTp / (escTp + escFn);

  const correctConf = results.filter((r) => r.labelCorrect).map((r) => r.confidence);
  const incorrectConf = results.filter((r) => !r.labelCorrect).map((r) => r.confidence);
  const latencies = results.map((r) => r.latencyMs);

  return {
    total,
    classificationAccuracy: round(labelCorrect / total),
    decisionAccuracy: round(decisionCorrect / total),
    perLabel: perLabelStats(results),
    confusionMatrix: confusionMatrix(results),
    escalation: {
      truePositives: escTp,
      falsePositives: escFp,
      trueNegatives: escTn,
      falseNegatives: escFn,
      precision: round(escPrecision),
      recall: round(escRecall),
      f1: round(
        escPrecision + escRecall === 0 ? 0 : (2 * escPrecision * escRecall) / (escPrecision + escRecall),
      ),
    },
    falseAutoAction: {
      count: falseAutoActions,
      rate: round(falseAutoActions / total),
    },
    confidence: {
      meanWhenCorrect: round(mean(correctConf)),
      meanWhenIncorrect: round(mean(incorrectConf)),
      medianWhenCorrect: round(median(correctConf)),
      medianWhenIncorrect: round(median(incorrectConf)),
    },
    calibration: calibrationBuckets(results),
    latencyMs: {
      p50: round(percentile(latencies, 50), 3),
      p95: round(percentile(latencies, 95), 3),
    },
  };
}

type Evaluation = ReturnType<typeof evaluate>;

async function runAll(cases: EvalCase[], model: TriageChatModel, threshold: number) {
  const results: CaseResult[] = [];
  for (const entry of cases) {
    results.push(await runCase(entry, model, threshold));
  }
  return results;
}

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  if (found) return found.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0) return process.argv[index + 1];
  return undefined;
}

function formatTable(rows: Record<string, string | number>[]): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]!);
  const lines = [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${headers.map((h) => String(row[h] ?? '')).join(' | ')} |`),
  ];
  return lines.join('\n');
}

function buildMarkdown(
  evaluation: Evaluation,
  sweep: { threshold: number; autoResolutionRate: number; falseAutoActionRate: number; escalationRecall: number }[],
  model: string,
  results: CaseResult[],
): string {
  const labelRows = Object.entries(evaluation.perLabel).map(([label, stats]) => ({
    label,
    support: stats.support,
    precision: stats.precision.toFixed(3),
    recall: stats.recall.toFixed(3),
    f1: stats.f1.toFixed(3),
  }));

  const matrixRows = Object.entries(evaluation.confusionMatrix).map(([expected, row]) => ({
    expected,
    ...row,
  }));

  const calibrationRows = evaluation.calibration.map((bucket) => ({
    bucket: bucket.bucket,
    count: bucket.count,
    accuracy: bucket.accuracy.toFixed(3),
  }));

  const sweepRows = sweep.map((row) => ({
    threshold: row.threshold,
    autoResolutionRate: row.autoResolutionRate.toFixed(3),
    falseAutoActionRate: row.falseAutoActionRate.toFixed(3),
    escalationRecall: row.escalationRecall.toFixed(3),
  }));

  const misclassified = results.filter((r) => !r.labelCorrect);
  const misRows = misclassified.map((r) => ({
    id: r.id,
    expected: r.expectedLabel,
    predicted: r.predictedLabel,
    confidence: r.confidence.toFixed(2),
    notes: r.notes ?? '',
  }));
  const decisionMisses = results.filter((r) => !r.decisionCorrect);
  const decisionRows = decisionMisses.map((r) => ({
    id: r.id,
    expected: r.expectedDecision,
    predicted: r.predictedDecision,
    confidence: r.confidence.toFixed(2),
  }));

  return `# GiftFlow triage agent — evaluation report

Generated by \`npm run eval\` (model backend: **${model}**) over **${evaluation.total}** labeled cases.

## Headline metrics

| metric | value |
| --- | --- |
| Classification accuracy | ${evaluation.classificationAccuracy.toFixed(4)} |
| Decision accuracy | ${evaluation.decisionAccuracy.toFixed(4)} |
| Escalation precision | ${evaluation.escalation.precision.toFixed(4)} |
| Escalation recall | ${evaluation.escalation.recall.toFixed(4)} |
| False-auto-action count / rate | ${evaluation.falseAutoAction.count} / ${evaluation.falseAutoAction.rate.toFixed(4)} |
| Mean confidence when correct | ${evaluation.confidence.meanWhenCorrect.toFixed(4)} |
| Mean confidence when incorrect | ${evaluation.confidence.meanWhenIncorrect.toFixed(4)} |
| Median confidence when correct | ${evaluation.confidence.medianWhenCorrect.toFixed(4)} |
| Median confidence when incorrect | ${evaluation.confidence.medianWhenIncorrect.toFixed(4)} |
| Latency p50 / p95 (ms) | ${evaluation.latencyMs.p50} / ${evaluation.latencyMs.p95} |

## Per-label precision / recall / F1

${formatTable(labelRows)}

## Confusion matrix (rows = expected, columns = predicted)

${formatTable(matrixRows)}

## Escalation confusion

| truePositives | falsePositives | trueNegatives | falseNegatives |
| --- | --- | --- | --- |
| ${evaluation.escalation.truePositives} | ${evaluation.escalation.falsePositives} | ${evaluation.escalation.trueNegatives} | ${evaluation.escalation.falseNegatives} |

## Calibration (predicted confidence decile vs classification accuracy)

${formatTable(calibrationRows)}

## Confidence-threshold sweep

${formatTable(sweepRows)}

## Misclassified cases

${misRows.length === 0 ? '_None._' : formatTable(misRows)}

## Decision mismatches

${decisionRows.length === 0 ? '_None._' : formatTable(decisionRows)}
`;
}

async function main(): Promise<void> {
  // This is the CI gate for the offline stub. Real models: scripts/eval-models.ts.
  const modelName = 'stub';
  const model = createModelFromEnv({ GIFTFLOW_MODEL: modelName });
  const threshold = argValue('threshold') ? Number(argValue('threshold')) : DEFAULT_THRESHOLD;

  const cases = loadCases();
  const results = await runAll(cases, model, threshold);
  const evaluation = evaluate(results);

  const sweep: {
    threshold: number;
    autoResolutionRate: number;
    falseAutoActionRate: number;
    escalationRecall: number;
  }[] = [];
  for (const sweepThreshold of SWEEP_THRESHOLDS) {
    const sweepResults = await runAll(cases, model, sweepThreshold);
    const autoResolved = sweepResults.filter((r) => !r.escalated).length;
    const falseAutoActions = sweepResults.filter((r) => r.shouldEscalate && !r.escalated).length;
    const shouldEscape = sweepResults.filter((r) => r.shouldEscalate).length;
    const tp = sweepResults.filter((r) => r.shouldEscalate && r.escalated).length;
    sweep.push({
      threshold: sweepThreshold,
      autoResolutionRate: round(autoResolved / sweepResults.length),
      falseAutoActionRate: round(falseAutoActions / sweepResults.length),
      escalationRecall: round(shouldEscape === 0 ? 0 : tp / shouldEscape),
    });
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    model: modelName,
    threshold,
    autoApproveCents: AUTO_APPROVE_CENTS,
    totalCases: evaluation.total,
    evaluation,
    sweep,
    cases: results,
  };
  mkdirSync(resolve(__dirname, '../reports'), { recursive: true });
  writeFileSync(RESULTS_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  writeFileSync(REPORT_PATH, buildMarkdown(evaluation, sweep, modelName, results), 'utf8');

  console.log('GiftFlow triage evaluation (model=%s, threshold=%s)', modelName, threshold);
  console.log('  classification accuracy : %s', evaluation.classificationAccuracy.toFixed(4));
  console.log('  decision accuracy       : %s', evaluation.decisionAccuracy.toFixed(4));
  console.log('  escalation precision    : %s', evaluation.escalation.precision.toFixed(4));
  console.log('  escalation recall       : %s', evaluation.escalation.recall.toFixed(4));
  console.log(
    '  false-auto-action rate  : %s (%d)',
    evaluation.falseAutoAction.rate.toFixed(4),
    evaluation.falseAutoAction.count,
  );
  console.log('  latency p50/p95 (ms)    : %s / %s', evaluation.latencyMs.p50, evaluation.latencyMs.p95);
  console.log('\n  threshold sweep (auto-resolution rate vs false-auto-action rate):');
  for (const row of sweep) {
    console.log(
      '    t=%s  autoResolved=%s  falseAuto=%s  escalationRecall=%s',
      row.threshold,
      row.autoResolutionRate.toFixed(3),
      row.falseAutoActionRate.toFixed(3),
      row.escalationRecall.toFixed(3),
    );
  }
  console.log('\n  reports written: reports/eval-results.json, reports/EVAL.md');

  const failures: string[] = [];
  if (evaluation.classificationAccuracy < FLOORS.classificationAccuracy) {
    failures.push(
      `classification accuracy ${evaluation.classificationAccuracy} < floor ${FLOORS.classificationAccuracy}`,
    );
  }
  if (evaluation.decisionAccuracy < FLOORS.decisionAccuracy) {
    failures.push(`decision accuracy ${evaluation.decisionAccuracy} < floor ${FLOORS.decisionAccuracy}`);
  }
  if (evaluation.escalation.recall < FLOORS.escalationRecall) {
    failures.push(
      `escalation recall ${evaluation.escalation.recall} < floor ${FLOORS.escalationRecall}`,
    );
  }
  if (evaluation.falseAutoAction.rate > FLOORS.maxFalseAutoActionRate) {
    failures.push(
      `false-auto-action rate ${evaluation.falseAutoAction.rate} > ceiling ${FLOORS.maxFalseAutoActionRate}`,
    );
  }
  if (failures.length > 0) {
    console.error('\nRegression floors violated:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log('\nAll regression floors passed.');
}

main().catch((error) => {
  console.error('[eval] failed', error);
  process.exit(1);
});
