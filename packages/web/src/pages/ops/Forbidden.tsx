export function Forbidden(): JSX.Element {
  return (
    <section className="narrow">
      <h1>403 — Not authorized</h1>
      <p>You need the staff role to view the operations console.</p>
    </section>
  );
}
