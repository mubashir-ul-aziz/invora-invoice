import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import type { Payment } from '@/domain/payment/types';

import { PaymentListRow } from '../PaymentListRow';

const payment: Payment = {
  id: 'p1',
  invoiceId: 'i1',
  invoiceNumber: 'INV-1',
  customerId: 'c1',
  customerName: 'Acme',
  amount: 50,
  paymentDate: '2026-01-15',
  method: 'cash',
  reference: null,
  notes: null,
  createdAt: '2026-01-15T00:00:00.000Z',
  updatedAt: '2026-01-15T00:00:00.000Z',
  currency: 'USD',
};

describe('PaymentListRow', () => {
  it('with onEditPress, only the Det and Edit buttons respond (Invoice Detail)', async () => {
    const onEditPress = jest.fn();
    const onReferencePress = jest.fn();
    const view = await render(
      <PaymentListRow payment={payment} onEditPress={onEditPress} onReferencePress={onReferencePress} testID="row" />,
    );

    await fireEvent.press(view.getByTestId('row'));
    await fireEvent.press(view.getByText('Cash'));
    expect(onEditPress).not.toHaveBeenCalled();
    expect(onReferencePress).not.toHaveBeenCalled();

    await fireEvent.press(view.getByTestId('row-edit'));
    expect(onEditPress).toHaveBeenCalledTimes(1);
    expect(onReferencePress).not.toHaveBeenCalled();

    await fireEvent.press(view.getByTestId('row-reference'));
    expect(onReferencePress).toHaveBeenCalledTimes(1);
    expect(onEditPress).toHaveBeenCalledTimes(1);
  });

  it('with onPress, the whole row still responds (Payment History)', async () => {
    const onPress = jest.fn();
    const view = await render(<PaymentListRow payment={payment} onPress={onPress} testID="row" />);
    await fireEvent.press(view.getByTestId('row'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(view.getByText('Edit')).toBeTruthy();
    expect(view.queryByTestId('row-edit')).toBeNull();
  });
});
