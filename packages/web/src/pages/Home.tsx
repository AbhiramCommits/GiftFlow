import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export function Home(): JSX.Element {
  const { user, role } = useAuth();
  return (
    <section className="narrow">
      <h1>GiftFlow</h1>
      <p>Send a thoughtful gift, and let our operations agent handle the rest.</p>
      {user ? (
        <div className="row">
          <Link className="button" to="/send">
            Send a gift
          </Link>
          <Link className="linklike" to="/orders">
            Your orders
          </Link>
          {role === 'staff' && (
            <Link className="linklike" to="/ops">
              Ops console
            </Link>
          )}
        </div>
      ) : (
        <Link className="button" to="/signin">
          Sign in to get started
        </Link>
      )}
    </section>
  );
}

export function NotFound(): JSX.Element {
  return (
    <section className="narrow">
      <h1>Not found</h1>
      <p>That page does not exist.</p>
      <Link className="linklike" to="/">
        Go home
      </Link>
    </section>
  );
}
