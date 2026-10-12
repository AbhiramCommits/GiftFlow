import { Link, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { ApiStatusFooter } from './components/ApiStatusFooter';
import { RequireAuth, RequireStaff } from './components/Guard';
import { Home, NotFound } from './pages/Home';
import { OrderDetail } from './pages/OrderDetail';
import { Orders } from './pages/Orders';
import { SendGift } from './pages/SendGift';
import { SignIn } from './pages/SignIn';
import { AgentRunDetail } from './pages/ops/AgentRunDetail';
import { IssueQueue } from './pages/ops/IssueQueue';
import { Metrics } from './pages/ops/Metrics';
import { OpsLayout } from './pages/ops/OpsLayout';

export default function App(): JSX.Element {
  const { user, role, signOut } = useAuth();

  return (
    <div className="app">
      <header className="app-header">
        <Link to="/" className="brand">
          GiftFlow
        </Link>
        <nav className="app-nav">
          {user && (
            <>
              <Link to="/send">Send a gift</Link>
              <Link to="/orders">Orders</Link>
              {role === 'staff' && <Link to="/ops">Ops</Link>}
            </>
          )}
          {user ? (
            <span className="row">
              <span className="muted">{user.email}</span>
              <button type="button" className="linklike" onClick={() => void signOut()}>
                Sign out
              </button>
            </span>
          ) : (
            <Link to="/signin">Sign in</Link>
          )}
        </nav>
      </header>

      <main className="app-main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/signin" element={<SignIn />} />
          <Route
            path="/send"
            element={
              <RequireAuth>
                <SendGift />
              </RequireAuth>
            }
          />
          <Route
            path="/orders"
            element={
              <RequireAuth>
                <Orders />
              </RequireAuth>
            }
          />
          <Route
            path="/orders/:id"
            element={
              <RequireAuth>
                <OrderDetail />
              </RequireAuth>
            }
          />
          <Route
            path="/ops"
            element={
              <RequireStaff>
                <OpsLayout />
              </RequireStaff>
            }
          >
            <Route index element={<IssueQueue />} />
            <Route path="agent-runs/:id" element={<AgentRunDetail />} />
            <Route path="metrics" element={<Metrics />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <ApiStatusFooter />
    </div>
  );
}
