import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { api, invalidate, toast } = vi.hoisted(() => ({
  api: {}, invalidate: vi.fn(), toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('../../api/client', () => ({ default: api }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => toast }));
vi.mock('../../context/DataContext', () => ({
  useData: () => ({
    accounts: [], categories: [], settings: {}, closed_through: null, invalidate,
  }),
}));

import OrderReview from './OrderReview';

const order = {
  id: 5, status: 'parsed', order_state: 'several', merchant: 'Instamart', platform: 'Instamart', sender: 'a@b.in', source: 'email',
  owner: 'Asha', body: 'Milk', parsed_amount: '520.00', parsed_date: '2026-12-10', received_at: '2026-12-10T07:00:00Z',
  transaction_id: null, payment_message_id: null, candidates: [], possible_duplicates: [],
};
const candidate = (over) => ({
  transaction_id: null, message_id: null, date: '2026-12-10', amount: '520.00', exact: true, part_payment: false, closed: false,
  owner: 'Ravi', description: 'RAZ*SWIGGY', account_names: ['Axis Card'], ...over,
});

function renderCard(detail) {
  api.getMessage = vi.fn().mockImplementation((id) => (id === 5 ? Promise.resolve({ ...order, ...detail }) : Promise.reject(new Error('gone'))));
  api.getTransaction = vi.fn().mockRejectedValue(new Error('gone'));
  const onChanged = vi.fn();
  render(<MemoryRouter><OrderReview message={order} onChanged={onChanged} /></MemoryRouter>);
  return onChanged;
}

beforeEach(() => vi.clearAllMocks());

describe('OrderReview', () => {
  it('refuses all payments that fit, a transaction and a message each by its own id', async () => {
    api.refusePayments = vi.fn().mockResolvedValue({});
    const onChanged = renderCard({ candidates: [candidate({ transaction_id: 7 }), candidate({ message_id: 9 })] });
    await screen.findByText('Which payment is it?');
    expect(screen.getByText('2 payments fit this order of ₹520.00. One of them is in review too, under Payments.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'None of these' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(false));
    expect(api.refusePayments).toHaveBeenCalledWith(5, [{ transaction_id: 7 }, { message_id: 9 }]);
  });

  it('joins with the payment that was picked', async () => {
    api.joinOrder = vi.fn().mockResolvedValue({});
    const onChanged = renderCard({ candidates: [candidate({ transaction_id: 7 }), candidate({ message_id: 9 })] });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Same payment' }))[1]);
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(true));
    expect(api.joinOrder).toHaveBeenCalledWith(5, { message_id: 9 });
  });

  it('warns before adding what is in the books already', async () => {
    renderCard({
      order_state: 'unpaid',
      possible_duplicates: [{ id: 3, date: '2026-12-10', type: 'investment', owner: 'Asha', amount: '520.00', account_names: ['Zerodha'], beneficiary: 'self' }],
    });
    await screen.findByText('Already in your books?');
    fireEvent.click(screen.getByRole('button', { name: 'Add as a payment' }));
    expect(screen.getByText(/An investment of ₹520\.00 on 10 Dec is already in your books/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add another' })).toBeInTheDocument();
  });

  it('brings the card up to date when the tracker refuses', async () => {
    api.ignoreMessage = vi.fn().mockRejectedValue(new Error('this message is linked to a transaction'));
    const onChanged = renderCard({ order_state: 'unpaid' });
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(false));
    expect(toast.error).toHaveBeenCalledWith('this message is linked to a transaction');
    await waitFor(() => expect(api.getMessage).toHaveBeenCalledTimes(2));
  });
});
