import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Order } from '../api/types';
import { SendGift } from '../pages/SendGift';
import { makeClient, renderWithProviders } from './utils';

describe('SendGift form', () => {
  it('blocks the first step until the recipient fields are valid', async () => {
    const client = makeClient();
    renderWithProviders(<SendGift />, { client });

    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getByText('Recipient name is required')).toBeInTheDocument();
    expect(screen.getByText('Recipient email is required')).toBeInTheDocument();
    expect(client.createOrder).not.toHaveBeenCalled();
  });

  it('rejects an invalid email inline', async () => {
    const client = makeClient();
    renderWithProviders(<SendGift />, { client });

    await userEvent.type(screen.getByLabelText(/Recipient name/i), 'Jordan');
    await userEvent.type(screen.getByLabelText(/Recipient email/i), 'not-an-email');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getByText('Enter a valid email')).toBeInTheDocument();
  });

  it('walks each step and submits a valid order', async () => {
    const order = { id: 'o_new' } as Order;
    const client = makeClient({ createOrder: vi.fn().mockResolvedValue(order) });
    renderWithProviders(<SendGift />, { client });

    await userEvent.type(screen.getByLabelText(/Recipient name/i), 'Jordan');
    await userEvent.type(screen.getByLabelText(/Recipient email/i), 'jordan@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

    await userEvent.click(screen.getByRole('button', { name: 'birthday' }));
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

    await userEvent.click(screen.getAllByRole('button', { name: '+' })[0]!);
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByText(/Gift on its way/i)).toBeInTheDocument();
    expect(client.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({ recipientName: 'Jordan', occasion: 'birthday' }),
    );
  });
});
