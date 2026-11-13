import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { createCustomerStore } from '@/state/customerStore';
import { createCustomerActivityStore } from '@/state/customerActivityStore';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryCustomerActivityRepository } from '@/data/customerActivity/InMemoryCustomerActivityRepository';
import { customerHasBillingHistoryMessage } from '@/domain/customer/errors';
import { EMPTY_CUSTOMER_INPUT } from '@/domain/customer/types';
import { toast } from '@/state/toastStore';

let mockStore: ReturnType<typeof createCustomerStore>;
let mockActivityStore: ReturnType<typeof createCustomerActivityStore>;

jest.mock('@/state/customerStore', () => {
  const actual = jest.requireActual('@/state/customerStore');
  return {
    ...actual,
    useCustomerStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockStore as any)(...args),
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

import { EditCustomerScreen } from '../EditCustomerScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

/** One render per file. */
describe('EditCustomerScreen delete (BUG-07)', () => {
  it('explains that a customer with billing history is kept, without suggesting a retry', async () => {
    const toastSpy = jest.spyOn(toast, 'error');
    let linkedId = '';
    const repo = new InMemoryCustomerRepository([], (id) => id === linkedId);
    const created = await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co' });
    linkedId = created.id;
    mockActivityStore = createCustomerActivityStore(new InMemoryCustomerActivityRepository());
    mockStore = createCustomerStore(repo);

    const view = await render(
      <EditCustomerScreen navigation={navigation as never} route={{ params: { customerId: created.id } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('action-delete-customer')).toBeTruthy());
    await fireEvent.press(view.getByTestId('action-delete-customer'));
    await fireEvent.press(view.getByTestId('confirm-delete-btn'));

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith({
        title: "Can't delete this customer",
        message: customerHasBillingHistoryMessage('Acme Co'),
      }),
    );
    const message = (toastSpy.mock.calls[0][0] as { message: string }).message;
    expect(message).not.toMatch(/try again/i);
    expect(await repo.getById(created.id)).not.toBeNull();
    expect(navigation.navigate).not.toHaveBeenCalled();
    expect(view.getByTestId('action-delete-customer')).toBeTruthy();
    toastSpy.mockRestore();
  });
});
