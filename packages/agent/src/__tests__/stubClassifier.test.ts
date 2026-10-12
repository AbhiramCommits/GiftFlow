import { describe, expect, it } from 'vitest';
import { classifyIssueText } from '../models/stubClassifier';
import type { ClassificationLabel } from '../types';

const CASES: Array<[string, ClassificationLabel]> = [
  ['My order never arrived and it has been two weeks.', 'never_arrived'],
  ['The package is lost, tracking stopped updating days ago.', 'never_arrived'],
  ['My gift arrived damaged, the mug is completely shattered.', 'damaged_item'],
  ['The box was crushed and the candle is broken.', 'damaged_item'],
  ['I received the wrong item, this is not what I ordered.', 'wrong_item'],
  ['You shipped a different color instead of the one I picked.', 'wrong_item'],
  ['The tracking has not moved and the delivery is late.', 'late_delivery'],
  ['My order is delayed and past the scheduled date.', 'late_delivery'],
  ['Please cancel my order, I changed my mind.', 'cancel_request'],
  ['I no longer want this, stop the shipment.', 'cancel_request'],
  ['Can you change the delivery address before it ships?', 'address_change'],
  ['I moved, please update the shipping address.', 'address_change'],
  ['I was double charged for this order.', 'billing_question'],
  ['My credit card was charged twice, please check the invoice.', 'billing_question'],
  ['Thanks for the lovely wrapping!', 'other'],
];

describe('stub classifier', () => {
  it.each(CASES)('classifies %j as %s', (text, expected) => {
    const result = classifyIssueText(text);
    expect(result.label).toBe(expected);
  });

  it('is confident on clear single-signal text', () => {
    const result = classifyIssueText('My package never arrived.');
    expect(result.confidence).toBeGreaterThanOrEqual(0.6);
  });

  it('is unsure when intents conflict', () => {
    const result = classifyIssueText(
      'It is late, damaged, wrong, and I want to cancel the address change.',
    );
    expect(result.confidence).toBeLessThan(0.7);
  });

  it('falls back to other with low confidence for unrelated text', () => {
    const result = classifyIssueText('hello, just saying hi to the team');
    expect(result.label).toBe('other');
    expect(result.confidence).toBeLessThan(0.5);
  });

  it('tolerates typos and hostile casing', () => {
    const result = classifyIssueText('WHY IS MY PAKAGE SO LATE?? THIS IS RIDICULOUS!!!');
    expect(result.label).toBe('late_delivery');
  });
});
