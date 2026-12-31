import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ValuationNote from './ValuationNote';
import { valuationOf } from '../../utils/accounts';

const show = (market_value, owner) => {
  const valuation = valuationOf({ balance: '50000.00', valued_by_investments: true, market_value, market_value_incomplete: false });
  const { container } = render(<MemoryRouter><ValuationNote valuation={valuation} owner={owner} /></MemoryRouter>);
  return container;
};

describe('ValuationNote', () => {
  it('is about the gold of the household without an owner', () => {
    expect(show('55000.00', '')).toHaveTextContent('Put in ₹50,000 · gain +₹5,000 (+10.0%)Current value of the gold · Investments');
    expect(screen.getByRole('link', { name: 'Investments' })).toHaveAttribute('href', '/investments?owner=');
    expect(show(null, '')).toHaveTextContent('Value of the gold not known yet · Investments');
  });

  it('is about the investments of its owner', () => {
    expect(show('55000.00', 'Asha')).toHaveTextContent('(+10.0%)Investments');
    expect(show(null, 'Asha')).toHaveTextContent('Investments value not known yet');
  });
});
