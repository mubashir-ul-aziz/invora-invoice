import { render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import { expectEveryInputNamed } from '@/lib/testing/expectEveryInputNamed';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
import { createInvoiceStore } from '@/state/invoiceStore';
import { createPaymentStore } from '@/state/paymentStore';
import { MIN_TOUCH_TARGET } from '@/theme/colors';

let mockInvoiceStore: ReturnType<typeof createInvoiceStore>;
let mockPaymentStore: ReturnType<typeof createPaymentStore>;

jest.mock('@/state/invoiceStore', () => {
  const actual = jest.requireActual('@/state/invoiceStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useInvoiceStore: (...args: unknown[]) => (mockInvoiceStore as any)(...args),
  };
});

jest.mock('@/state/paymentStore', () => {
  const actual = jest.requireActual('@/state/paymentStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    usePaymentStore: (...args: unknown[]) => (mockPaymentStore as any)(...args),
  };
});

import { RecordPaymentScreen } from '../RecordPaymentScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn(), popToTop: jest.fn() };

function makeInput(overrides: Partial<InvoiceInput> = {}): InvoiceInput {
  return {
    customerId: 'cust_1',
    customerName: 'Acme Co',
    invoiceTypeId: 'general',
    issueDate: '2026-06-01',
    dueDate: '2099-01-01',
    notes: null,
    terms: null,
    items: [{ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 1, unitPrice: 100 }],
    ...overrides,
  };
}

/** One render per file. */
describe('RecordPaymentScreen input names (BUG-09)', () => {
  it('names the amount, reference and notes inputs and the payment date', async () => {
    const invoices = new InMemoryInvoiceRepository();
    const created = await invoices.create('INV-1', makeInput());
    mockInvoiceStore = createInvoiceStore(invoices, new InMemoryBusinessRepository(), new ZeroPaymentTotalsRepository());
    mockPaymentStore = createPaymentStore(new InMemoryPaymentRepository());

    const view = await render(
      <RecordPaymentScreen navigation={navigation as never} route={{ params: { invoiceId: created.id } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-amount')).toBeTruthy());

    const names = expectEveryInputNamed(view);
    expect(names).toEqual(
      expect.arrayContaining(['Amount Received, required', 'Reference / Transaction ID', 'Internal Notes']),
    );
    expect(view.getByTestId('field-paymentDate').props.accessibilityLabel).toMatch(/^Payment Date, required, /);
    // The visible "Amount Received *" label isn't read a second time.
    expect(view.queryByText('Amount Received *')).toBeNull();

    // Touch targets: Pay in Full and 50% meet the platform minimum.
    for (const id of ['full-pay-button', 'half-pay-button']) {
      const style = view.getByTestId(id).props.style;
      const flat = StyleSheet.flatten(typeof style === 'function' ? style({ pressed: false }) : style);
      expect(flat.minHeight).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      expect(flat.minWidth).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    }
  });
});
