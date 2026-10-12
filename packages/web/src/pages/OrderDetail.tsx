import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../api/ApiContext';
import { OrderStatusBadge } from '../components/StatusBadge';
import { formatCents, formatDateTime } from '../utils/format';
import { customerOutcomeMessage } from '../utils/messages';
import { issueSchema } from '../validation/schemas';
import type { ReportIssueResult } from '../api/types';

const TIMELINE: { status: string; label: string }[] = [
  { status: 'created', label: 'Created' },
  { status: 'paid', label: 'Paid' },
  { status: 'shipped', label: 'Shipped' },
  { status: 'delivered', label: 'Delivered' },
];

export function OrderDetail(): JSX.Element {
  const { id = '' } = useParams();
  const api = useApi();
  const queryClient = useQueryClient();
  const [reporting, setReporting] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [outcome, setOutcome] = useState<ReportIssueResult | null>(null);

  const orderQuery = useQuery({
    queryKey: ['order', id],
    queryFn: () => api.getOrder(id),
    enabled: Boolean(id),
  });

  const reportMutation = useMutation({
    mutationFn: () => api.reportIssue(id, { text }),
    onSuccess: (result) => {
      setOutcome(result);
      setReporting(false);
      setText('');
      void queryClient.invalidateQueries({ queryKey: ['order', id] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'Could not submit report'),
  });

  if (orderQuery.isLoading) return <p className="muted">Loading order…</p>;
  if (orderQuery.isError || !orderQuery.data) {
    return <p className="error">Order not found.</p>;
  }

  const order = orderQuery.data;
  const currentIndex = TIMELINE.findIndex((t) => t.status === order.status);
  const terminal = ['issue_open', 'refunded', 'cancelled'].includes(order.status);

  function submitReport(): void {
    const parsed = issueSchema.safeParse({ text });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please describe the problem');
      return;
    }
    setError('');
    reportMutation.mutate();
  }

  return (
    <section>
      <Link to="/orders" className="linklike">
        ← Back to orders
      </Link>
      <div className="row space-between">
        <h1>Order for {order.recipientName}</h1>
        <OrderStatusBadge status={order.status} />
      </div>
      <p className="muted">
        {order.occasion} · placed {formatDateTime(order.createdAt)}
      </p>

      <div className="card">
        <h2>Items</h2>
        <ul>
          {order.items.map((item) => (
            <li key={item.sku}>
              {item.qty} × {item.name} — {formatCents(item.qty * item.priceCents)}
            </li>
          ))}
        </ul>
        <p className="total">Total: {formatCents(order.totalCents)}</p>
        {order.carrier && (
          <p className="muted">
            {order.carrier} · {order.trackingNumber}
          </p>
        )}
      </div>

      <div className="card">
        <h2>Status timeline</h2>
        <ol className="timeline">
          {TIMELINE.map((entry, index) => (
            <li
              key={entry.status}
              className={!terminal && index <= currentIndex ? 'done' : ''}
              data-testid={`timeline-${entry.status}`}
            >
              {entry.label}
            </li>
          ))}
        </ol>
        {terminal && <p className="muted">This order is currently: {order.status.replace('_', ' ')}.</p>}
      </div>

      {outcome && (
        <div className="card banner" data-testid="issue-outcome">
          <p>{customerOutcomeMessage(outcome.decision, outcome.escalated)}</p>
        </div>
      )}

      <div className="card">
        <h2>Report a problem</h2>
        {!reporting && !outcome && (
          <button type="button" className="button" onClick={() => setReporting(true)}>
            Report a problem
          </button>
        )}
        {reporting && (
          <div className="form">
            <textarea
              aria-label="Describe the problem"
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Tell us what went wrong with this order…"
            />
            {error && <p className="error">{error}</p>}
            <div className="row">
              <button
                type="button"
                className="button"
                disabled={reportMutation.isPending}
                onClick={submitReport}
              >
                {reportMutation.isPending ? 'Submitting…' : 'Submit report'}
              </button>
              <button type="button" className="linklike" onClick={() => setReporting(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
