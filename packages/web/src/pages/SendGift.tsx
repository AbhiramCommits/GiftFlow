import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../api/ApiContext';
import { toFieldErrors, type FieldErrors } from '../api/errors';
import type { OrderItem } from '../api/types';
import { formatCents } from '../utils/format';
import {
  CATALOG,
  OCCASIONS,
  createOrderSchema,
  itemsSchema,
  occasionSchema,
  recipientSchema,
} from '../validation/schemas';

type Step = 'recipient' | 'occasion' | 'items' | 'review' | 'done';

const STEP_ORDER: Step[] = ['recipient', 'occasion', 'items', 'review'];

interface Draft {
  recipientName: string;
  recipientEmail: string;
  occasion: string;
  itemQty: Record<string, number>;
}

const EMPTY_DRAFT: Draft = {
  recipientName: '',
  recipientEmail: '',
  occasion: '',
  itemQty: {},
};

function itemsFromDraft(draft: Draft): OrderItem[] {
  return CATALOG.filter((item) => (draft.itemQty[item.sku] ?? 0) > 0).map((item) => ({
    sku: item.sku,
    name: item.name,
    qty: draft.itemQty[item.sku] ?? 0,
    priceCents: item.priceCents,
  }));
}

export function SendGift(): JSX.Element {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('recipient');
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState('');
  const [createdOrderId, setCreatedOrderId] = useState<string | null>(null);

  const items = useMemo(() => itemsFromDraft(draft), [draft]);
  const total = items.reduce((sum, item) => sum + item.qty * item.priceCents, 0);

  const mutation = useMutation({
    mutationFn: () =>
      api.createOrder({
        recipientName: draft.recipientName,
        recipientEmail: draft.recipientEmail,
        occasion: draft.occasion,
        items,
      }),
    onSuccess: (order) => {
      setCreatedOrderId(order.id);
      setStep('done');
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (error) => {
      setServerError(error instanceof Error ? error.message : 'Could not submit the order');
      setErrors(toFieldErrors(error));
    },
  });

  function validateStep(current: Step): boolean {
    let result;
    if (current === 'recipient') result = recipientSchema.safeParse(draft);
    else if (current === 'occasion') result = occasionSchema.safeParse(draft);
    else if (current === 'items') result = itemsSchema.safeParse({ items });
    else result = createOrderSchema.safeParse({ ...draft, items });

    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      const next: FieldErrors = {};
      for (const [field, messages] of Object.entries(fieldErrors)) {
        if (messages && messages[0]) next[field] = messages[0];
      }
      setErrors(next);
      return false;
    }
    setErrors({});
    return true;
  }

  function next(): void {
    if (!validateStep(step)) return;
    const idx = STEP_ORDER.indexOf(step);
    const following = STEP_ORDER[idx + 1];
    if (following) setStep(following);
  }

  function back(): void {
    const idx = STEP_ORDER.indexOf(step);
    const previous = STEP_ORDER[idx - 1];
    if (previous) setStep(previous);
  }

  function setQty(sku: string, delta: number): void {
    setDraft((prev) => {
      const current = prev.itemQty[sku] ?? 0;
      const nextQty = Math.max(0, Math.min(9, current + delta));
      return { ...prev, itemQty: { ...prev.itemQty, [sku]: nextQty } };
    });
  }

  if (step === 'done') {
    return (
      <section className="narrow">
        <h1>Gift on its way!</h1>
        <p>Your order {createdOrderId} has been created.</p>
        <div className="row">
          <Link className="button" to="/orders">
            View your orders
          </Link>
          <button
            type="button"
            className="linklike"
            onClick={() => {
              setDraft(EMPTY_DRAFT);
              setStep('recipient');
              setCreatedOrderId(null);
            }}
          >
            Send another gift
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="narrow">
      <h1>Send a gift</h1>
      <ol className="steps" aria-label="progress">
        {STEP_ORDER.map((s) => (
          <li key={s} className={s === step ? 'active' : ''}>
            {s}
          </li>
        ))}
      </ol>

      <div className="card form">
        {step === 'recipient' && (
          <>
            <label>
              Recipient name
              <input
                value={draft.recipientName}
                onChange={(e) => setDraft({ ...draft, recipientName: e.target.value })}
              />
              {errors.recipientName && <span className="error">{errors.recipientName}</span>}
            </label>
            <label>
              Recipient email
              <input
                type="email"
                value={draft.recipientEmail}
                onChange={(e) => setDraft({ ...draft, recipientEmail: e.target.value })}
              />
              {errors.recipientEmail && <span className="error">{errors.recipientEmail}</span>}
            </label>
          </>
        )}

        {step === 'occasion' && (
          <fieldset>
            <legend>Occasion</legend>
            <div className="chip-row">
              {OCCASIONS.map((occasion) => (
                <button
                  type="button"
                  key={occasion}
                  className={`chip ${draft.occasion === occasion ? 'selected' : ''}`}
                  onClick={() => setDraft({ ...draft, occasion })}
                >
                  {occasion}
                </button>
              ))}
            </div>
            {errors.occasion && <span className="error">{errors.occasion}</span>}
          </fieldset>
        )}

        {step === 'items' && (
          <div>
            <table className="catalog">
              <tbody>
                {CATALOG.map((item) => (
                  <tr key={item.sku}>
                    <td>{item.name}</td>
                    <td>{formatCents(item.priceCents)}</td>
                    <td className="qty">
                      <button type="button" onClick={() => setQty(item.sku, -1)}>
                        −
                      </button>
                      <span data-testid={`qty-${item.sku}`}>{draft.itemQty[item.sku] ?? 0}</span>
                      <button type="button" onClick={() => setQty(item.sku, 1)}>
                        +
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {errors.items && <span className="error">{errors.items}</span>}
            <p className="total">Running total: {formatCents(total)}</p>
          </div>
        )}

        {step === 'review' && (
          <div>
            <h2>Review</h2>
            <p>
              <strong>To:</strong> {draft.recipientName} ({draft.recipientEmail})
            </p>
            <p>
              <strong>Occasion:</strong> {draft.occasion}
            </p>
            <ul>
              {items.map((item) => (
                <li key={item.sku}>
                  {item.qty} × {item.name} — {formatCents(item.qty * item.priceCents)}
                </li>
              ))}
            </ul>
            <p className="total">Total: {formatCents(total)}</p>
            {serverError && <p className="error">{serverError}</p>}
          </div>
        )}

        <div className="row">
          {step !== 'recipient' && (
            <button type="button" className="linklike" onClick={back}>
              Back
            </button>
          )}
          {step !== 'review' && (
            <button type="button" className="button" onClick={next}>
              Continue
            </button>
          )}
          {step === 'review' && (
            <button
              type="button"
              className="button"
              disabled={mutation.isPending}
              onClick={() => {
                if (validateStep('review')) mutation.mutate();
              }}
            >
              {mutation.isPending ? 'Submitting…' : 'Place order'}
            </button>
          )}
        </div>
      </div>
      <button type="button" className="linklike" onClick={() => navigate('/orders')}>
        Cancel
      </button>
    </section>
  );
}
