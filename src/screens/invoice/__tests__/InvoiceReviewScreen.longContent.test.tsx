import { render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import type { Customer } from '@/domain/customer/types';
import { EMPTY_INVOICE_ITEM_INPUT } from '@/domain/invoice/types';
import { createBusinessProfileStore } from '@/state/businessProfileStore';
import { createInvoiceStore } from '@/state/invoiceStore';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';

let mockInvoiceStore: ReturnType<typeof createInvoiceStore>;
let mockBusinessProfileStore: ReturnType<typeof createBusinessProfileStore>;

jest.mock('@/state/invoiceStore', () => {
  const actual = jest.requireActual('@/state/invoiceStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useInvoiceStore: (...args: unknown[]) => (mockInvoiceStore as any)(...args),
  };
});

jest.mock('@/state/businessProfileStore', () => {
  const actual = jest.requireActual('@/state/businessProfileStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useBusinessProfileStore: (...args: unknown[]) => (mockBusinessProfileStore as any)(...args),
  };
});

import { InvoiceReviewScreen } from '../InvoiceReviewScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn(), popToTop: jest.fn() };

const CUSTOMER: Customer = {
  id: 'cust_1',
  name: 'Acme Co',
  phone: null,
  email: null,
  website: null,
  address: null,
  notes: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const LONG_NAME = 'Northern Highlands Regional Construction & Civil Engineering Consortium Limited (Scotland Branch)';
const LONG_ADDRESS = 'Unit 14B, Riverside Industrial Estate, 221 Long Harbour Road, Inverness, Highland IV1 1AA, United Kingdom';

/** One render per file. */
describe('InvoiceReviewScreen long content (BUG-18)', () => {
  it('shows the full customer name, address and Save & Issue total, without truncation', async () => {
    const businessRepo = new InMemoryBusinessRepository();
    mockBusinessProfileStore = createBusinessProfileStore(businessRepo);
    mockInvoiceStore = createInvoiceStore(new InMemoryInvoiceRepository(), businessRepo, new ZeroPaymentTotalsRepository());
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });
    useInvoiceDraftStore.getState().setCustomer({ ...CUSTOMER, name: LONG_NAME, address: LONG_ADDRESS, email: 'accounts@example.com' });
    useInvoiceDraftStore
      .getState()
      .addLine({ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Large works', quantity: 1, unitPrice: 1_049_999_998.99 });

    const view = await render(<InvoiceReviewScreen navigation={navigation as never} route={{} as never} />);
    await waitFor(() => expect(view.getByTestId('save-invoice')).toBeTruthy());

    expect(view.getByText(LONG_NAME).props.numberOfLines).toBeUndefined();
    expect(view.getByText(LONG_ADDRESS).props.numberOfLines).toBeUndefined();
    const save = view.getByText(/^Save & Issue Invoice/);
    expect(save.props.children).toBe('Save & Issue Invoice ($1,049,999,998.99)');
    expect(save.props.numberOfLines).toBe(2);
  });
});
