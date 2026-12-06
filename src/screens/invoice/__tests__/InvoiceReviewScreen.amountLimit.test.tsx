import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { VALID_BUSINESS_PROFILE_INPUT } from '@/domain/business/testFixtures';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import type { Customer } from '@/domain/customer/types';
import { EMPTY_INVOICE_ITEM_INPUT } from '@/domain/invoice/types';
import { INVOICE_TOTAL_LIMIT_MESSAGE } from '@/domain/shared/numericLimits';
import { createBusinessProfileStore } from '@/state/businessProfileStore';
import { createInvoiceStore } from '@/state/invoiceStore';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';
import { toast } from '@/state/toastStore';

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

/** One submitting test per file — see the codebase-wide note on react-hook-form's async resolver. */
describe('InvoiceReviewScreen save over the money limit (BUG-06)', () => {
  it('saves nothing, keeps the draft and invoice number, and explains the limit instead of "Please try again"', async () => {
    const toastSpy = jest.spyOn(toast, 'error');
    const businessRepo = new InMemoryBusinessRepository();
    await businessRepo.saveProfile({ ...VALID_BUSINESS_PROFILE_INPUT });
    // Move the counter the only way it can move (M-02): by reserving numbers.
    for (let i = 1; i < 3; i += 1) await businessRepo.reserveNextInvoiceNumber();
    mockBusinessProfileStore = createBusinessProfileStore(businessRepo);
    const invoiceRepo = new InMemoryInvoiceRepository();
    mockInvoiceStore = createInvoiceStore(invoiceRepo, businessRepo, new ZeroPaymentTotalsRepository());

    // Two individually valid lines whose sum is over 9,999,999,999.99.
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });
    useInvoiceDraftStore.getState().setCustomer(CUSTOMER);
    useInvoiceDraftStore.getState().addLine({ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'A', quantity: 1, unitPrice: 6_000_000_000 });
    useInvoiceDraftStore.getState().addLine({ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'B', quantity: 1, unitPrice: 6_000_000_000 });

    const view = await render(<InvoiceReviewScreen navigation={navigation as never} route={{} as never} />);
    await waitFor(() => expect(view.getByTestId('save-invoice')).toBeTruthy());
    await fireEvent.press(view.getByTestId('save-invoice'));

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith({ title: 'Amount too large', message: INVOICE_TOTAL_LIMIT_MESSAGE }),
    );
    expect(await invoiceRepo.list()).toHaveLength(0);
    expect((await businessRepo.getProfile())?.nextInvoiceNumber).toBe(3);
    expect(useInvoiceDraftStore.getState().items).toHaveLength(2);
    expect(navigation.popToTop).not.toHaveBeenCalled();
    toastSpy.mockRestore();
  });
});
