import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { VALID_BUSINESS_PROFILE_INPUT } from '@/domain/business/testFixtures';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import type { Customer } from '@/domain/customer/types';
import { EMPTY_INVOICE_ITEM_INPUT } from '@/domain/invoice/types';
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


/**
 * QA BUG-01: a double tap must not issue two invoices, and a problem *after* a
 * successful save (navigation) must never show "Couldn't save" — that would
 * invite a retry that saves the same invoice again. One submitting test per file.
 */
describe('InvoiceReviewScreen save robustness (QA BUG-01)', () => {
  it('a double tap saves once; a navigation error after saving still reports success', async () => {
    const toastSpy = jest.spyOn(toast, 'show');
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const businessRepo = new InMemoryBusinessRepository();
    await businessRepo.saveProfile(VALID_BUSINESS_PROFILE_INPUT);
    mockBusinessProfileStore = createBusinessProfileStore(businessRepo);
    const invoiceRepo = new InMemoryInvoiceRepository();
    mockInvoiceStore = createInvoiceStore(invoiceRepo, businessRepo, new ZeroPaymentTotalsRepository());
    navigation.navigate.mockImplementation(() => {
      throw new Error('navigator not ready');
    });

    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });
    useInvoiceDraftStore.getState().setCustomer(CUSTOMER);
    useInvoiceDraftStore
      .getState()
      .addLine({ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 2, unitPrice: 25 });

    const view = await render(<InvoiceReviewScreen navigation={navigation as never} route={{} as never} />);
    await waitFor(() => expect(view.getByTestId('save-invoice')).toBeTruthy());

    fireEvent.press(view.getByTestId('save-invoice'));
    fireEvent.press(view.getByTestId('save-invoice'));

    await waitFor(() => expect(navigation.popToTop).toHaveBeenCalled());
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining('[InvoiceSave] failed at after-save')));

    expect(await invoiceRepo.list()).toHaveLength(1);
    expect(toastSpy).toHaveBeenCalledWith('success', expect.stringMatching(/^Invoice INV-\d{6}-1 created$/));
    expect(toastSpy.mock.calls.filter(([type]) => type === 'error')).toHaveLength(0);
    expect(useInvoiceDraftStore.getState().items).toHaveLength(0);
    toastSpy.mockRestore();
    warn.mockRestore();
  });
});
