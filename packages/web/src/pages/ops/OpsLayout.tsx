import { NavLink, Outlet } from 'react-router-dom';

export function OpsLayout(): JSX.Element {
  return (
    <section>
      <div className="ops-header">
        <h1>Operations console</h1>
        <nav className="ops-nav">
          <NavLink to="/ops" end>
            Issue queue
          </NavLink>
          <NavLink to="/ops/metrics">Metrics</NavLink>
        </nav>
      </div>
      <Outlet />
    </section>
  );
}
