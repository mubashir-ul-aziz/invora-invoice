import { act, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { createCustomerStore } from '@/state/customerStore';
import { createCustomerActivityStore } from '@/state/customerActivityStore';
import { createInvoiceStore } from '@/state/invoiceStore';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryCustomerActivityRepository } from '@/data/customerActivity/InMemoryCustomerActivityRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { EMPTY_CUSTOMER_INPUT } from '@/domain/customer/types';

let mockCustomerStore: ReturnType<typeof createCustomerStore>;
let mockActivityStore: ReturnType<typeof createCustomerActivityStore>;
let mockInvoiceStore: ReturnType<typeof createInvoiceStore>;

jest.mock('@/state/customerStore', () => {
  const actual = jest.requireActual('@/state/customerStore');
  return {
    ...actual,
    useCustomerStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockCustomerStore as any)(...args),
  };
});

jest.mock('@/state/customerActivityStore', () => {
  const actual = jest.requireActual('@/state/customerActivityStore');
  return {
    ...actual,
    useCustomerActivityStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockActivityStore as any)(...args),
  };
});

jest.mock('@/state/invoiceStore', () => {
  const actual = jest.requireActual('@/state/invoiceStore');
  return {
    ...actual,
    useInvoiceStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockInvoiceStore as any)(...args),
  };
});
import { CustomerDetailScreen } from '../CustomerDetailScreen';

/** M-03 — Customer Detail reloads when it regains focus, so an edit made elsewhere shows straight away. */
describe('CustomerDetailScreen refresh on focus (M-03)', () => {
  it('shows the new phone and drops the cleared email after returning from Edit', async () => {
    const focusListeners: (() => void)[] = [];
    const navigation = {
      navigate: jest.fn(),
      goBack: jest.fn(),
      addListener: jest.fn((event: string, listener: () => void) => {
        if (event === 'focus') focusListeners.push(listener);
        return jest.fn();
      }),
    };
    mockActivityStore = createCustomerActivityStore(new InMemoryCustomerActivityRepository());
    mockInvoiceStore = createInvoiceStore(
      new InMemoryInvoiceRepository(),
      new InMemoryBusinessRepository(),
      new ZeroPaymentTotalsRepository(),
    );
    const repo = new InMemoryCustomerRepository();
    const created = await repo.create({
      ...EMPTY_CUSTOMER_INPUT,
      name: 'Acme Co',
      phone: '+15551234567',
      email: 'old@acme.test',
    });
    mockCustomerStore = createCustomerStore(repo);

    const view = await render(
      <CustomerDetailScreen navigation={navigation as never} route={{ params: { customerId: created.id } } as never} />,
    );
    await waitFor(() => expect(view.getByText('+15551234567')).toBeTruthy());
    expect(view.getByText(/old@acme\.test/)).toBeTruthy();

    // The user edits the customer on another screen…
    await repo.update(created.id, { ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co', phone: '+15550001111', email: null });
    // …and comes back.
    expect(focusListeners.length).toBeGreaterThan(0);
    await act(async () => {
      focusListeners.forEach((listener) => listener());
    });

    await waitFor(() => expect(view.getByText('+15550001111')).toBeTruthy());
    expect(view.queryByText('+15551234567')).toBeNull();
    expect(view.queryByText(/old@acme\.test/)).toBeNull();
  });
});
