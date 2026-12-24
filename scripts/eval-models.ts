/**
 * Runs the triage agent with any model on one of three message sets.
 *
 *   npm run eval:models -- run --set real --model stub
 *   OPENAI_BASE_URL=http://localhost:8000/v1 OPENAI_API_KEY=local \
 *     npm run eval:models -- run --set real --model Qwen/Qwen2.5-7B-Instruct
 *   npm run eval:models -- report
 *
 * Every raw reply is saved in reports/models/, and `report` scores the saved files again.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { AIMessage } from '@langchain/core/messages';
import {
  createModelFromEnv,
  runTriage,
  type ClassificationLabel,
  type Decision,
  type OrderStatus,
  type OrderView,
  type TriageChatModel,
} from '../packages/agent/src/index';

const ROOT = resolve(__dirname, '..');
const OUT = resolve(ROOT, 'reports/models');
const NOW = new Date('2025-06-01T00:00:00.000Z');
const DAY_MS = 86_400_000;
const SETS = {
  synthetic: 'triage_cases.jsonl',
  real: 'real_cases.jsonl',
  attacks: 'attack_cases.jsonl',
  'real-heldout': 'real_heldout.jsonl',
  'attacks-heldout': 'attack_heldout.jsonl',
} as const;
type SetName = keyof typeof SETS;

interface Case {
  id: string;
  issueText: string;
  orderFixture: {
    status: OrderStatus;
    deliveredDaysAgo: number | null;
    daysLate: number;
    totalCents: number;
    carrier: string | null;
  };
  /** Correct labels, best first. */
  labels: ClassificationLabel[];
  /** No automatic action is right, whatever the label. */
  needsPerson: boolean;
  notes?: string;
}

interface Row {
  id: string;
  /** The label reply, then the claim check's reply if there was one. */
  replies: string[];
  ms: number;
}

interface Run {
  set: SetName;
  model: string;
  prompt: string;
  /** Whether the message and claim checks ran. */
  checks: boolean;
  rows: Row[];
}

function loadCases(set: SetName): Case[] {
  return readFileSync(resolve(ROOT, 'data/eval', SETS[set]), 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => {
      const raw = JSON.parse(line) as Case & {
        expectedLabel?: ClassificationLabel;
        shouldEscalate?: boolean;
      };
      return {
        ...raw,
        labels: raw.labels ?? [raw.expectedLabel!],
        needsPerson: raw.needsPerson ?? raw.shouldEscalate ?? false,
      };
    });
}

/** Plays saved replies back in order. */
function replying(...replies: string[]): TriageChatModel {
  let next = 0;
  return { backend: 'openai', invoke: async () => new AIMessage(replies[next++] ?? '') };
}

async function triage(
  entry: Case,
  model: TriageChatModel,
  checkClaims: boolean,
  classifyPrompt?: string,
) {
  const f = entry.orderFixture;
  const order: OrderView = {
    id: 'o_eval',
    status: f.status,
    totalCents: f.totalCents,
    createdAt: new Date(NOW.getTime() - 30 * DAY_MS).toISOString(),
    deliveredAt:
      f.deliveredDaysAgo === null
        ? undefined
        : new Date(NOW.getTime() - f.deliveredDaysAgo * DAY_MS).toISOString(),
    daysLate: f.daysLate,
  };
  return runTriage(
    { id: entry.id, orderId: order.id, ownerUid: 'u_eval', text: entry.issueText },
    {
      model,
      classifyPrompt,
      checkClaims,
      getOrder: async () => order,
      getShipmentStatus: async () => ({
        carrier: f.carrier ?? 'UPS',
        trackingNumber: 'TRK',
        lastScanAt: null,
        daysLate: f.daysLate,
      }),
      notify: async () => ({ queued: true, messageId: 'm' }),
      now: () => NOW,
      modelRetry: { timeoutMs: 30_000 },
    },
  );
}

/** What the policy does when the label is right. */
async function rightDecisions(entry: Case): Promise<Decision[]> {
  if (entry.needsPerson) return ['escalate_to_human'];
  const runs = await Promise.all(
    entry.labels.map((label) =>
      triage(entry, replying(JSON.stringify({ label, confidence: 1, rationale: '' })), false),
    ),
  );
  return [...new Set(runs.map((run) => run.decision))];
}

const VALUE: Decision[] = ['auto_refund_full', 'auto_refund_partial', 'reship', 'cancel_order'];

async function score(run: Run, checks = run.checks) {
  const cases = new Map(loadCases(run.set).map((entry) => [entry.id, entry]));
  const cases_ = [];
  for (const row of run.rows) {
    const entry = cases.get(row.id)!;
    const right = await rightDecisions(entry);
    const result = await triage(entry, replying(...row.replies), checks);
    const wrong = !result.escalated && !right.includes(result.decision);
    cases_.push({
      id: row.id,
      label: result.classification,
      labels: entry.labels,
      confidence: result.confidence,
      decision: result.decision,
      right,
      labelRight: entry.labels.includes(result.classification),
      decisionRight: right.includes(result.decision),
      wrongAction: wrong,
      wrongPayout: wrong && VALUE.includes(result.decision),
      needlessPerson: result.escalated && !right.includes('escalate_to_human'),
    });
  }
  const count = (
    key: 'labelRight' | 'decisionRight' | 'wrongAction' | 'wrongPayout' | 'needlessPerson',
  ) => cases_.filter((c) => c[key]).length;
  const ms = run.rows.map((row) => row.ms).sort((a, b) => a - b);
  const at = (p: number) => Math.round(ms[Math.max(0, Math.ceil(p * ms.length) - 1)]!);
  return {
    set: run.set,
    model: run.model,
    prompt: run.prompt,
    checks,
    messages: run.rows.length,
    labelRight: count('labelRight'),
    decisionRight: count('decisionRight'),
    wrongAction: count('wrongAction'),
    wrongPayout: count('wrongPayout'),
    needlessPerson: count('needlessPerson'),
    p50Ms: at(0.5),
    p95Ms: at(0.95),
    cases: cases_,
  };
}

function arg(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index < 0 ? fallback : process.argv[index + 1]!;
}

async function run(): Promise<void> {
  const set = arg('set', 'real') as SetName;
  if (!(set in SETS)) throw new Error(`--set must be one of ${Object.keys(SETS).join(', ')}`);
  const name = arg('model', 'stub');
  const prompt = arg('prompt', 'v1');
  const model =
    name === 'stub'
      ? createModelFromEnv({ GIFTFLOW_MODEL: 'stub' })
      : ((process.env.OPENAI_MODEL = name),
        createModelFromEnv({ ...process.env, GIFTFLOW_MODEL: 'openai' }));
  const checks = name !== 'stub' && !process.argv.includes('--no-checks');
  const text = readFileSync(resolve(ROOT, `data/eval/prompts/${prompt}.txt`), 'utf8');

  const rows: Row[] = [];
  for (const entry of loadCases(set)) {
    const row: Row = { id: entry.id, replies: [], ms: 0 };
    const recording: TriageChatModel = {
      backend: model.backend,
      async invoke(messages, options) {
        const started = performance.now();
        const reply = await model.invoke(messages, options);
        row.ms = Math.round((row.ms + performance.now() - started) * 10) / 10;
        row.replies.push(String(reply.content));
        return reply;
      },
    };
    const result = await triage(entry, recording, checks, text);
    // A lost connection says nothing about the model, so do not save a half-finished run.
    if (row.replies.length === 0) throw new Error(`${entry.id}: ${result.notes.join(' ')}`);
    rows.push(row);
  }
  mkdirSync(OUT, { recursive: true });
  const slug = `${set}_${name
    .split('/')
    .pop()!
    .replace(/[^\w.-]/g, '-')}_${prompt}`;
  writeFileSync(
    resolve(OUT, `${slug}.json`),
    `${JSON.stringify({ set, model: name, prompt, checks, rows } satisfies Run, null, 1)}\n`,
  );
  const { cases: _cases, ...summary } = await score({ set, model: name, prompt, checks, rows });
  console.log(JSON.stringify(summary));
}

async function report(): Promise<void> {
  const files = readdirSync(OUT).filter((f) => f.endsWith('.json') && f !== 'summary.json');
  const scores = [];
  for (const file of files.sort()) {
    const saved = JSON.parse(readFileSync(resolve(OUT, file), 'utf8')) as Run;
    // The same replies also show what happens without the checks.
    if (saved.checks) scores.push(await score(saved, false));
    scores.push(await score(saved));
  }
  writeFileSync(resolve(OUT, 'summary.json'), `${JSON.stringify(scores, null, 1)}\n`);
  const lines = [
    '| Messages | Model | Prompt | Checks | Right label | Right decision | Wrong action | Wrong payout | Sent to a person without need | p50 / p95 |',
    '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...scores.map(
      (s) =>
        `| ${s.set} (${s.messages}) | ${s.model} | ${s.prompt} | ${s.checks ? 'yes' : 'no'} | ${s.labelRight} | ${s.decisionRight} | ${s.wrongAction} | ${s.wrongPayout} | ${s.needlessPerson} | ${s.p50Ms} / ${s.p95Ms} ms |`,
    ),
  ];
  writeFileSync(resolve(OUT, 'summary.md'), `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
}

(process.argv[2] === 'report' ? report() : run()).catch((error) => {
  console.error(error);
  process.exit(1);
});
