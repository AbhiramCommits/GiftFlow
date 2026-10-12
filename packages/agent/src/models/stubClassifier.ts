import type { ClassificationLabel } from '../types';

interface Pattern {
  re: RegExp;
  weight: number;
  signal: string;
}

/**
 * Phrase families per label. The stub scores the raw issue text against these
 * patterns only — it never sees ground-truth labels, so evaluation stays honest
 * (if unhelpfully circular in the other direction). Phrasing is intentionally
 * broad to tolerate typos and hostile text.
 */
const RULES: Record<Exclude<ClassificationLabel, 'other'>, Pattern[]> = {
  never_arrived: [
    { re: /\bnever (arrived|received|got|came|delivered|showed up)\b/, weight: 3, signal: 'never-arrived' },
    {
      re: /\b(did ?n'?t|did not|has ?n'?t|has not|have ?n'?t|still have ?n'?t) (arrive|arrived|receive|received|get|got|come|came|show)\b/,
      weight: 3,
      signal: 'did-not-arrive',
    },
    { re: /\bnot (arrived|received|delivered|showed up)\b/, weight: 2, signal: 'not-arrived' },
    { re: /\b(lost|missing|stolen|gone missing|disappeared)\b/, weight: 2.5, signal: 'lost' },
    { re: /\bno (package|parcel|delivery|sign of|word|tracking)\b/, weight: 2, signal: 'no-package' },
    { re: /\bnothing (has )?(arrived|shown up|come)\b/, weight: 2, signal: 'nothing-arrived' },
    { re: /\b(still )?waiting (for|on)? ?(my |the )?(package|order|gift|delivery|parcel)?\b/, weight: 1.4, signal: 'still-waiting' },
    { re: /\bit'?s been (over |more than |almost )?(\d+|a|two|three|four|five|six|seven) (day|days|week|weeks|month|months)\b/, weight: 1.2, signal: 'long-time' },
    { re: /\bwhere (is|are|the hell is)\b.*\b(package|order|gift|delivery|parcel)\b/, weight: 1.6, signal: 'where-is' },
  ],
  late_delivery: [
    { re: /\b(late|delayed|delay)\b/, weight: 2.4, signal: 'late' },
    { re: /\b(behind|past|off) schedule\b/, weight: 2, signal: 'behind-schedule' },
    { re: /\btracking (has ?n'?t|has not|not|stuck|isn'?t) ?(moved|updated|changed|moving)?\b/, weight: 2.6, signal: 'tracking-stuck' },
    { re: /\b(stuck|sitting) in transit\b/, weight: 2.6, signal: 'stuck-transit' },
    { re: /\bstill in transit\b/, weight: 1.8, signal: 'in-transit' },
    { re: /\bsupposed to (arrive|be here|come|be delivered)\b/, weight: 1.8, signal: 'supposed-to' },
    { re: /\b(was|were|is) due\b/, weight: 1.8, signal: 'was-due' },
    { re: /\b(taking|takes) (so |too )?(long|longer)\b/, weight: 1.4, signal: 'taking-long' },
    { re: /\boverdue\b/, weight: 2, signal: 'overdue' },
    { re: /\b(days|week|weeks) late\b/, weight: 3, signal: 'days-late' },
    { re: /\bshipping (is )?slow\b/, weight: 1.6, signal: 'slow-shipping' },
  ],
  damaged_item: [
    { re: /\b(damaged?|shattered|broken|cracked|crushed|dented|chipped|leaked|leaking|destroyed|busted|snapped)\b/, weight: 3, signal: 'damaged' },
    { re: /\barrived (broke|broken|damaged|cracked|crushed|shattered)\b/, weight: 3.5, signal: 'arrived-damaged' },
    { re: /\bfell apart|coming apart|in pieces\b/, weight: 2.2, signal: 'fell-apart' },
    { re: /\bdamaged in transit|damaged during shipping\b/, weight: 3, signal: 'damaged-transit' },
    { re: /\bbroken (glass|mug|cup|bottle|vase|frame)\b/, weight: 3, signal: 'broken-object' },
  ],
  wrong_item: [
    { re: /\bwrong (item|order|thing|product|gift|color|colour|size|one|quantity)\b/, weight: 3, signal: 'wrong-item' },
    { re: /\bincorrect (item|order|product|thing)\b/, weight: 3, signal: 'incorrect-item' },
    { re: /\bnot (what|the one) i ordered\b/, weight: 3, signal: 'not-what-i-ordered' },
    { re: /\binstead of\b/, weight: 2.4, signal: 'instead-of' },
    { re: /\bdifferent (item|product|thing|color|colour|size)\b/, weight: 2.4, signal: 'different-item' },
    { re: /\breceived the wrong\b/, weight: 3, signal: 'received-wrong' },
    { re: /\b(substitute|substituted|swapped)\b/, weight: 2, signal: 'substitute' },
  ],
  cancel_request: [
    { re: /\bcancel(l?ation|l?ed)?\b/, weight: 3, signal: 'cancel' },
    { re: /\b(do ?n'?t|don'?t) (want|need) (it|this|the order|my order|them)\b/, weight: 3, signal: 'dont-want' },
    { re: /\bchanged my mind\b/, weight: 3, signal: 'changed-mind' },
    { re: /\bno longer (want|need)\b/, weight: 2.4, signal: 'no-longer-want' },
    { re: /\bstop (the |my )?(order|shipment|delivery)\b/, weight: 2.4, signal: 'stop-order' },
    { re: /\bunwanted\b/, weight: 1.8, signal: 'unwanted' },
  ],
  address_change: [
    { re: /\b(change|update|correct|fix) (the |my )?(delivery |shipping )?address\b/, weight: 3.5, signal: 'change-address' },
    { re: /\b(delivery|shipping|home|new) address\b/, weight: 2.4, signal: 'address' },
    { re: /\bwrong address\b/, weight: 3, signal: 'wrong-address' },
    { re: /\bi (just )?moved\b|\bwe moved\b/, weight: 2.2, signal: 'moved' },
    { re: /\bredirect (it|the (package|order|parcel))\b/, weight: 2.4, signal: 'redirect' },
  ],
  billing_question: [
    { re: /\b(double|twice|two times) (charge[d]?|billed|charged)\b/, weight: 3.6, signal: 'double-charge' },
    { re: /\bovercharg(e|ed|ing)\b/, weight: 3.4, signal: 'overcharged' },
    { re: /\b(billing|invoice|receipt)\b/, weight: 2.4, signal: 'billing' },
    { re: /\b(charged|charge|charging)\b/, weight: 2.2, signal: 'charged' },
    { re: /\bcredit card\b|\bpayment\b|\bpaypal\b/, weight: 2, signal: 'payment' },
    { re: /\b(extra|additional|unexpected|wrong) (charge|fee|amount|price)\b/, weight: 2.8, signal: 'extra-charge' },
    { re: /\bdispute\b/, weight: 2.2, signal: 'dispute' },
    { re: /\bunauthori[sz]ed\b/, weight: 2.6, signal: 'unauthorized' },
  ],
};

export interface StubClassification {
  label: ClassificationLabel;
  confidence: number;
  rationale: string;
  scores: Record<string, number>;
  signals: string[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Deterministic keyword/feature classifier over raw issue text. */
export function classifyIssueText(rawText: string): StubClassification {
  const text = rawText.toLowerCase();
  const scores: Record<string, number> = {};
  const signals: string[] = [];

  for (const label of Object.keys(RULES) as Exclude<ClassificationLabel, 'other'>[]) {
    let score = 0;
    for (const pattern of RULES[label]) {
      if (pattern.re.test(text)) {
        score += pattern.weight;
        signals.push(`${label}:${pattern.signal}`);
      }
    }
    scores[label] = score;
  }

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const top = ranked[0];
  const runnerUp = ranked[1];

  if (!top || top[1] <= 0) {
    return {
      label: 'other',
      confidence: 0.35,
      rationale: 'No known complaint pattern matched the message.',
      scores,
      signals,
    };
  }

  const s1 = top[1];
  const s2 = runnerUp ? runnerUp[1] : 0;
  const share = s1 / (s1 + s2);
  const strength = Math.min(1, s1 / 5);
  const confidence = clamp(0.4 + 0.4 * share * strength + 0.2 * strength, 0.3, 0.97);

  const rationale = `Matched ${signals.length} signal(s); top label "${top[0]}" scored ${s1.toFixed(1)} vs runner-up "${runnerUp?.[0] ?? 'none'}" ${s2.toFixed(1)}.`;

  return {
    label: top[0] as ClassificationLabel,
    confidence: Math.round(confidence * 100) / 100,
    rationale,
    scores,
    signals,
  };
}
