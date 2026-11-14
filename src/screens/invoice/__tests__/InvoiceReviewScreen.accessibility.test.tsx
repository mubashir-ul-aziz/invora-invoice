import { render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { expectEveryInputNamed } from '@/lib/testing/expectEveryInputNamed';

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

/** One render per file. */
describe('InvoiceReviewScreen input names (BUG-09)', () => {
  it('names the notes and terms inputs and the date fields', async () => {
    const businessRepo = new InMemoryBusinessRepository();
    mockBusinessProfileStore = createBusinessProfileStore(businessRepo);
    mockInvoiceStore = createInvoiceStore(new InMemoryInvoiceRepository(), businessRepo, new ZeroPaymentTotalsRepository());
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });
    useInvoiceDraftStore.getState().setCustomer(CUSTOMER);
    useInvoiceDraftStore.getState().addLine({ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'A', quantity: 1, unitPrice: 10 });

    const view = await render(<InvoiceReviewScreen navigation={navigation as never} route={{} as never} />);
    // The Notes & Payment Terms section starts open.
    await waitFor(() => expect(view.getByLabelText('Notes')).toBeTruthy());
    expect(view.getByLabelText('Terms')).toBeTruthy();
    expectEveryInputNamed(view);
  });
});
