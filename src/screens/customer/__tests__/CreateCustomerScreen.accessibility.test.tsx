import { render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { expectEveryInputNamed } from '@/lib/testing/expectEveryInputNamed';

import { createCustomerStore } from '@/state/customerStore';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';

let mockStore: ReturnType<typeof createCustomerStore>;

jest.mock('@/state/customerStore', () => {
  const actual = jest.requireActual('@/state/customerStore');
  return {
    ...actual,
    useCustomerStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockStore as any)(...args),
  };
});

import { CreateCustomerScreen } from '../CreateCustomerScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

/** One render per file. */
describe('CreateCustomerScreen input names (BUG-09)', () => {
  it('names every customer input, including the separately labelled notes', async () => {
    mockStore = createCustomerStore(new InMemoryCustomerRepository());
    const view = await render(<CreateCustomerScreen navigation={navigation as never} route={{ params: undefined } as never} />);
    await waitFor(() => expect(view.getByTestId('field-name')).toBeTruthy());

    const names = expectEveryInputNamed(view);
    expect(names).toContain('Operational instructions');
  });
});
