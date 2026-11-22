import { render, waitFor, fireEvent, act } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryBusinessCardRepository } from '@/data/businessCard/InMemoryBusinessCardRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { VALID_BUSINESS_PROFILE_INPUT } from '@/domain/business/testFixtures';
import type { Customer } from '@/domain/customer/types';
import { EMPTY_INVOICE_ITEM_INPUT } from '@/domain/invoice/types';
import { createBusinessCardStore } from '@/state/businessCardStore';
import { createBusinessProfileStore } from '@/state/businessProfileStore';
import { createInvoiceStore } from '@/state/invoiceStore';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';

let mockInvoiceStore: ReturnType<typeof createInvoiceStore>;
let mockBusinessProfileStore: ReturnType<typeof createBusinessProfileStore>;
let mockBusinessCardStore: ReturnType<typeof createBusinessCardStore>;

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

jest.mock('@/state/businessCardStore', () => {
  const actual = jest.requireActual('@/state/businessCardStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useBusinessCardStore: (...args: unknown[]) => (mockBusinessCardStore as any)(...args),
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
describe('InvoiceReviewScreen save (create) with no business saved', () => {
  it('opens the Business form instead of saving, keeps the draft, and saves the invoice once the business is set up', async () => {
    const businessRepo = new InMemoryBusinessRepository();
    mockBusinessProfileStore = createBusinessProfileStore(businessRepo);
    mockBusinessCardStore = createBusinessCardStore(new InMemoryBusinessCardRepository(), {
      getShareLink: () => 'metriqo://card/x',
    });
    const invoiceRepo = new InMemoryInvoiceRepository();
    mockInvoiceStore = createInvoiceStore(invoiceRepo, businessRepo, new ZeroPaymentTotalsRepository());

    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });
    useInvoiceDraftStore.getState().setCustomer(CUSTOMER);
    useInvoiceDraftStore
      .getState()
      .addLine({ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 2, unitPrice: 25 });

    const view = await render(<InvoiceReviewScreen navigation={navigation as never} route={{} as never} />);
    await waitFor(() => expect(mockBusinessProfileStore.getState().status).toBe('ready'));

    fireEvent.press(view.getByTestId('save-invoice'));

    await waitFor(() =>
      expect(navigation.navigate).toHaveBeenCalledWith('EditBusiness', { onSaved: expect.any(Function) }),
    );
    expect(await invoiceRepo.list()).toHaveLength(0);
    // The in-progress draft survives the detour.
    expect(useInvoiceDraftStore.getState().mode).toBe('create');
    expect(useInvoiceDraftStore.getState().items).toHaveLength(1);
    expect(useInvoiceDraftStore.getState().customer?.id).toBe('cust_1');

    // What the Business form does on Save: save the profile, go back, call onSaved.
    const { onSaved } = navigation.navigate.mock.calls.find(([route]) => route === 'EditBusiness')![1];
    await act(async () => {
      await mockBusinessProfileStore.getState().save(VALID_BUSINESS_PROFILE_INPUT);
    });
    act(() => onSaved());

    await waitFor(() => expect(navigation.popToTop).toHaveBeenCalled());
    const created = await invoiceRepo.list();
    expect(created).toHaveLength(1);
    expect(created[0].invoiceNumber).toMatch(/^INV-\d{6}-1$/);
  });
});
