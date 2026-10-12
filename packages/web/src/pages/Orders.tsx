import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useApi } from '../api/ApiContext';
import { OrderStatusBadge } from '../components/StatusBadge';
import { formatCents, formatDateTime } from '../utils/format';

export function Orders(): JSX.Element {
  const api = useApi();
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['orders'],
    queryFn: () => api.listOrders({ limit: 50 }),
  });

  return (
    <section>
      <div className="row space-between">
        <h1>Your orders</h1>
        <Link className="button" to="/send">
          Send a gift
        </Link>
      </div>

      {isLoading && <p className="muted">Loading orders…</p>}
      {isError && <p className="error">{error instanceof Error ? error.message : 'Failed'}</p>}
      {data && data.items.length === 0 && (
        <p className="muted">No orders yet. Send your first gift!</p>
      )}

      {data && data.items.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th>Recipient</th>
              <th>Occasion</th>
              <th>Total</th>
              <th>Status</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((order) => (
              <tr key={order.id}>
                <td>
                  <Link to={`/orders/${order.id}`}>{order.recipientName}</Link>
                </td>
                <td>{order.occasion}</td>
                <td>{formatCents(order.totalCents)}</td>
                <td>
                  <OrderStatusBadge status={order.status} />
                </td>
                <td>{formatDateTime(order.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
