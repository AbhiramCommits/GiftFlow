import { Link, Route, Routes } from 'react-router-dom';
import { ApiStatusFooter } from './components/ApiStatusFooter';

function Home(): JSX.Element {
  return (
    <section>
      <h1>GiftFlow</h1>
      <p>Send a thoughtful gift, and let our operations agent handle the rest.</p>
      <Link className="button" to="/orders">
        View your orders
      </Link>
    </section>
  );
}

function OrdersPlaceholder(): JSX.Element {
  return (
    <section>
      <h1>Your orders</h1>
      <p>Order list will appear here once you sign in.</p>
    </section>
  );
}

function NotFound(): JSX.Element {
  return (
    <section>
      <h1>Not found</h1>
      <p>That page does not exist.</p>
    </section>
  );
}

export default function App(): JSX.Element {
  return (
    <div className="app">
      <header className="app-header">
        <Link to="/" className="brand">
          GiftFlow
        </Link>
      </header>
      <main className="app-main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/orders" element={<OrdersPlaceholder />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <ApiStatusFooter />
    </div>
  );
}
