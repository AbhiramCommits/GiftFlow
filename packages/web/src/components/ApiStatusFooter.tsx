import { useEffect, useState } from 'react';
import { useApi } from '../api/ApiContext';

type Status = 'loading' | 'ok' | 'error';

export function ApiStatusFooter(): JSX.Element {
  const api = useApi();
  const [status, setStatus] = useState<Status>('loading');
  const [version, setVersion] = useState<string>('');
  const [error, setError] = useState<string>('');

  useEffect(() => {
    const controller = new AbortController();
    api
      .getHealth(controller.signal)
      .then((health) => {
        setStatus('ok');
        setVersion(health.version);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setStatus('error');
        setError(err instanceof Error ? err.message : String(err));
      });
    return () => controller.abort();
  }, [api]);

  return (
    <footer className="api-status" data-testid="api-status-footer">
      <span className={`dot dot-${status}`} aria-hidden="true" />
      {status === 'loading' && <span>Checking API…</span>}
      {status === 'ok' && <span>API online (v{version})</span>}
      {status === 'error' && <span title={error}>API offline</span>}
    </footer>
  );
}
