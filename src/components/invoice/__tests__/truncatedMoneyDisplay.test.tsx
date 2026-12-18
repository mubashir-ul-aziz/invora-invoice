import { render } from '@testing-library/react-native';
import React from 'react';

import { CustomerSummaryCard } from '@/components/customer/CustomerSummaryCard';
import { InvoiceTotalsSummary } from '@/components/invoice/InvoiceTotalsSummary';
import { PaymentSummaryCard } from '@/components/payment/PaymentSummaryCard';
import type { CustomerBalanceSummary } from '@/domain/customer/types';
import { amountExceedsBalanceMessage } from '@/domain/payment/validation';
import { InvoiceCurrencyProvider } from '@/state/currencyContext';

/** Money rows cut extra decimals off instead of rounding them up (TC-INV-024). Values are display-only props here. */
describe('money shown on invoice, payment and customer summaries', () => {
  it('invoice subtotal, discount, tax and total', async () => {
    const view = await render(
      <InvoiceCurrencyProvider currency="USD">
        <InvoiceTotalsSummary totals={{ subtotal: 1234.999, discountTotal: 5.555, taxTotal: 7.899, grandTotal: 1237.349 }} />
      </InvoiceCurrencyProvider>,
    );
    expect(view.getByTestId('totals-subtotal')).toHaveTextContent(/\$1,234\.99$/);
    expect(view.getByTestId('totals-discount')).toHaveTextContent(/-\$5\.55$/);
    expect(view.getByTestId('totals-tax')).toHaveTextContent(/\$7\.89$/);
    expect(view.getByText('$1,237.34')).toBeTruthy();
  });

  it('payments: paid and remaining', async () => {
    const view = await render(
      <InvoiceCurrencyProvider currency="USD">
        <PaymentSummaryCard summary={{ grandTotal: 18.898, amountPaid: 7.899, remaining: 10.999, overpaid: 0 }} />
      </InvoiceCurrencyProvider>,
    );
    expect(view.getByTestId('payment-summary-paid')).toHaveTextContent(/\$7\.89$/);
    expect(view.getByTestId('payment-summary-remaining')).toHaveTextContent(/\$10\.99$/);
    expect(amountExceedsBalanceMessage(10.999)).toBe("Amount can't exceed the remaining balance (10.99).");
  });

  it('customer balance, including zero', async () => {
    const summary = { totalBilled: 100.009, totalPaid: 89.01, outstanding: 10.999, overdueAmount: 0, invoiceCount: 1 } as CustomerBalanceSummary;
    const view = await render(
      <InvoiceCurrencyProvider currency="USD">
        <CustomerSummaryCard summary={summary} />
      </InvoiceCurrencyProvider>,
    );
    expect(view.getByText('$100.00')).toBeTruthy();
    expect(view.getByText('$89.01')).toBeTruthy();
    expect(view.getByText('$10.99')).toBeTruthy();
    expect(view.getByText('$0.00')).toBeTruthy();
  });
});
