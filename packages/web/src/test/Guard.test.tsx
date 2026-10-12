import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RequireStaff } from '../components/Guard';
import { renderWithProviders } from './utils';

describe('RequireStaff guard', () => {
  it('shows the 403 page to customers', () => {
    renderWithProviders(
      <RequireStaff>
        <div>secret ops</div>
      </RequireStaff>,
      { auth: { role: 'customer' } },
    );

    expect(screen.getByText(/403/)).toBeInTheDocument();
    expect(screen.queryByText('secret ops')).not.toBeInTheDocument();
  });

  it('renders children for staff', () => {
    renderWithProviders(
      <RequireStaff>
        <div>secret ops</div>
      </RequireStaff>,
      { auth: { role: 'staff' } },
    );

    expect(screen.getByText('secret ops')).toBeInTheDocument();
  });
});
